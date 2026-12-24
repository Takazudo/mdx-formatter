//! Hides one input shape from markdown-rs that makes it panic.
//!
//! markdown 1.0.0 reads past the end of a JSX attribute value that ends in `&`
//! plus letters or digits (`t="A&B"`), in `util/character_reference.rs`. WASM
//! cannot catch a panic, and a `[patch.crates-io]` entry would not reach users of
//! this crate as a git dependency, so the `&` is swapped for a one-byte marker
//! before parsing and put back into the AST. Remove this module once the
//! `markdown` dependency has a release with the bounds check.

use markdown::mdast::{AttributeContent, AttributeValue, Node};
use regex::Regex;
use std::sync::LazyLock;

static UNTERMINATED_REFERENCE_RE: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r#"&(?:#[xX]?)?[0-9A-Za-z]+(["'])"#).unwrap());

/// Same-length copy of `content` that is safe to parse, and the marker used.
/// `None` when nothing needs hiding.
pub(crate) fn hide(content: &str) -> Option<(String, char)> {
    let positions: Vec<usize> = UNTERMINATED_REFERENCE_RE
        .captures_iter(content)
        .filter(|caps| {
            let end = caps.get(1).map_or(0, |quote| quote.start());
            closes_attribute_value(content, end)
        })
        .filter_map(|caps| caps.get(0).map(|m| m.start()))
        .collect();
    if positions.is_empty() {
        return None;
    }

    let marker = ('\u{1}'..='\u{8}').find(|c| !content.contains(*c))?;
    let mut hidden = String::with_capacity(content.len());
    let mut from = 0;
    for position in positions {
        hidden.push_str(&content[from..position]);
        hidden.push(marker);
        from = position + 1;
    }
    hidden.push_str(&content[from..]);
    Some((hidden, marker))
}

/// Whether the quote at `end` can close an attribute value: the previous quote
/// of the same kind follows a `=`. Skips `>` because the value may start on a
/// new line of a block quote.
fn closes_attribute_value(content: &str, end: usize) -> bool {
    let quote = content.as_bytes()[end] as char;
    content[..end].rfind(quote).is_some_and(|start| {
        content[..start]
            .trim_end_matches(|c: char| c.is_whitespace() || c == '>')
            .ends_with('=')
    })
}

/// Put `&` back wherever the marker ended up in the AST.
pub(crate) fn reveal(node: &mut Node, marker: char) {
    let fix = |text: &mut String| {
        if text.contains(marker) {
            *text = text.replace(marker, "&");
        }
    };
    let fix_option = |text: &mut Option<String>| {
        if let Some(text) = text {
            fix(text);
        }
    };

    match node {
        Node::Text(n) => fix(&mut n.value),
        Node::InlineCode(n) => fix(&mut n.value),
        Node::InlineMath(n) => fix(&mut n.value),
        Node::Html(n) => fix(&mut n.value),
        Node::Yaml(n) => fix(&mut n.value),
        Node::Toml(n) => fix(&mut n.value),
        Node::MdxjsEsm(n) => fix(&mut n.value),
        Node::MdxFlowExpression(n) => fix(&mut n.value),
        Node::MdxTextExpression(n) => fix(&mut n.value),
        Node::Code(n) => {
            fix(&mut n.value);
            fix_option(&mut n.lang);
            fix_option(&mut n.meta);
        }
        Node::Math(n) => {
            fix(&mut n.value);
            fix_option(&mut n.meta);
        }
        Node::Definition(n) => {
            fix(&mut n.url);
            fix(&mut n.identifier);
            fix_option(&mut n.title);
            fix_option(&mut n.label);
        }
        Node::Link(n) => {
            fix(&mut n.url);
            fix_option(&mut n.title);
        }
        Node::Image(n) => {
            fix(&mut n.url);
            fix(&mut n.alt);
            fix_option(&mut n.title);
        }
        Node::LinkReference(n) => {
            fix(&mut n.identifier);
            fix_option(&mut n.label);
        }
        Node::ImageReference(n) => {
            fix(&mut n.alt);
            fix(&mut n.identifier);
            fix_option(&mut n.label);
        }
        Node::FootnoteDefinition(n) => {
            fix(&mut n.identifier);
            fix_option(&mut n.label);
        }
        Node::FootnoteReference(n) => {
            fix(&mut n.identifier);
            fix_option(&mut n.label);
        }
        Node::MdxJsxFlowElement(n) => reveal_attributes(&mut n.attributes, fix),
        Node::MdxJsxTextElement(n) => reveal_attributes(&mut n.attributes, fix),
        _ => {}
    }

    for child in node.children_mut().into_iter().flatten() {
        reveal(child, marker);
    }
}

fn reveal_attributes(attributes: &mut [AttributeContent], fix: impl Fn(&mut String)) {
    for attribute in attributes {
        match attribute {
            AttributeContent::Expression(expression) => fix(&mut expression.value),
            AttributeContent::Property(property) => match &mut property.value {
                Some(AttributeValue::Literal(value)) => fix(value),
                Some(AttributeValue::Expression(expression)) => fix(&mut expression.value),
                None => {}
            },
        }
    }
}
