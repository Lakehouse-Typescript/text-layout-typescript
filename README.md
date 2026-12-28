# Text Layout TypeScript — Shape and wrap multilingual text

Shape OpenType text, wrap multilingual paragraphs and draw the same glyph outlines in Node.js and browsers. Every operation runs synchronously after you supply the font bytes. The runtime uses JavaScript and the platform’s Unicode segmentation support.

Node.js 20.17+ · [Quick start](#quick-start) · [Features](https://github.com/Lakehouse-Typescript/text-layout-typescript/blob/main/FEATURES.md) · [Ecosystem](https://github.com/Lakehouse-Typescript/lakehouse-ecosystem-docs) · [Apache 2.0](LICENSE)

<a id="start-with-font-bytes"></a>

## Quick start

Run these commands in the checkout, then install the resulting archive in your application with `npm install /path/to/text-layout-typescript-0.1.0.tgz`.

```sh
npm ci
npm test
npm pack
```

Copy [Noto Sans](https://github.com/Lakehouse-Typescript/text-layout-typescript/blob/main/test/fonts/NotoSans-Regular.ttf) and [Noto Sans Arabic](https://github.com/Lakehouse-Typescript/text-layout-typescript/blob/main/test/fonts/NotoSansArabic-Regular.ttf) into your application’s working directory. The example measures an English word and lays out English and Arabic on the same line.

```ts
import { readFileSync } from "node:fs"
import { TextLayout } from "text-layout-typescript"

const layout = new TextLayout([
  { id: "latin", data: readFileSync("NotoSans-Regular.ttf") },
  { id: "arabic", data: readFileSync("NotoSansArabic-Regular.ttf") },
])
const style = { fontSize: 24 }
const width = layout.measure("Welcome", style)
const runs = layout.shape("Welcome مرحبا", style)
const paragraph = layout.layout("Welcome مرحبا\nA second line", {
  ...style,
  width: 280,
  lineHeight: 36,
  align: "start",
})
```

Each font has a unique `id` and supplies a `Uint8Array` or `ArrayBuffer`. In a browser, `await response.arrayBuffer()` provides the bytes. Use `postscriptName` to select a face from a collection. The first face is the default, and `fontId` selects a preferred face for each call. Fallback checks the registered faces in order for the whole grapheme. To limit a source to selected characters, supply inclusive code-point pairs such as `unicodeRanges: [[0x41, 0x5a], [0x61, 0x7a]]` for Latin letters. Omitting this option uses the full character map. The chosen font supplies its default placeholder glyph for characters outside the registered character maps.

## Paint a paragraph

Canvas 2D and Skia use the same pixel coordinates. The origin is at the top left and y increases downward. Each line’s `baseline` is relative to the paragraph top.

```ts
context.beginPath()
for (const line of paragraph.lines) {
  layout.tracePath(line.runs, context, 12 + line.x, 8 + line.baseline)
}
context.fillStyle = "#143a65"
context.fill()
```

`tracePath` appends outlines to an existing Canvas 2D context, `Path2D`, or Skia `Path`. You choose the fill, stroke and transform. With `skia-typescript` installed, draw the same lines directly on a canvas or picture recorder.

```ts
import { Surface } from "skia-typescript"

const surface = new Surface(310, 140)
for (const line of paragraph.lines) {
  surface.getCanvas().drawShapedText(layout, line.runs, line.x + 12, line.baseline + 8, {
    color: "#143a65",
    antiAlias: true,
  })
}
const png = surface.encodeToBytes()
```

## Measurements and wrapping

- `metrics(style)` returns the preferred face's ascent, descent and line gap in pixels. Ascent and descent are positive distances from the baseline.
- `measure(text, style)` returns the horizontal advance of a single line. `shape(text, style)` returns the same line as visually ordered runs. Both map line separators and tabs to spaces.
- Each run has its font ID, size, direction, x origin, width, metrics, positioned glyphs and a logical source range. Each glyph has an ID, an x/y offset relative to the run baseline, and an advance. Text offsets are UTF-16 indices with an exclusive end.
- `direction` supports `auto` (default), `ltr` and `rtl`. `features` accepts OpenType tags such as `{ kern: false }`. Use `language` for an OpenType language system tag. `letterSpacing` and `wordSpacing` are pixel adjustments. Letter spacing includes the last grapheme.
- `breakPoints(text)` returns Unicode line-break opportunities, including the end of a nonempty string. `layout(text, options)` respects explicit line breaks, including empty lines, and shapes each wrapped line with its paragraph’s bidirectional levels.
- Set `width` to constrain wrapping. The default `wrap: "word"` keeps whole words together, allowing a word wider than the limit to occupy its own line. Choose `"grapheme"` for narrow columns or `"none"` for explicit line breaks only. The line’s source range covers its visible text, with soft-wrap spaces consumed between lines.
- `align` accepts `start`, `end`, `left`, `right` or `center`. The result reports the widest line advance and total paragraph height. `lineHeight` controls the line advance. The default uses the participating fonts’ metrics.

## Development

```sh
npm install
npm test
npm run test:harfbuzz
npm run test:package
```

The differential check compares glyph IDs, advances and positions against HarfBuzz for four writing systems. The package check installs a fresh tarball, verifies the public TypeScript types and draws a multilingual line in Chromium. Use `npx playwright install chromium` to install the browser locally.

The runtime uses [Fontkit](https://github.com/foliojs/fontkit), [bidi-js](https://github.com/lojjic/bidi-js) and [linebreak](https://github.com/foliojs/linebreak). The repository’s Noto test fonts are distributed under the [SIL Open Font License](https://github.com/Lakehouse-Typescript/text-layout-typescript/blob/main/test/fonts/OFL.txt). The library is licensed under Apache 2.0.
