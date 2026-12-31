import { deepEqual, equal } from "node:assert/strict"
import { readFileSync } from "node:fs"
import * as hb from "harfbuzzjs"
import { TextLayout } from "text-layout-typescript"

// Use font units to compare integer positioning without rounding CSS pixels.
const cases = [
  [
    "",
    [
      "ffi",
      "AVATAR",
      "A\u2060V",
      "office",
      "Crème",
      "e\u0301",
      "A\u0301V",
      "café",
      "naïve",
      "fi",
      "typography",
      "(hello)",
    ],
  ],
  ["Arabic", ["سلام", "سل\u2060ام", "السلام", "مرحبا", "مَرْحَبًا", "الْعَرَبِيَّةُ", "كتاب"]],
  ["Hebrew", ["שלום", "עולם", "שָׁלוֹם"]],
  ["Devanagari", ["भारत", "हिन्दी", "नमस्ते", "कर्म", "क्षि"]],
]
let count = 0,
  glyphs = 0
for (const [suffix, texts] of cases) {
  const data = readFileSync(new URL("../test/fonts/NotoSans" + suffix + "-Regular.ttf", import.meta.url))
  const face = new hb.Face(new hb.Blob(Uint8Array.from(data).buffer))
  const font = new hb.Font(face)
  const engine = new TextLayout([{ id: "fixture", data }])
  for (const text of texts) {
    const buffer = new hb.Buffer()
    buffer.addText(text)
    // TextLayout omits invisible controls from its returned glyphs.
    buffer.setFlags(hb.BufferFlag.REMOVE_DEFAULT_IGNORABLES)
    buffer.guessSegmentProperties()
    hb.shape(font, buffer)
    let x = 0
    const expected = buffer.getGlyphInfosAndPositions().map(({ codepoint, xOffset, yOffset, xAdvance }) => {
      const glyph = { id: codepoint, x: x + xOffset, y: -yOffset || 0, advance: xAdvance }
      x += xAdvance
      return glyph
    })
    const runs = engine.shape(text, { fontSize: face.upem })
    equal(runs.length, 1, text)
    deepEqual(runs[0].glyphs, expected, text)
    equal(runs[0].width, x, text)
    count++
    glyphs += expected.length
  }
}
console.log(
  "Matched HarfBuzz glyph IDs, advances and positions for " +
    glyphs +
    " glyphs in " +
    count +
    " samples across " +
    cases.length +
    " scripts.",
)
