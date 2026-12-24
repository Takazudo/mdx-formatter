use mdx_formatter_core::{format, FormatterSettings};

fn assert_unchanged(input: &str) {
    assert_eq!(format(input, &FormatterSettings::default()), input);
}

#[test]
fn code_inside_html_blocks_keeps_its_indentation() {
    assert_unchanged("<div>\n\n```py\nif x:\n    y\n\n\n    z\n```\n\n</div>\n");
    assert_unchanged("<div>\n<section>\n\n~~~\na\n   b\n~~~\n\n</section>\n</div>\n");
    assert_unchanged("<div>\n\n- item\n\n  ```py\n  if x:\n      y\n  ```\n\n</div>\n");
    assert_unchanged("<div>\n\n- ```py\n  if x:\n      y\n  ```\n\n</div>\n");
    assert_unchanged("<div>\n\ntext\n\n    if x:\n        y\n\n</div>\n");
    assert_unchanged("<Note>\n\n<div>\n\n```py\nif x:\n    y\n```\n\n</div>\n\n</Note>\n");
}

#[test]
fn preformatted_elements_keep_their_text() {
    assert_unchanged("<pre>\n  a\n     b\n\n\n  c\n</pre>\n");
    assert_unchanged("<div>\n<pre>\n  a\n     b\n</pre>\n</div>\n");
    assert_unchanged("<div>\n<textarea>\n  a\n     b\n</textarea>\n</div>\n");
    assert_unchanged("<pre>{`\nif x:\n    y\n`}</pre>\n");
    assert_unchanged("<div>\n{`\nif x:\n    y\n`}\n</div>\n");
}

#[test]
fn html_blocks_without_code_are_still_indented() {
    let settings = FormatterSettings::default();
    assert_eq!(
        format("<ul>\n<li><pre>x</pre> {`y`}</li>\n</ul>\n", &settings),
        "<ul>\n  <li><pre>x</pre> {`y`}</li>\n</ul>\n"
    );
    assert_eq!(
        format("<ul>\n        <li>x</li>\n</ul>\n", &settings),
        "<ul>\n  <li>x</li>\n</ul>\n"
    );
}

#[test]
fn fences_behind_a_list_marker_keep_their_code() {
    assert_unchanged("- ```py\n  if x:\n      y\n  ```\n");
    assert_unchanged("1. - ~~~py\n     x\n     # y\n     ~~~\n");
    // The fence state must also be right for the rest of the document.
    assert_unchanged("- ```sh\n  a\n  ```\n\ntext\n\n```py\nx = 1\n# comment\ny = 2\n```\n");
    assert_unchanged("```inline``` code\n\ntext\n\n```py\nx = 1\n# comment\n```\n");
    assert_unchanged("```md\nx\n```js\ny\n# z\n```\n");
}
