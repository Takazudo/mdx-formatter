//! Builds `FormatterSettings` from the public config JSON.

use serde_json::Value;

use crate::types::{
    FormatterSettings, ListNormalizeSettings, RecoverEscapedCodeMode,
    RecoverEscapedParagraphsMode, RecoverEscapedTablesMode, TightenListContinuationsMode,
    TightenListItemSpacingMode,
};

/// Top-level kebab-case keys the list-normalize schema exposes. These sit at
/// the root of the public config (not nested under `listNormalize`) so users
/// can opt individual rules on/off without learning a hierarchy.
/// `from_public_json` lifts them into `FormatterSettings::list_normalize`.
const LIST_NORMALIZE_TOP_KEYS: &[&str] = &[
    "tighten-list-continuations",
    "tighten-list-item-spacing",
    "recover-escaped-code-in-lists",
    "recover-escaped-tables-in-lists",
    "recover-escaped-paragraphs-in-lists",
];

/// Extract the 5 list-normalize top-level keys from a merged JSON object into
/// a `ListNormalizeSettings`, falling back to per-field defaults. Missing keys
/// keep defaults; unknown variants also fall back to defaults (permissive parse).
pub(crate) fn extract_list_normalize(merged: &Value) -> ListNormalizeSettings {
    let mut settings = ListNormalizeSettings::default();
    let obj = match merged.as_object() {
        Some(o) => o,
        None => return settings,
    };

    if let Some(v) = obj.get("tighten-list-continuations") {
        if let Ok(mode) = serde_json::from_value::<TightenListContinuationsMode>(v.clone()) {
            settings.tighten_list_continuations = mode;
        }
    }
    if let Some(v) = obj.get("tighten-list-item-spacing") {
        if let Ok(mode) = serde_json::from_value::<TightenListItemSpacingMode>(v.clone()) {
            settings.tighten_list_item_spacing = mode;
        }
    }
    if let Some(v) = obj.get("recover-escaped-code-in-lists") {
        if let Ok(mode) = serde_json::from_value::<RecoverEscapedCodeMode>(v.clone()) {
            settings.recover_escaped_code_in_lists = mode;
        }
    }
    if let Some(v) = obj.get("recover-escaped-tables-in-lists") {
        if let Ok(mode) = serde_json::from_value::<RecoverEscapedTablesMode>(v.clone()) {
            settings.recover_escaped_tables_in_lists = mode;
        }
    }
    if let Some(v) = obj.get("recover-escaped-paragraphs-in-lists") {
        if let Ok(mode) = serde_json::from_value::<RecoverEscapedParagraphsMode>(v.clone()) {
            settings.recover_escaped_paragraphs_in_lists = mode;
        }
    }
    settings
}

/// Build a `FormatterSettings` from a single already-merged JSON value that
/// may include the five public `list-normalize` top-level kebab-case keys.
///
/// Call this from front-ends (napi, wasm, …) that accept a single blob of
/// public settings JSON already produced by their own loader (e.g. the TS
/// `loadConfig`). It:
///   1. extracts the five list-normalize kebab-case keys into
///      `ListNormalizeSettings` via `extract_list_normalize`, then
///   2. strips those keys from a clone of the JSON before handing the rest
///      to `FormatterSettings::from_partial_json` (camelCase serde path), and
///   3. sets `settings.list_normalize` to the extracted bundle.
///
/// Without this, the kebab-case keys are silently dropped because
/// `FormatterSettings::list_normalize` is `#[serde(skip)]`.
///
/// An option of the wrong type is an error; an invalid list-normalize mode
/// falls back to its default.
pub fn from_public_json(value: &Value) -> Result<FormatterSettings, String> {
    let list_normalize = extract_list_normalize(value);

    let mut settings_json = value.clone();
    if let Value::Object(ref mut map) = settings_json {
        for key in LIST_NORMALIZE_TOP_KEYS {
            map.remove(*key);
        }
    }

    let mut settings = FormatterSettings::from_partial_json(&settings_json)?;
    settings.list_normalize = list_normalize;
    Ok(settings)
}

#[cfg(test)]
mod tests {
    use super::*;

    // ── from_public_json tests (issue #88) ──
    //
    // `from_public_json` is the one-shot settings builder the napi and wasm
    // shims call. Regression guard against the #88 bug where the five
    // list-normalize kebab-case keys were silently dropped (because
    // `FormatterSettings::list_normalize` is `#[serde(skip)]`), which caused
    // the TS "formatter is innocent" baseline test to fail even with all
    // rules set to `"off"`.

    #[test]
    fn from_public_json_lifts_list_normalize_kebab_keys() {
        let json: Value = serde_json::json!({
            "tighten-list-continuations": "off",
            "tighten-list-item-spacing": "aggressive",
            "recover-escaped-code-in-lists": "off",
            "recover-escaped-tables-in-lists": "aggressive",
            "recover-escaped-paragraphs-in-lists": "heuristic",
        });
        let settings = from_public_json(&json).unwrap();
        assert_eq!(
            settings.list_normalize.tighten_list_continuations,
            TightenListContinuationsMode::Off
        );
        assert_eq!(
            settings.list_normalize.tighten_list_item_spacing,
            TightenListItemSpacingMode::Aggressive
        );
        assert_eq!(
            settings.list_normalize.recover_escaped_code_in_lists,
            RecoverEscapedCodeMode::Off
        );
        assert_eq!(
            settings.list_normalize.recover_escaped_tables_in_lists,
            RecoverEscapedTablesMode::Aggressive
        );
        assert_eq!(
            settings.list_normalize.recover_escaped_paragraphs_in_lists,
            RecoverEscapedParagraphsMode::Heuristic
        );
    }

    #[test]
    fn from_public_json_preserves_camelcase_settings() {
        let json: Value = serde_json::json!({
            "addEmptyLineBetweenElements": { "enabled": false },
            "tighten-list-continuations": "off",
        });
        let settings = from_public_json(&json).unwrap();
        assert!(
            !settings.add_empty_line_between_elements.enabled,
            "camelCase key must still apply"
        );
        assert_eq!(
            settings.list_normalize.tighten_list_continuations,
            TightenListContinuationsMode::Off
        );
    }

    #[test]
    fn from_public_json_empty_is_all_defaults() {
        let json: Value = serde_json::json!({});
        let settings = from_public_json(&json).unwrap();
        assert_eq!(
            settings.list_normalize.tighten_list_continuations,
            TightenListContinuationsMode::Heuristic,
            "default must be heuristic"
        );
        assert_eq!(
            settings.list_normalize.tighten_list_item_spacing,
            TightenListItemSpacingMode::Heuristic,
            "default must be heuristic"
        );
        assert_eq!(
            settings.list_normalize.recover_escaped_code_in_lists,
            RecoverEscapedCodeMode::Safe,
            "default must be safe"
        );
        assert_eq!(
            settings.list_normalize.recover_escaped_tables_in_lists,
            RecoverEscapedTablesMode::Safe,
            "default must be safe"
        );
        assert_eq!(
            settings.list_normalize.recover_escaped_paragraphs_in_lists,
            RecoverEscapedParagraphsMode::Off,
            "default must be off (opt-in)"
        );
    }

    #[test]
    fn from_public_json_partial_objects_keep_other_defaults() {
        let json: Value = serde_json::json!({
            "exclude": ["*.tmp"],
            "formatMultiLineJsx": { "indentSize": 4 },
            "indentJsxContent": {
                "enabled": true,
                "containerComponents": ["Tabs", "TabItem"]
            },
            "tighten-list-continuations": "off",
        });
        let settings = from_public_json(&json).unwrap();
        let defaults = FormatterSettings::default();

        assert_eq!(settings.format_multi_line_jsx.indent_size, 4);
        assert!(settings.format_multi_line_jsx.enabled);
        assert!(settings.add_empty_line_between_elements.enabled);
        assert_eq!(
            settings.indent_jsx_content.container_components,
            vec!["Tabs", "TabItem"],
            "arrays replace the default"
        );
        assert_eq!(
            settings.list_normalize,
            ListNormalizeSettings {
                tighten_list_continuations: TightenListContinuationsMode::Off,
                ..defaults.list_normalize
            }
        );
    }

    #[test]
    fn from_public_json_invalid_list_normalize_mode_falls_back() {
        let json: Value = serde_json::json!({ "tighten-list-continuations": "bogus" });
        let settings = from_public_json(&json).unwrap();
        assert_eq!(
            settings.list_normalize.tighten_list_continuations,
            TightenListContinuationsMode::Heuristic
        );
    }
}
