# mdx-formatter docs brand

The docs site identity uses a hash-heading mark: angle brackets around three
stacked bars. The social card and favicon share that mark.

This identity belongs to the official docs site (`doc/`) only.

## Files

All published paths are under `doc/public/`.

| File                                     | Contents                                                                 |
| ---------------------------------------- | ------------------------------------------------------------------------ |
| `img/social-card.png`                    | 1200 × 630 opaque 06-hash-headings artwork (`og:image`, `twitter:image`) |
| `favicon.svg`                            | `#111111`, or `#ffffff` under `prefers-color-scheme: dark`               |
| `favicon.ico`                            | Black mark on white backing, frames 16/32/48                             |
| `favicon-16x16.png`, `favicon-32x32.png` | Black mark on white backing, exact sizes                                 |
| `apple-touch-icon.png`                   | 180 × 180, black mark on white with 16 px padding                        |

The SVG favicon uses `#111111` on light backgrounds. The white backing belongs
to the raster favicons only.

## Social card

[`source/social-card.svg`](source/social-card.svg) owns the approved 06-hash-headings
composition. It contains path-only vector artwork, including the centered
`mdx-formatter` wordmark and the hash-heading mark. It is self-contained and
renders without fonts or external assets.

The background is charcoal `#191b1d`. Both site locales share the same PNG.

## Regenerating

Normal docs builds use the committed files and need none of these tools.

### Social-card PNG

Use Node.js 26.15 or later. From the repository root, install the optional
rendering tools into a temporary directory:

```sh
mdx_social_tools="$(mktemp -d)"
npm install --prefix "$mdx_social_tools" --no-save --package-lock=false \
  @resvg/resvg-js@2.6.2 sharp@0.35.6
NODE_PATH="$mdx_social_tools/node_modules" node doc/brand/source/render-social-card.cjs
git diff --exit-code -- doc/public/img/social-card.png
```

The renderer reads the SVG, rasterizes it at 3600 px wide with resvg, then
uses sharp to remove the alpha channel, resize to 1200 px wide and encode
the opaque PNG at compression level 9. Rendering writes only
`doc/public/img/social-card.png`. Regenerating the approved SVG should match
the committed PNG byte for byte.
