import { LineBreaker } from "linebreak"
import { advance, graphemes, hiddenControl, levels, metrics, shapeLine, type Face } from "./shape.js"
import type { LayoutOptions, Paragraph, GlyphRun } from "./types.js"

export function breakPoints(text: string) {
  const points: number[] = []
  const breaker = new LineBreaker(text)
  for (let item = breaker.nextBreak(); item; item = breaker.nextBreak()) points.push(item.position)
  if (points.length < 2 || !/[^\x00-\x7f]/.test(text)) return points
  // Unicode versions can differ between the line breaker and the runtime.
  // Keep a wrap opportunity only when the shaper sees a whole grapheme.
  const result: number[] = []
  let i = 0
  for (const { index, segment } of graphemes.segment(text)) {
    const end = index + segment.length
    while (points[i] < end) i++
    if (points[i] === end) result.push(points[i++])
  }
  return result
}

function wrapPoints(text: string, wrap: "word" | "grapheme") {
  const points =
    wrap === "grapheme"
      ? Array.from(graphemes.segment(text), (g) => g.index + g.segment.length)
      : breakPoints(text)

  // Keep the last grapheme and any trailing controls on the same line,
  // even when that grapheme alone is wider than the column.
  let end = text.length
  while (end > 0 && hiddenControl.test(text[end - 1])) {
    end--
  }
  if (end < text.length) {
    while (points.length && points[points.length - 1] >= end) {
      points.pop()
    }
    points.push(text.length)
  }
  return points
}

function firstContent(text: string, start: number, wrap: "word" | "grapheme") {
  // A word break also consumes trailing spaces and tabs.
  let i = start
  while (i < text.length && (hiddenControl.test(text[i]) || (wrap === "word" && /[ \t]/.test(text[i])))) {
    i++
  }
  return i
}

export function paragraph(faces: Face[], text: string, style: LayoutOptions): Paragraph {
  const { width = Infinity, lineHeight, align = "start", wrap = "word" } = style
  if (typeof width !== "number" || !(width >= 0)) throw new RangeError("Expected a non-negative width")
  if (lineHeight !== undefined && (!Number.isFinite(lineHeight) || lineHeight < 0))
    throw new RangeError("Expected a non-negative finite lineHeight")
  if (!["none", "word", "grapheme"].includes(wrap)) throw new TypeError("Unexpected wrapping mode")
  if (!["start", "end", "left", "right", "center"].includes(align))
    throw new TypeError("Unexpected alignment")
  const result: Paragraph = { lines: [], height: 0, width: 0 }
  const base = metrics(faces[0].font, style.fontSize)
  function block(value: string, offset: number) {
    const embedding = levels(value, style)
    const rtl = embedding.paragraphs[0]?.level === 1 || (!value && style.direction === "rtl")
    const right = align === "right" || (align === "start" && rtl) || (align === "end" && !rtl)
    function emit(start: number, end: number, runs: GlyphRun[]) {
      const measured = advance(runs)
      const free = Number.isFinite(width) ? width - measured : 0
      const x = right ? free : align === "center" ? free / 2 : 0
      let { ascent, descent, lineGap } = base
      for (const run of runs) {
        ascent = Math.max(ascent, run.ascent)
        descent = Math.max(descent, run.descent)
        lineGap = Math.max(lineGap, run.lineGap)
        run.start += offset
        run.end += offset
      }
      const height = lineHeight ?? ascent + descent + lineGap
      const y = result.height
      const baseline = y + (height + ascent - descent) / 2
      result.lines.push({
        text: value.slice(start, end),
        start: start + offset,
        end: end + offset,
        x,
        y,
        width: measured,
        height,
        baseline,
        runs,
      })
      result.height += height
      result.width = Math.max(result.width, measured)
    }
    if (!value || !Number.isFinite(width) || wrap === "none") {
      emit(0, value.length, shapeLine(faces, value, style, embedding, 0, value.length))
      return
    }
    // Hard breaks (including CRLF) were split before entering this block.
    // Every remaining ASCII grapheme occupies exactly one UTF-16 unit.
    const points = wrap === "grapheme" && !/[^\x00-\x7f]/.test(value) ? undefined : wrapPoints(value, wrap)
    const count = points?.length ?? value.length
    const point = (i: number) => (points ? points[i] : i + 1)
    let start = 0,
      first = 0
    while (first < count) {
      // Start probing at a break with content. Keep the original start for
      // source offsets and retain one line for a control-only paragraph.
      const content = firstContent(value, start, wrap)
      while (first + 1 < count && point(first) <= content) {
        first++
      }
      function candidate(i: number) {
        let end = point(i)
        if (wrap === "word" && end < value.length) while (end > start && /[ \t]/.test(value[end - 1])) end--
        const runs = shapeLine(faces, value, style, embedding, start, end)
        const fits = advance(runs) <= width
        // A visible hyphen can be wider than the rest of the word. Only
        // stop probing if the prefix also overflows with the hyphen hidden.
        let prefixEnd = end
        if (!fits && end < value.length) {
          while (prefixEnd > start && value[prefixEnd - 1] === "\u00ad") {
            prefixEnd--
          }
        }
        const canExtend =
          fits ||
          (prefixEnd < end && advance(shapeLine(faces, value, style, embedding, start, prefixEnd)) <= width)
        return { i, end, runs, fits, canExtend, prefixEnd }
      }
      // Exponential probes bound work on long paragraphs with narrow lines.
      let best = candidate(first)
      if (best.canExtend) {
        let upper = count
        for (let step = 1; first + step < count; step *= 2) {
          const next = candidate(first + step)
          if (!next.canExtend) {
            upper = next.i
            break
          }
          best = next
        }
        while (best.i + 1 < upper) {
          const next = candidate(Math.floor((best.i + upper) / 2))
          if (!next.canExtend) {
            upper = next.i
          } else {
            best = next
          }
        }
      }
      // If the visible hyphen still overflows, fall back to an earlier
      // break. Adjacent soft hyphens all render the same prefix.
      while (!best.fits && best.i > first) {
        let i = best.i - 1
        while (i > first && point(i) > best.prefixEnd) {
          i--
        }
        best = candidate(i)
      }
      emit(start, best.end, best.runs)
      start = point(best.i)
      first = best.i + 1
    }
  }
  let start = 0
  for (const match of text.matchAll(/\r\n|[\r\n\v\f\u0085\u2028\u2029]/g)) {
    block(text.slice(start, match.index), start)
    start = match.index + match[0].length
  }
  block(text.slice(start), start)
  return result
}
