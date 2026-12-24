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
  ignoreComponents: string[];
  preserveTemplateLiteralIndent: boolean;
}

export interface FormatHtmlBlocksInMdxSetting {
  enabled: boolean;
  description: string;
  formatterConfig: {
    tabWidth: number;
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
  quotingType: string;
  forceQuotes: boolean;
  fixUnsafeValues: boolean;
}

export interface ErrorHandlingSetting {
  throwOnError: boolean;
  description: string;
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
  errorHandling: ErrorHandlingSetting;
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
