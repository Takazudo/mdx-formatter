//! Formatting must not crash, drop text, or change what a document means.

use markdown::mdast::{AttributeContent, AttributeValue, Node};
use mdx_formatter_core::{format, parser, FormatterSettings};

fn assert_formats_to(input: &str, expected: &str) {
    let settings = FormatterSettings::default();
    assert_eq!(format(input, &settings), expected);
    assert_eq!(format(expected, &settings), expected, "not idempotent");
}

fn assert_unchanged(input: &str) {
    assert_formats_to(input, input);
}

fn frontmatter(yaml: &str) -> String {
    format!("---\n{yaml}\n---\n\nText\n")
}

fn assert_frontmatter(yaml: &str, expected: &str) {
    assert_formats_to(&frontmatter(yaml), &frontmatter(expected));
}

// ---- Attribute values that end in an unterminated character reference ----

#[test]
fn unterminated_reference_at_end_of_attribute_value() {
    for input in [
        "<Foo t=\"A&B\" />\n",
        "<Foo t='A&B' />\n",
        "<Foo t=\"A&#12\" />\n",
        "<Foo t=\"A&#xAF\" />\n",
        "<a href=\"?q=1&raw\">x</a>\n",
        "Text <a href=\"?q=1&raw\">x</a> text\n",
        "> <Foo t=\n> \"A&B\" />\n",
        "<Foo t=\"\u{1}A&B\" />\n",
    ] {
        assert_unchanged(input);
    }
}

#[test]
fn unterminated_reference_does_not_stop_formatting() {
    assert_formats_to(
        "# Title\n<Foo\n    t=\"A&B\"\n    u=\"C&D\"\n/>\n",
        "# Title\n\n<Foo\n  t=\"A&B\"\n  u=\"C&D\" />\n",
    );
}

#[test]
fn unterminated_reference_is_kept_in_the_ast() {
    let ast = parser::parse("<Foo t=\"A&B\" />\n\n`x=\"A&B\"` y=\"A&B\"\n");
    let children = ast.children().unwrap();
    let Node::MdxJsxFlowElement(element) = &children[0] else {
        panic!("expected a JSX element, got {:?}", children[0]);
    };
    let AttributeContent::Property(property) = &element.attributes[0] else {
        panic!("expected a property");
    };
    assert_eq!(property.value, Some(AttributeValue::Literal("A&B".into())));
    assert_eq!(children[1].to_string(), "x=\"A&B\" y=\"A&B\"");
}

// ---- JSX attribute values ----

#[test]
fn attribute_entities_are_copied_from_the_source() {
    assert_formats_to(
        "<Foo\n    title=\"a &quot;b&quot;\"\n    col=\"&lt;col&gt;&nbsp;&amp;\"\n    {...rest}\n    on={() => { go(\"/>\"); }}\n    flag\n/>\n",
        "<Foo\n  title=\"a &quot;b&quot;\"\n  col=\"&lt;col&gt;&nbsp;&amp;\"\n  {...rest}\n  on={() => { go(\"/>\"); }}\n  flag />\n",
    );
}

#[test]
fn single_quoted_and_multi_line_values_are_copied_from_the_source() {
    assert_formats_to(
        "<Foo\n    a='say \"hi\"'\n    b=\"one\n       two\"\n    c=\"3\"\n/>\n",
        "<Foo\n  a='say \"hi\"'\n  b=\"one\n       two\"\n  c=\"3\" />\n",
    );
}

#[test]
fn single_line_expansion_keeps_entities() {
    let mut settings = FormatterSettings::default();
    settings.expand_single_line_jsx.enabled = true;
    assert_eq!(
        format("<Foo a=\"&amp;\" b=\"&lt;\" c=\"3\" />\n", &settings),
        "<Foo\n  a=\"&amp;\"\n  b=\"&lt;\"\n  c=\"3\" />\n",
    );
}

#[test]
fn text_next_to_a_multi_line_element_is_kept() {
    assert_unchanged("Before <Foo\n    a=\"1\"\n    b=\"2\"\n/> after\n");
    assert_unchanged("- <Foo\n    a=\"1\"\n    b=\"2\"\n  />\n");
    assert_unchanged("> <Foo\n>     a=\"1\"\n>     b=\"2\"\n> />\n");
}

#[test]
fn multi_line_element_stays_in_its_list_item() {
    assert_unchanged("- item\n\n  <Foo\n      a=\"1\"\n  />\n\n  more\n");
}

// ---- Frontmatter ----

#[test]
fn frontmatter_keeps_empty_collections() {
    assert_frontmatter(
        "tags: []\nmeta: {}\nlist:\n  - []\n  - {}\nempty:",
        "tags: []\nmeta: {}\nlist:\n  - []\n  - {}\nempty: null",
    );
}

#[test]
fn frontmatter_keeps_number_spelling() {
    assert_frontmatter(
        "ver:   1.10\nhex: 0x1F\nexp: 1e3\nbig: 12345678901234567890\n1.10: key\nlist: [1.0, 2.50]",
        "ver: 1.10\nhex: 0x1F\nexp: 1e3\nbig: 12345678901234567890\n1.10: key\nlist:\n  - 1.0\n  - 2.50",
    );
}

#[test]
fn frontmatter_with_syntax_that_parsing_drops_is_left_unchanged() {
    for yaml in [
        "# comment\ntitle:   Test",
        "title: \"Quoted\"   # inline",
        "title: 'it''s'   # inline",
        "tags:   [a, b] # inline",
        "body: |\n  text\n# comment\ntitle:   x",
        "anchor: &x 1\nref: *x",
        "list:   [&x 1, *x]",
        "tag:   !custom value",
        "# comment\n\n\ntitle:   Test",
        "body: |\n  a\n\n\n  b\ntitle: Test",
        "anchor: &x 1\nref: *x\ntitle: a: b",
        "title: \"Quoted\"   # inline\ndesc: a: b",
    ] {
        assert_unchanged(&frontmatter(yaml));
    }
}

#[test]
fn frontmatter_comment_characters_inside_values_do_not_stop_formatting() {
    assert_frontmatter(
        "a:   \"x # y\"\nb: x#y\nc: |\n  # text\nd: it's & more * ! x",
        "a: \"x # y\"\nb: x#y\nc: |\n  # text\nd: \"it's & more * ! x\"",
    );
}

#[test]
fn frontmatter_is_repaired_only_where_it_does_not_parse() {
    assert_frontmatter(
        "title: Hello: World\nver: 1.10\nat: @me",
        "title: \"Hello: World\"\nver: 1.10\nat: \"@me\"",
    );
}

#[test]
fn frontmatter_keeps_the_quoting_other_yaml_versions_depend_on() {
    assert_frontmatter(
        "date:   \"2024-01-15\"\nplain: 2024-01-16\nflag: yes\nother: 'no'\ntime: \"12:30\"",
        "date: \"2024-01-15\"\nplain: 2024-01-16\nflag: yes\nother: 'no'\ntime: \"12:30\"",
    );
    assert_unchanged(&frontmatter("a:   \"2024-01-15\"\nb: 2024-01-15"));
}

#[test]
fn frontmatter_is_left_unchanged_when_the_output_would_parse_differently() {
    for yaml in [
        "\"a: b\":   1",
        "\"q\":   |\n  text",
        "text:   \"one\\ntwo\"",
        "list:\n  - a:\n      b:   1\n    c: 2",
    ] {
        let input = frontmatter(yaml);
        let output = format(&input, &FormatterSettings::default());
        let parse = |text: &str| {
            let yaml = text.split("---\n").nth(1).unwrap().to_string();
            serde_yaml::from_str::<serde_yaml::Value>(&yaml).unwrap()
        };
        assert_eq!(parse(&output), parse(&input), "{output}");
    }
}

// ---- Line endings ----

#[test]
fn crlf_document_stays_crlf() {
    let lf = "---\ntitle:   Test\ntags: [a]\n---\n# Title\nText\n<Foo\n    a=\"1\"\n    b=\"2\"\n/>\n";
    let settings = FormatterSettings::default();
    let expected = format(lf, &settings).replace('\n', "\r\n");
    assert_ne!(expected, lf.replace('\n', "\r\n"));
    assert_formats_to(&lf.replace('\n', "\r\n"), &expected);
}

#[test]
fn mixed_line_endings_keep_the_ending_of_each_line() {
    assert_formats_to(
        "# A\r\ntext\r\n## B\ntext\r\n",
        "# A\r\n\r\ntext\r\n\r\n## B\n\r\ntext\r\n",
    );
    assert_unchanged("one\r\ntwo\nthree\r\n");
}

#[test]
fn bare_carriage_returns_are_left_unchanged() {
    assert_unchanged("a\rb\n# h\nc\n");
}
