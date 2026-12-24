# @takazudo/mdx-formatter-wasm

WebAssembly build of [@takazudo/mdx-formatter](https://www.npmjs.com/package/@takazudo/mdx-formatter), a formatter for Markdown and MDX, for use in browsers. Both packages are released together with the same version.

```bash
npm install @takazudo/mdx-formatter-wasm
```

```javascript
import init, { format, format_with_defaults } from '@takazudo/mdx-formatter-wasm';

await init();

format_with_defaults('# Hello\nSome text');
format('# Hello\nSome text', JSON.stringify({ addEmptyLineBetweenElements: { enabled: true } }));
```

`format()` takes the settings as a JSON string and throws when they are not valid.

Options and more examples: <https://mdx-formatter.takazudomodular.com/docs/overview/browser-usage>
