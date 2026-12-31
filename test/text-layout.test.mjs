import { test } from "node:test"
import { deepEqual, equal, ok, throws } from "node:assert/strict"
import { readFileSync } from "node:fs"
import { TextLayout } from "text-layout-typescript"

const fonts = ["", "Arabic", "Hebrew", "Devanagari"].map((suffix) => ({
  id: suffix || "Latin",
  data: readFileSync(new URL("./fonts/NotoSans" + suffix + "-Regular.ttf", import.meta.url)),
}))
const layout = new TextLayout(fonts)
const style = { fontSize: 20 }
const close = (a, b) => ok(Math.abs(a - b) < 1e-8, "Expected " + a + " near " + b)

test("font data is owned by the engine and metrics scale with the preferred face", () => {
  const data = Uint8Array.from(fonts[0].data)
  const privateLayout = new TextLayout([{ id: "copy", data: data.buffer }])
  data.fill(0)
  equal(privateLayout.measure("office", style), layout.measure("office", style))
  const metrics = layout.metrics(style)
  ok(metrics.ascent > 0 && metrics.descent > 0)
  close(layout.metrics({ fontSize: 40 }).ascent, metrics.ascent * 2)
  ok(layout.metrics({ ...style, fontId: "Arabic" }).ascent !== metrics.ascent)
  equal(layout.measure("", style), 0)
  deepEqual(layout.shape("", style), [])
})

test("kerning, ligatures and explicit feature overrides use OpenType positions", () => {
  ok(layout.measure("AV", style) < layout.measure("AV", { ...style, features: { kern: false } }))
  const [ligature] = layout.shape("office", style)
  equal(ligature.glyphs.length, 4)
  equal(layout.shape("office", { ...style, features: { liga: false } })[0].glyphs.length, 6)
  equal(layout.shape("office", style)[0].glyphs.length, 4)
  close(
    ligature.width,
    ligature.glyphs.reduce((x, glyph) => x + glyph.advance, 0),
  )
  close(layout.measure("office", { fontSize: 10 }), ligature.width / 2)
})

test("grapheme spacing keeps combining marks attached and counts each word separator", () => {
  const spacing = { ...style, letterSpacing: 2, wordSpacing: 4 }
  close(layout.measure("A  B", spacing) - layout.measure("A  B", style), 16)
  close(layout.measure("👩‍💻", spacing) - layout.measure("👩‍💻", style), 2)
  const [before] = layout.shape("a\u0308\u0301b", style)
  const [after] = layout.shape("a\u0308\u0301b", spacing)
  equal(after.glyphs[1].x, before.glyphs[1].x)
  close(after.glyphs[2].x - before.glyphs[2].x, 2)
  close(after.width - before.width, 4)
})

test("a fallback face shapes each complete Arabic, Hebrew or Devanagari run", () => {
  const text = "Office سلام שלום भारत"
  const runs = layout.shape(text, style)
  const scripts = runs.filter((r) => r.fontId !== "Latin")
  deepEqual(
    scripts.map((r) => [r.fontId, text.slice(r.start, r.end), r.direction]),
    [
      ["Hebrew", "שלום", "rtl"],
      ["Arabic", "سلام", "rtl"],
      ["Devanagari", "भारत", "ltr"],
    ],
  )
  let x = 0
  for (const run of runs) {
    close(run.x, x)
    ok(run.glyphs.every((g) => g.id !== 0))
    x += run.width
  }
  close(layout.measure(text, style), x)
  const [arabic] = layout.shape("سلام", style)
  equal(arabic.glyphs.length, 3)
  equal(layout.shape("😀", style)[0].end, 2)
})

test("mixed directions keep digits in logical order and mirror RTL brackets", () => {
  const text = "אב (123)"
  const runs = layout.shape(text, style)
  deepEqual(
    runs.map((r) => text.slice(r.start, r.end)),
    [")", "123", " (", "אב"],
  )
  equal(runs[0].glyphs[0].id, layout.shape("(", style)[0].glyphs[0].id)
  deepEqual(runs[1].glyphs, layout.shape("123", style)[0].glyphs)
  deepEqual(layout.shape("\u2066שלום\u2069", style)[0].glyphs, layout.shape("שלום", style)[0].glyphs)
})

test("leading emoji keep the paragraph direction across wraps and explicit overrides", () => {
  for (const text of ["😀 مرحبا", "👩‍💻 שלום"]) {
    const options = { ...style, width: 300 }
    const [line] = layout.layout(text, options).lines
    close(line.x + line.width, options.width)
    const split = text.indexOf(" ") + 1
    deepEqual(
      line.runs.map((run) => [run.start, run.end, run.direction]),
      [
        [split, text.length, "rtl"],
        [0, split, "rtl"],
      ],
    )
    equal(layout.layout(text, { ...options, direction: "ltr" }).lines[0].x, 0)
    const narrow = layout.layout(text, { ...options, width: 1 })
    equal(narrow.lines.length, 2)
    for (const part of narrow.lines) {
      close(part.x + part.width, 1)
      equal(part.text, text.slice(part.start, part.end))
    }
  }
})

test("supplementary characters use their own direction without shifting UTF-16 ranges", () => {
  const text = "שלום 😀 123"
  deepEqual(
    layout.shape(text, style).map((run) => [text.slice(run.start, run.end), run.direction]),
    [
      ["123", "ltr"],
      [" 😀 ", "rtl"],
      ["שלום", "rtl"],
    ],
  )
  // An Adlam letter is strong RTL even when the next word is Latin.
  const [line] = layout.layout("\u{1e90f} abc", { ...style, width: 200 }).lines
  close(line.x + line.width, 200)
  equal(line.runs.at(-1).direction, "rtl")
})

test("line break opportunities use UTF-16 offsets, hard breaks and nonbreaking spaces", () => {
  deepEqual(layout.breakPoints(""), [])
  deepEqual(layout.breakPoints("A\u00a0B C"), [4, 5])
  deepEqual(layout.breakPoints("a\r\nb"), [3, 4])
  deepEqual(layout.breakPoints("漢字"), [1, 2])
  deepEqual(layout.breakPoints("\u0600名"), [2])
  deepEqual(layout.breakPoints("👨‍👩‍👧‍👧"), [11])
})

test("word joiners prevent breaks without disrupting kerning, spacing or Arabic shaping", () => {
  for (const [text, plain] of [
    ["A\u2060V", "AV"],
    ["سل\u2060ام", "سلام"],
  ]) {
    for (const options of [style, { ...style, letterSpacing: 2 }]) {
      const [expected] = layout.shape(plain, options)
      deepEqual(layout.shape(text, options), [{ ...expected, end: text.length }])
    }
  }
  const joined = "A \u2060B"
  deepEqual(layout.breakPoints(joined), [joined.length])
  equal(layout.layout(joined, { ...style, width: 1 }).lines.length, 1)
})

test("word wrapping preserves logical source ranges, newlines and a trailing empty line", () => {
  const source = "one two three\r\n\nnext\n"
  const width = layout.measure("one two", style)
  const block = layout.layout(source, { ...style, width, lineHeight: 30 })
  deepEqual(
    block.lines.map((l) => l.text),
    ["one two", "three", "", "next", ""],
  )
  equal(block.height, 150)
  close(block.width, width)
  for (const [i, line] of block.lines.entries()) {
    equal(line.y, i * 30)
    equal(line.text, source.slice(line.start, line.end))
    close(line.width, layout.measure(line.text, style))
    for (const run of line.runs) ok(run.start >= line.start && run.end <= line.end)
  }
  equal(layout.layout("unbreakable", { ...style, width: 1 }).lines.length, 1)
  equal(layout.layout("a b c", { ...style, width: 1, wrap: "none" }).lines.length, 1)
})

test("grapheme wrapping makes progress even with a zero-width column", () => {
  const values = ["a\u0301", "👨‍👩‍👧‍👧", "क्षि", "🌿"]
  const text = values.join("")
  const block = layout.layout(text, { ...style, width: 0, wrap: "grapheme" })
  deepEqual(
    block.lines.map((l) => l.text),
    values,
  )
  equal(block.lines.at(-1).end, text.length)
})

test("narrow grapheme lines keep formatting controls with text and preserve source offsets", () => {
  const text = "\u2066a\u200b\u200bb\u00ad\u00adc\u2069"
  const block = layout.layout(text, { ...style, width: 1, wrap: "grapheme", lineHeight: 24 })
  equal(block.height, 72)
  deepEqual(
    block.lines.map((line) => [line.start, line.end, line.runs[0].start, line.runs[0].end]),
    [
      [0, 2, 1, 2],
      [2, 5, 4, 5],
      [5, 9, 7, 8],
    ],
  )
  equal(block.lines.map((line) => line.text).join(""), text)
  deepEqual(
    block.lines.map((line) => line.width),
    ["a", "b", "c"].map((char) => layout.measure(char, style)),
  )
})

test("word wrapping skips empty candidates without changing Unicode break opportunities", () => {
  const text = "\u200b  hi\u200bthere\u200b\u2069"
  deepEqual(layout.breakPoints(text), [3, 6, 12, 13])
  const block = layout.layout(text, { ...style, width: 0 })
  deepEqual(
    block.lines.map((line) => [line.text, line.start, line.end]),
    [
      ["\u200b  hi\u200b", 0, 6],
      ["there\u200b\u2069", 6, 13],
    ],
  )
})

test("explicit breaks still delimit empty and control-only lines", () => {
  const text = "\ufeffA\u2060\r\n\u200b\u00ad\u2069\n"
  for (const wrap of ["word", "grapheme"]) {
    const block = layout.layout(text, { ...style, width: 0, wrap })
    deepEqual(
      block.lines.map((line) => [line.text, line.start, line.end, line.runs.length]),
      [
        ["\ufeffA\u2060", 0, 3, 1],
        ["\u200b\u00ad\u2069", 5, 8, 0],
        ["", 9, 9, 0],
      ],
    )
  }
})

test("alignment uses each paragraph's own base direction and line baseline", () => {
  const block = layout.layout("Hello\nשלום", { ...style, width: 240, lineHeight: 40 })
  equal(block.lines[0].x, 0)
  close(block.lines[1].x + block.lines[1].width, 240)
  close(block.lines[0].baseline, (40 + layout.metrics(style).ascent - layout.metrics(style).descent) / 2)
  const center = layout.layout("Hello", { ...style, width: 240, align: "center" }).lines[0]
  close(2 * center.x + center.width, 240)
  const rtl = layout.layout("Hello", { ...style, width: 240, direction: "rtl" }).lines[0]
  close(rtl.x + rtl.width, 240)
})

test("Canvas and Skia paths receive identical translated outlines", () => {
  const runs = layout.shape("A سلام भारत", style)
  function record(skia, x = 0, y = 0) {
    const commands = []
    const moveTo = (...points) => commands.push(["M", ...points])
    const lineTo = (...points) => commands.push(["L", ...points])
    const quadTo = (...points) => commands.push(["Q", ...points])
    const cubicTo = (...points) => commands.push(["C", ...points])
    const close = () => commands.push(["Z"])
    const target = skia
      ? { moveTo, lineTo, quadTo, cubicTo, close }
      : { moveTo, lineTo, quadraticCurveTo: quadTo, bezierCurveTo: cubicTo, closePath: close }
    layout.tracePath(runs, target, x, y)
    return commands
  }
  const actual = record(false)
  deepEqual(actual, record(true))
  ok(actual.some((c) => c[0] === "Q"))
  ok(actual.some((c) => c[0] === "Z"))
  const shifted = record(true, 20, 70)
  for (const [index, command] of actual.entries())
    for (let i = 1; i < command.length; i++) close(shifted[index][i] - command[i], i % 2 ? 20 : 70)
})

test("invalid sizes, directions, font IDs and data are rejected", () => {
  throws(() => new TextLayout([]), RangeError)
  throws(() => new TextLayout([fonts[0], fonts[0]]), TypeError)
  throws(() => new TextLayout([{ id: "broken", data: new Uint8Array(8) }]))
  throws(() => layout.measure("a", { fontSize: 0 }), RangeError)
  throws(() => layout.measure("a", { ...style, fontId: "missing" }), RangeError)
  throws(() => layout.measure("a", { ...style, letterSpacing: NaN }), RangeError)
  throws(() => layout.layout("a", { ...style, width: -1 }), RangeError)
  throws(() => layout.layout("a", { ...style, lineHeight: Infinity }), RangeError)
  throws(() => layout.layout("a", { ...style, direction: "vertical" }), TypeError)
  throws(() => layout.tracePath([], {}, 0, Infinity), RangeError)
})

test("Unicode ranges narrow eligible faces while preserving complete graphemes", () => {
  const ranges = [[65, 90]]
  const upper = { id: "caps", data: fonts[0].data, unicodeRanges: ranges }
  const engine = new TextLayout([upper, fonts[0]])
  ranges[0][0] = 99
  const text = "AbC\u0301D"
  deepEqual(
    engine.shape(text, style).map((r) => [r.fontId, text.slice(r.start, r.end)]),
    [
      ["caps", "A"],
      ["Latin", "bC\u0301"],
      ["caps", "D"],
    ],
  )
  deepEqual(new TextLayout([fonts[0]]).shape("office", style), layout.shape("office", style))
  throws(() => new TextLayout([{ ...upper, unicodeRanges: [[100, 10]] }]), /code-point/)
})

test("a discretionary hyphen participates in fitting only at the chosen wrap", () => {
  const word = "Inter\u00adnational"
  const shown = "Inter\u2010"
  const width = layout.measure(shown, style)
  const first = layout.layout(word, { ...style, width }).lines[0]
  equal(first.text, word.slice(0, 6))
  equal(first.end, 6)
  close(first.width, width)
  deepEqual(first.runs, layout.shape(shown, style))
  close(layout.measure(word, style), layout.measure("International", style))
  for (const text of [word, "Inter\u00ad", "Inter\u00ad\nnext"]) {
    const line = layout.layout(text, { ...style, width: 300 }).lines[0]
    close(line.width, layout.measure(line.text.replace("\u00ad", ""), style))
  }
  const source = "See " + word
  const fit = layout.measure("See Inter", style) + 1
  deepEqual(
    layout.layout(source, { ...style, width: fit }).lines.map((line) => line.text),
    ["See", "Inter\u00ad", "national"],
  )
})

test("a wide discretionary hyphen does not force a break when the whole word fits", () => {
  const width = layout.measure("sushi", style)
  ok(layout.measure("sush\u2010", style) > width)
  for (const wrap of ["word", "grapheme"]) {
    for (const word of ["sush\u00adi", "sush\u00ad\u00adi"]) {
      const block = layout.layout(word, { ...style, width, wrap })
      equal(block.lines.length, 1)
      const [line] = block.lines
      equal(line.text, word)
      equal(line.end, word.length)
      close(line.width, width)
      deepEqual(line.runs, layout.shape(word, style))
    }
  }
})

test("word wrapping can fit past a hyphen without swallowing the next word", () => {
  const label = "See tax\u00adi"
  const width = layout.measure("See taxi", style)
  const block = layout.layout(label + " now", { ...style, width })
  deepEqual(
    block.lines.map((line) => [line.text, line.start, line.end]),
    [
      [label, 0, label.length],
      ["now", label.length + 1, label.length + 4],
    ],
  )
  close(block.lines[0].width, width)
})

test("a wrapped Hebrew label keeps the hyphen in the same font and source range", () => {
  const options = { ...style, width: 33, direction: "rtl" }
  const line = layout.layout("A\nשל\u00adום", options).lines[1]
  const [run] = line.runs
  equal(line.runs.length, 1)
  equal(run.fontId, "Hebrew")
  equal(run.direction, "rtl")
  deepEqual([run.start, run.end], [2, 5])
  deepEqual(run.glyphs, layout.shape("של\u2010", { ...options, fontId: "Hebrew" })[0].glyphs)
  close(line.x + line.width, 33)
})

test("label reuse keeps returned runs private and observes every style edit", () => {
  const label = "Office AV שלום"
  const mutable = { fontSize: 18, features: { kern: true, liga: true } }
  const expected = layout.shape(label, mutable)
  const current = layout.shape(label, mutable)
  current[0].glyphs[0].x = 999
  current[0].glyphs.pop()
  current[0].width = 0
  current.pop()
  deepEqual(layout.shape(label, mutable), expected)
  close(layout.measure(label, mutable), expected.at(-1).x + expected.at(-1).width)
  const comparison = new TextLayout(fonts)
  for (const update of [
    { fontSize: 24 },
    { letterSpacing: 2 },
    { wordSpacing: 5 },
    { direction: "rtl" },
    { fontId: "Hebrew" },
    { language: "TRK" },
  ]) {
    Object.assign(mutable, update)
    deepEqual(layout.shape(label, mutable), comparison.shape(label, mutable))
  }
  mutable.features.kern = false
  mutable.features.liga = false
  deepEqual(layout.shape(label, mutable), comparison.shape(label, mutable))
  for (let i = 0; i < 256; i++) layout.measure("Row " + i, style)
  deepEqual(layout.shape(label, { fontSize: 18, features: { kern: true, liga: true } }), expected)
})
