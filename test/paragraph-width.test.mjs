import assert from "node:assert/strict"
import test from "node:test"
import { paragraph } from "../dist/paragraph.js"

const font = {
  unitsPerEm: 1,
  ascent: 1,
  descent: 0,
  lineGap: 0,
  hasGlyphForCodePoint: () => true,
  layout(text) {
    return {
      glyphs: Array.from(text, () => ({ id: 1 })),
      positions: Array.from(text, () => ({ xAdvance: 1, xOffset: 0, yOffset: 0 })),
    }
  },
}

function lines(text, width) {
  return paragraph([{ id: "mono", font }], text, { fontSize: 1, wrap: "grapheme", width }).lines
}

test("width must be numeric, with Infinity and omitted width unbounded", () => {
  for (const width of [null, true, "2", NaN, -1]) {
    assert.throws(() => lines("abc", width), /non-negative width/)
  }
  for (const width of [undefined, Infinity]) assert.equal(lines("abc", width).length, 1)
})

test("grapheme wrapping keeps source offsets across hard breaks and combining marks", () => {
  assert.deepEqual(
    lines("abc\r\nde\na\u0301b", 2).map(({ text, start, end }) => [text, start, end]),
    [
      ["ab", 0, 2],
      ["c", 2, 3],
      ["de", 5, 7],
      ["a\u0301", 8, 10],
      ["b", 10, 11],
    ],
  )
  assert.deepEqual(lines("abc", 0).map((line) => line.text), ["a", "b", "c"])
})
