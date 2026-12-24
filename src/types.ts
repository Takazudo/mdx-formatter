/**
 * Core type definitions for mdx-formatter
 */

/**
 * Individual formatter setting rule configurations
 */
export interface AddEmptyLineBetweenElementsSetting {
  enabled: boolean;
  description: string;
}

export interface FormatMultiLineJsxSetting {
  enabled: boolean;
  description: string;
  indentSize: number;
  /** @deprecated Has no effect. */
  indentType?: string;
  ignoreComponents: string[];
  preserveTemplateLiteralIndent: boolean;
}

export interface FormatHtmlBlocksInMdxSetting {
  enabled: boolean;
  description: string;
  formatterConfig: {
    /** @deprecated Has no effect. */
    parser: string;
    tabWidth: number;
    /** @deprecated Has no effect. */
    useTabs: boolean;
  };
}

export interface ExpandSingleLineJsxSetting {
  enabled: boolean;
  description: string;
  propsThreshold: number;
}

export interface IndentJsxContentSetting {
  enabled: boolean;
  description: string;
  indentSize: number;
  /** @deprecated Has no effect. */
  indentType?: string;
  containerComponents: string[];
}

export interface AddEmptyLinesInBlockJsxSetting {
  enabled: boolean;
  description: string;
  blockComponents: string[];
}

export interface FormatYamlFrontmatterSetting {
  enabled: boolean;
  description: string;
  indent: number;
  /** @deprecated Has no effect. */
  lineWidth: number;
  quotingType: string;
  forceQuotes: boolean;
  /** @deprecated Has no effect. */
  noCompatMode: boolean;
  fixUnsafeValues: boolean;
}

export interface PreserveAdmonitionsSetting {
  /** @deprecated Has no effect: admonitions are always preserved. */
  enabled: boolean;
  description: string;
}

export interface ErrorHandlingSetting {
  throwOnError: boolean;
  description: string;
}

/** @deprecated Has no effect. */
export interface AutoDetectIndentSetting {
  /** @deprecated Has no effect. */
  enabled: boolean;
  description: string;
  /** @deprecated Has no effect. */
  fallbackIndentSize: number;
  /** @deprecated Has no effect. */
  fallbackIndentType: string;
  /** @deprecated Has no effect. */
  minConfidence: number;
}

/**
 * Complete formatter settings object
 */
export interface FormatterSettings {
  addEmptyLineBetweenElements: AddEmptyLineBetweenElementsSetting;
  formatMultiLineJsx: FormatMultiLineJsxSetting;
  formatHtmlBlocksInMdx: FormatHtmlBlocksInMdxSetting;
  expandSingleLineJsx: ExpandSingleLineJsxSetting;
  indentJsxContent: IndentJsxContentSetting;
  addEmptyLinesInBlockJsx: AddEmptyLinesInBlockJsxSetting;
  formatYamlFrontmatter: FormatYamlFrontmatterSetting;
  preserveAdmonitions: PreserveAdmonitionsSetting;
  errorHandling: ErrorHandlingSetting;
  /** @deprecated Has no effect. */
  autoDetectIndent: AutoDetectIndentSetting;
}

/**
 * Options passed to the format() API
 */
export interface FormatOptions {
  /** Config file path. A missing or invalid file is an error. */
  config?: string;
  settings?: DeepPartial<FormatterSettings>;
}

/**
 * Deep partial utility type
 */
export type DeepPartial<T> = {
  [P in keyof T]?: T[P] extends object ? DeepPartial<T[P]> : T[P];
};
