pub mod config;
pub mod formatter;
mod frontmatter;
pub mod html_formatter;
mod line_endings;
pub mod parser;
mod reference_guard;
pub mod types;

pub use config::from_public_json;
pub use formatter::{
    format, format_with_sink, try_format, try_format_with_sink, NullSink, ReportEntry, ReportSink,
    VecSink,
};
pub use html_formatter::format_html_block;
pub use types::FormatterSettings;
