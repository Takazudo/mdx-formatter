//! Keeps the line endings of the source: formatting runs on `\n` only.

use std::borrow::Cow;

/// How the lines of a document end.
pub(crate) enum LineEndings {
    Lf,
    Crlf,
    /// Both occur; `dominant` is given to lines the formatter adds or rewrites.
    Mixed { dominant: &'static str },
}

impl LineEndings {
    /// Returns `None` for a document with bare `\r` line endings. The parser
    /// counts those as lines but the formatter does not, so its edits would land
    /// on the wrong lines.
    pub(crate) fn detect(content: &str) -> Option<Self> {
        let crlf = content.matches("\r\n").count();
        if content.matches('\r').count() != crlf {
            return None;
        }
        let lf = content.matches('\n').count() - crlf;
        Some(match (crlf, lf) {
            (0, _) => Self::Lf,
            (_, 0) => Self::Crlf,
            _ => Self::Mixed {
                dominant: if crlf > lf { "\r\n" } else { "\n" },
            },
        })
    }

    pub(crate) fn normalize<'a>(&self, content: &'a str) -> Cow<'a, str> {
        match self {
            Self::Lf => Cow::Borrowed(content),
            _ => Cow::Owned(content.replace("\r\n", "\n")),
        }
    }

    /// Give `formatted` the line endings of `original`.
    pub(crate) fn restore(&self, original: &str, formatted: &str) -> String {
        match self {
            Self::Lf => formatted.to_string(),
            Self::Crlf => formatted.replace('\n', "\r\n"),
            Self::Mixed { dominant } => restore_mixed(original, formatted, dominant),
        }
    }
}

/// Lines found again in the original, in order, keep the ending they had there.
fn restore_mixed(original: &str, formatted: &str, dominant: &str) -> String {
    let source: Vec<&str> = original.split_inclusive('\n').collect();
    let mut next = 0;
    let mut result = String::with_capacity(original.len());

    for line in formatted.split_inclusive('\n') {
        let Some(text) = line.strip_suffix('\n') else {
            result.push_str(line);
            break;
        };
        // An added blank line must not claim a blank line further down.
        let reach = if text.is_empty() { 1 } else { source.len() };
        let found = source
            .iter()
            .enumerate()
            .skip(next)
            .take(reach)
            .find(|(_, s)| s.trim_end_matches(['\r', '\n']) == text && s.ends_with('\n'));
        result.push_str(text);
        match found {
            Some((index, source_line)) => {
                next = index + 1;
                result.push_str(if source_line.ends_with("\r\n") { "\r\n" } else { "\n" });
            }
            None => result.push_str(dominant),
        }
    }
    result
}
