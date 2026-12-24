use mdx_formatter_core::{format, FormatterSettings};

fn assert_unchanged(input: &str) {
    assert_eq!(format(input, &FormatterSettings::default()), input);
}

#[test]
fn fenced_code_keeps_blank_lines() {
    assert_unchanged("```py\n\n\na\n\n\nb\n  \n\n\n```\n");
    assert_unchanged("text\n\n~~~\na\n\n\n\n```\n\n\nb\n~~~\n\ntext\n");
    assert_unchanged("- item\n\n  ```js\n  a\n\n\n  b\n  ```\n");
    assert_unchanged("```py\r\na\r\n\r\n\r\nb\r\n```\r\n");
}

#[test]
fn indented_code_keeps_blank_lines() {
    assert_unchanged("text\n\n    a\n\n\n    b\n      \n\n    c\n\ntext\n");
}

#[test]
fn template_literals_keep_blank_lines() {
    assert_unchanged("<Demo\n  code={`\na\n\n\nb\n  \n\nc\n`}\n/>\n");
    assert_unchanged("<Demo\n  code={`a\n\n\nb`}\n/>\n");
    assert_unchanged("<Demo\n  title=\"x\"\n  code={`\n    a\n\n\n    b\n  `}\n/>\n");
    assert_unchanged("<Demo>\n  {`\na\n\n\nb\n`}\n</Demo>\n");
    assert_unchanged("{`a\n\n\nb`}\n");
}

#[test]
fn blank_lines_around_code_are_still_collapsed() {
    let output = format(
        "a\n\n\n```py\nx\n\n\ny\n```\n\n\n\n<Demo\n  code={`a\n\n\nb`}\n/>\n\n\n\nb\n",
        &FormatterSettings::default(),
    );
    assert_eq!(
        output,
        "a\n\n```py\nx\n\n\ny\n```\n\n<Demo\n  code={`a\n\n\nb`}\n/>\n\nb\n"
    );
}
