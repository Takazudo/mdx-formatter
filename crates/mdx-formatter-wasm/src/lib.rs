use mdx_formatter_core::types::FormatterSettings;
use wasm_bindgen::prelude::*;

fn resolve_settings(settings_json: Option<String>) -> Result<FormatterSettings, String> {
    let mut settings = match settings_json {
        Some(json) => {
            let value = serde_json::from_str(&json)
                .map_err(|e| format!("invalid settings JSON: {e}"))?;
            mdx_formatter_core::from_public_json(&value)?
        }
        None => FormatterSettings::default(),
    };
    // Force throwOnError off in WASM — panic! causes an unrecoverable trap
    settings.error_handling.throw_on_error = false;
    Ok(settings)
}

/// Throws when `settings_json` is not valid JSON or has an option of the wrong type.
#[wasm_bindgen]
pub fn format(content: &str, settings_json: Option<String>) -> Result<String, JsError> {
    let settings = resolve_settings(settings_json).map_err(|e| JsError::new(&e))?;
    Ok(mdx_formatter_core::format(content, &settings))
}

#[wasm_bindgen]
pub fn format_with_defaults(content: &str) -> String {
    let settings = FormatterSettings::default();
    mdx_formatter_core::format(content, &settings)
}

#[cfg(test)]
mod tests {
    use super::resolve_settings;

    #[test]
    fn invalid_settings_are_errors() {
        let error = |json: &str| resolve_settings(Some(json.into())).unwrap_err();

        assert!(error("{ nope").starts_with("invalid settings JSON: "));
        assert!(error(r#"{"formatMultiLineJsx": false}"#).contains("\"formatMultiLineJsx\""));
        assert!(resolve_settings(Some("{}".into())).is_ok());
        assert!(resolve_settings(None).is_ok());
    }
}
