import { LineBreaker } from "linebreak"
import { graphemes, hiddenControl } from "./shape.js"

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

export function wrapPoints(text: string, wrap: "word" | "grapheme") {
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

export function firstContent(text: string, start: number, wrap: "word" | "grapheme") {
  // A word break also consumes trailing spaces and tabs.
  let i = start
  while (i < text.length && (hiddenControl.test(text[i]) || (wrap === "word" && /[ \t]/.test(text[i])))) {
    i++
  }
  return i
}
