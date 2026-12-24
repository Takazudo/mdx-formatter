//! Checks that keep frontmatter formatting from changing what the YAML means.

use regex::Regex;
use serde::de::{DeserializeSeed, Deserializer, MapAccess, SeqAccess, Visitor};
use serde::Deserialize;
use serde_yaml::value::{Tag, TaggedValue};
use serde_yaml::{Mapping, Value};
use std::fmt;
use std::sync::LazyLock;

static BLOCK_SCALAR_HEADER_RE: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"(?:^|[:\-?]\s+)[|>][-+\d]*\s*(?:#.*)?$").unwrap());

// Strings that YAML 1.1 readers resolve to another type (date, sexagesimal,
// digit-grouped number, boolean) although serde_yaml reads them as strings.
static STYLE_SENSITIVE_RE: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"^(?:\d{4}-\d{1,2}-\d{1,2}(?:[Tt\s].*)?|[-+]?\d[\d_:.]*|(?i:yes|no|on|off))$")
        .unwrap()
});

fn indent_of(line: &str) -> usize {
    line.len() - line.trim_start().len()
}

/// For each line, whether it is the content of a block scalar (`|`, `>`).
pub(crate) fn block_scalar_lines(yaml: &str) -> Vec<bool> {
    let mut parent_indent: Option<usize> = None;
    yaml.split('\n')
        .map(|line| {
            if let Some(indent) = parent_indent {
                if line.trim().is_empty() || indent_of(line) > indent {
                    return true;
                }
            }
            parent_indent = BLOCK_SCALAR_HEADER_RE
                .is_match(line)
                .then(|| indent_of(line));
            false
        })
        .collect()
}

/// Whether the YAML holds a comment, anchor, alias or tag. Parsing to a value
/// drops these, so such frontmatter cannot be re-emitted without losing text.
///
/// Errs on the side of `true`: a false positive only leaves the text as written.
pub(crate) fn has_unrepresentable_syntax(yaml: &str) -> bool {
    let in_block = block_scalar_lines(yaml);
    let mut quote: Option<char> = None;
    let mut flow_depth = 0usize;

    for (line, _) in yaml.split('\n').zip(in_block).filter(|(_, b)| !b) {
        let chars: Vec<char> = line.chars().collect();
        let mut node_start = true;
        let mut i = 0;
        while i < chars.len() {
            let ch = chars[i];
            let next = chars.get(i + 1).copied();
            let next_is_space = next.map_or(true, char::is_whitespace);

            if let Some(q) = quote {
                if q == '"' && ch == '\\' {
                    i += 1;
                } else if ch == q {
                    if q == '\'' && next == Some('\'') {
                        i += 1;
                    } else {
                        quote = None;
                    }
                }
                i += 1;
                continue;
            }

            if ch.is_whitespace() {
                i += 1;
                continue;
            }
            if ch == '#' && (i == 0 || chars[i - 1].is_whitespace()) {
                return true;
            }
            if node_start {
                match ch {
                    '&' | '*' | '!' => return true,
                    '"' | '\'' => {
                        quote = Some(ch);
                        node_start = false;
                        i += 1;
                        continue;
                    }
                    '[' | '{' => {
                        flow_depth += 1;
                        i += 1;
                        continue;
                    }
                    '-' | '?' if next_is_space => {
                        i += 1;
                        continue;
                    }
                    _ => {}
                }
            }
            node_start = match ch {
                ':' => next_is_space || flow_depth > 0,
                ',' => flow_depth > 0,
                ']' | '}' => {
                    flow_depth = flow_depth.saturating_sub(1);
                    false
                }
                _ => false,
            };
            i += 1;
        }
    }
    false
}

/// Copy `parsed` with every scalar whose spelling matters wrapped in a tagged
/// value that holds its source text, ready for the emitter to write verbatim.
///
/// Returns `None` when the source spelling cannot be determined.
pub(crate) fn with_source_spelling(yaml: &str, parsed: &Value) -> Option<Value> {
    SpellingSeed { yaml, value: parsed }
        .deserialize(serde_yaml::Deserializer::from_str(yaml))
        .ok()
}

/// Marks text that the emitter must write as is. Source tags never reach the
/// emitter, because `has_unrepresentable_syntax` rejects them.
fn verbatim(text: String) -> Value {
    Value::Tagged(Box::new(TaggedValue {
        tag: Tag::new("verbatim"),
        value: Value::String(text),
    }))
}

fn string_with_source_style(yaml: &str, s: &str) -> Option<Value> {
    if !STYLE_SENSITIVE_RE.is_match(s) {
        return Some(Value::String(s.to_string()));
    }
    let quoted = ['"', '\'']
        .iter()
        .map(|q| format!("{q}{s}{q}"))
        .find(|candidate| yaml.contains(candidate.as_str()));
    let Some(quoted) = quoted else {
        return Some(verbatim(s.to_string()));
    };
    let plain = format!(r"(?m)(?:^|[\s\[{{,]){}\s*(?:$|[,\]}}:])", regex::escape(s));
    // The same text appears both quoted and plain: which one this is, is unknown.
    if Regex::new(&plain).ok()?.is_match(yaml) {
        return None;
    }
    Some(verbatim(quoted))
}

/// Walks the source next to its parsed value. serde_yaml's `Number` forgets the
/// spelling (`1.10`), but asking the deserializer for a string returns it.
struct SpellingSeed<'a> {
    yaml: &'a str,
    value: &'a Value,
}

impl<'de> DeserializeSeed<'de> for SpellingSeed<'_> {
    type Value = Value;

    fn deserialize<D: Deserializer<'de>>(self, deserializer: D) -> Result<Value, D::Error> {
        match self.value {
            Value::Number(_) => {
                String::deserialize(deserializer).map(verbatim)
            }
            Value::Sequence(_) => deserializer.deserialize_seq(self),
            Value::Mapping(_) => deserializer.deserialize_map(self),
            Value::String(s) => {
                serde::de::IgnoredAny::deserialize(deserializer)?;
                string_with_source_style(self.yaml, s)
                    .ok_or_else(|| serde::de::Error::custom("ambiguous quoting"))
            }
            other => {
                serde::de::IgnoredAny::deserialize(deserializer)?;
                Ok(other.clone())
            }
        }
    }
}

impl<'de> Visitor<'de> for SpellingSeed<'_> {
    type Value = Value;

    fn expecting(&self, f: &mut fmt::Formatter) -> fmt::Result {
        f.write_str("the same YAML structure as the parsed value")
    }

    fn visit_seq<A: SeqAccess<'de>>(self, mut seq: A) -> Result<Value, A::Error> {
        let mut items = Vec::new();
        for value in self.value.as_sequence().into_iter().flatten() {
            let seed = SpellingSeed { yaml: self.yaml, value };
            items.extend(seq.next_element_seed(seed)?);
        }
        Ok(Value::Sequence(items))
    }

    fn visit_map<A: MapAccess<'de>>(self, mut map: A) -> Result<Value, A::Error> {
        let mut entries = Mapping::new();
        for (key, value) in self.value.as_mapping().into_iter().flatten() {
            let key_seed = SpellingSeed { yaml: self.yaml, value: key };
            if let Some(key) = map.next_key_seed(key_seed)? {
                let value = map.next_value_seed(SpellingSeed { yaml: self.yaml, value })?;
                entries.insert(key, value);
            }
        }
        Ok(Value::Mapping(entries))
    }
}
