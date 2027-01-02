# Text Layout TypeScript - Shape, measure and wrap multilingual text

Measure a line of English and Arabic text, wrap it to fit a column and draw the glyphs in Node.js or a browser. Once you supply the OpenType fonts, shaping and wrapping run synchronously using JavaScript and the platform’s Unicode segmentation support.

Node.js 20.17+ · [Quick start](#quick-start) · [Install from source](#install-from-source) · [Check a label at two widths](#check-a-label-at-two-widths) · [Features](https://github.com/Lakehouse-Typescript/text-layout-typescript/blob/main/FEATURES.md) · [Ecosystem](https://github.com/Lakehouse-Typescript/lakehouse-ecosystem-docs) · [Apache 2.0](LICENSE)

## Install from source

From the repository root, install the local build in a temporary app and copy the two fonts for the quick start.

```sh
npm install
app=$(mktemp -d)
npm pack --silent --pack-destination "$app"
npm --prefix "$app" install "$app"/*.tgz
cp test/fonts/NotoSans-Regular.ttf test/fonts/NotoSansArabic-Regular.ttf "$app"
(cd "$app" && node --input-type=module -e '
  import { readFileSync } from "node:fs"
  import { TextLayout } from "text-layout-typescript"
  const layout = new TextLayout([{ id: "latin", data: readFileSync("NotoSans-Regular.ttf") }])
  console.log(layout.measure("Welcome", { fontSize: 24 }).toFixed(2))
')
```

The word `Welcome` measures `103.58` pixels in Noto Sans at 24 pixels.

<a id="start-with-font-bytes"></a>

## Quick start

Lay out a bilingual greeting and check which fonts render each part. Run `cd "$app"` to open the temporary app from [Install from source](#install-from-source). For your own app, copy [Noto Sans](https://github.com/Lakehouse-Typescript/text-layout-typescript/blob/main/test/fonts/NotoSans-Regular.ttf) and [Noto Sans Arabic](https://github.com/Lakehouse-Typescript/text-layout-typescript/blob/main/test/fonts/NotoSansArabic-Regular.ttf) into its working directory. Save the example below as `layout.mjs` alongside the fonts and run `node layout.mjs`.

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

console.log(
  width.toFixed(2),
  runs.map((run) => run.fontId),
  paragraph.lines.length,
)
```

You’ll see `103.58`, `[ 'latin', 'arabic' ]` and `2`. Those are the width of `Welcome` in pixels, the fonts used for the bilingual greeting and the number of lines in the paragraph.

## Choose a font

- Give each font a unique `id` and supply its bytes as a `Uint8Array` or `ArrayBuffer`. In a browser, use `await response.arrayBuffer()`.
- Use `postscriptName` to select a face from a collection. The first registered face is the default. Set `fontId` to prefer another face for a call.
- To restrict a font to selected characters, set inclusive code-point pairs in `unicodeRanges`. For example, `[[0x41, 0x5a], [0x61, 0x7a]]` selects the basic Latin letters. The default uses the full character map.

The library picks the first registered font that covers the whole grapheme. If the character is outside all the available maps, the chosen font supplies its placeholder glyph.

## Paint a paragraph

Start with `layout` and `paragraph` from the quick start and a Canvas 2D context called `context`. The following loop places the paragraph 12 pixels from the left and 8 from the top. Each line’s `baseline` is measured down from the paragraph top, in both Canvas 2D and Skia.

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

## Check a label at two widths

Measure the same paragraph at full and half width with the same font. Compare the line breaks, then pass the measured lines to [CSS Fragmentation](https://github.com/Lakehouse-Typescript/css-fragmentation-typescript) to see how they fit into columns.

## Development

Run these checks from the repository root. To start with the locked dependency versions, use `npm ci` in the first step.

```sh
npm install
npm test
npm run test:harfbuzz
npm run test:package
```

The differential check compares glyph IDs, advances and positions against HarfBuzz for four writing systems. The package check installs a fresh tarball, verifies the public TypeScript types and draws a multilingual line in Chromium. Use `npx playwright install chromium` to install the browser locally.

The runtime uses [Fontkit](https://github.com/foliojs/fontkit), [bidi-js](https://github.com/lojjic/bidi-js) and [linebreak](https://github.com/foliojs/linebreak). The repository’s Noto test fonts are distributed under the [SIL Open Font License](https://github.com/Lakehouse-Typescript/text-layout-typescript/blob/main/test/fonts/OFL.txt). The library is licensed under Apache 2.0.
