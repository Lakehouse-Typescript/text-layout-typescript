import factory, { type Bidi, type BidiCharTypeName, type EmbeddingLevels } from "bidi-js"
import type { Font } from "fontkit"
import { getScript } from "unicode-properties"
import type { TextStyle, GlyphRun } from "./types.js"

const bidi: Bidi = (factory as unknown as () => Bidi)()
export const graphemes = new Intl.Segmenter("und", { granularity: "grapheme" })

// bidi-js indexes UTF-16 units, so a surrogate pair otherwise looks like
// two strong LTR letters. Use one BMP character of the same bidi class
// for analysis only. Font selection and shaping use the original text.
const bidiSamples: Partial<Record<BidiCharTypeName, string>> = {
  AL: "ا",
  AN: "١",
  BN: "\u200b",
  EN: "0",
  ET: "$",
  L: "a",
  NSM: "\u0301",
  ON: "\ufffc",
  R: "א",
}

interface Embedding extends EmbeddingLevels {
  bidiText: string
  indexAt: (offset: number) => number
}

const identity = (offset: number) => offset

export function levels(text: string, style: TextStyle): Embedding {
  const bidiText = text.replace(
    /[\u{10000}-\u{10ffff}]/gu,
    (char) => bidiSamples[bidi.getBidiCharTypeName(char)] ?? "a",
  )
  const embedding = bidi.getEmbeddingLevels(bidiText, style.direction)
  if (bidiText === text) {
    return { ...embedding, bidiText, indexAt: identity }
  }
  // Map source offsets once per paragraph, including the exclusive end.
  const indices = new Uint32Array(text.length + 1)
  let index = 0
  for (let i = 0; i < text.length; i++) {
    indices[i] = index
    if (text.codePointAt(i)! > 0xffff) {
      indices[++i] = index
    }
    index++
  }
  indices[text.length] = index
  return { ...embedding, bidiText, indexAt: (offset) => indices[offset] }
}

// These controls form their own graphemes. Keep them for bidi and line
// breaking, but omit them from font selection and letter spacing.
export const hiddenControl = /^[\p{Bidi_Control}\u00ad\u200b\u2060\ufeff]$/u

export interface Face {
  id: string
  font: Font
  ranges?: readonly (readonly [number, number])[]
}

export function metrics(font: Font, size: number) {
  const scale = size / font.unitsPerEm
  return { ascent: font.ascent * scale, descent: -font.descent * scale, lineGap: font.lineGap * scale }
}

function covers(face: Face, code: number) {
  return (
    (!face.ranges || face.ranges.some(([a, b]) => code >= a && code <= b)) &&
    face.font.hasGlyphForCodePoint(code)
  )
}

function chooseFace(faces: Face[], cluster: string) {
  const codes = Array.from(cluster, (c) => c.codePointAt(0)!).filter(
    (cp) => !/\p{Default_Ignorable_Code_Point}/u.test(String.fromCodePoint(cp)),
  )
  return (
    faces.find((face) => codes.every((cp) => covers(face, cp))) ??
    faces.find((face) => covers(face, codes[0])) ??
    faces[0]
  )
}

interface Span {
  start: number
  end: number
  level: number
  script?: string
  face: Face
  text: string
}

function spans(faces: Face[], text: string, embedding: Embedding, start: number, end: number) {
  const line = text.slice(start, end)
  const { indexAt, levels } = embedding
  const level = levels[indexAt(start)]
  // A printable ASCII label uses one script and has no combining sequences.
  // Preserve full itemization for mirrored text, mixed levels or fallback.
  if (!(level % 2) && /^[ -~]+$/.test(line)) {
    let i = start
    while (i < end && levels[indexAt(i)] === level && covers(faces[0], text.charCodeAt(i))) {
      i++
    }
    if (i === end) return [{ start, end, face: faces[0], text: line, level }]
  }
  const result: Span[] = []
  for (const { index, segment } of graphemes.segment(line)) {
    const pos = start + index
    const level = levels[indexAt(pos)]
    const previous = result.at(-1)
    let clean = segment === "\t" ? " " : segment
    if (segment === "\u00ad" && pos + 1 === end && end < text.length) {
      // Shape the discretionary hyphen alongside its word, including its
      // kerning and direction. Keep the original UTF-16 range for selection.
      const unicode = previous && covers(previous.face, 0x2010)
      if (previous && (unicode || covers(previous.face, 0x2d))) {
        previous.text += unicode ? "\u2010" : "-"
        previous.end = end
        continue
      }
      clean = faces.some((face) => covers(face, 0x2010)) ? "\u2010" : "-"
    } else if (hiddenControl.test(segment)) {
      continue
    }
    const value = level % 2 ? Array.from(clean, (c) => bidi.getMirroredCharacter(c) ?? c).join("") : clean
    const face = chooseFace(faces, value)
    const name = getScript(value.codePointAt(0)!)
    const script = name === "Common" || name === "Inherited" || name === "Unknown" ? undefined : name
    if (
      previous &&
      previous.level === level &&
      previous.face === face &&
      (!script || !previous.script || script === previous.script)
    ) {
      previous.end = pos + segment.length
      previous.script ??= script
      previous.text += value
    } else result.push({ start: pos, end: pos + segment.length, level, face, script, text: value })
  }
  return visualOrder(result, embedding, indexAt(start), indexAt(end))
}

function visualOrder(spans: Span[], embedding: Embedding, start: number, end: number) {
  if (spans.length < 2) {
    return spans
  }
  // Reorder spans for this line only. The shaper handles glyph order within each span.
  const order = new Int32Array(end - start)
  for (const [i, span] of spans.entries()) {
    order.fill(i + 1, embedding.indexAt(span.start) - start, embedding.indexAt(span.end) - start)
  }
  for (const [a, b] of bidi.getReorderSegments(embedding.bidiText, embedding, start, end - 1)) {
    order.subarray(a - start, b + 1 - start).reverse()
  }
  const visual: Span[] = []
  for (const index of new Set(order)) {
    if (index) {
      visual.push(spans[index - 1])
    }
  }
  return visual
}

export function shapeLine(
  faces: Face[],
  text: string,
  style: TextStyle,
  embedding: Embedding,
  start: number,
  end: number,
) {
  const runs: GlyphRun[] = []
  let x = 0
  for (const span of spans(faces, text, embedding, start, end)) {
    const { font, id } = span.face
    const { fontSize, letterSpacing = 0, wordSpacing = 0 } = style
    const direction = span.level % 2 ? "rtl" : "ltr"
    const features = { ...(letterSpacing ? { liga: false, clig: false } : {}), ...style.features }
    const shaped = font.layout(span.text, features, undefined, style.language, direction)
    const scale = fontSize / font.unitsPerEm
    // Place spacing after a complete grapheme, preserving mark attachment.
    // A shaped glyph can consume several input scalars, as in a ligature.
    const gaps =
      letterSpacing || wordSpacing
        ? Array.from(graphemes.segment(span.text), ({ segment }) => ({
            length: Array.from(segment.normalize("NFC")).length,
            amount: letterSpacing + (segment === " " || segment === "\u00a0" ? wordSpacing : 0),
          }))
        : []
    if (direction === "rtl") gaps.reverse()
    let pen = 0,
      at = 0,
      consumed = 0
    const glyphs = shaped.glyphs.map((glyph, index) => {
      const p = shaped.positions[index]
      let advance = p.xAdvance * scale
      if (at < gaps.length) {
        consumed += glyph.codePoints.length
        while (at < gaps.length && (consumed >= gaps[at].length || index === shaped.glyphs.length - 1)) {
          consumed -= gaps[at].length
          advance += gaps[at++].amount
        }
      }
      const result = { id: glyph.id, x: pen + p.xOffset * scale, y: -p.yOffset * scale || 0, advance }
      pen += advance
      return result
    })
    runs.push({
      fontId: id,
      fontSize,
      direction,
      start: span.start,
      end: span.end,
      x,
      width: pen,
      glyphs,
      ...metrics(font, fontSize),
    })
    x += pen
  }
  return runs
}

export function advance(runs: GlyphRun[]) {
  const last = runs.at(-1)
  return last ? last.x + last.width : 0
}
