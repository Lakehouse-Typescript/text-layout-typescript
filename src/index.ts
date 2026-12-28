import { create } from "fontkit"
import { advance, levels, metrics, shapeLine, type Face } from "./shape.js"
import { traceRun } from "./outline.js"
import { breakPoints, paragraph } from "./paragraph.js"
import type {
  FontMetrics,
  FontSource,
  GlyphRun,
  LayoutOptions,
  Paragraph,
  PathSink,
  TextStyle,
} from "./types.js"

export type * from "./types.js"

export class TextLayout {
  readonly #faces: Face[] = []
  readonly #ids = new Map<string, Face>()
  constructor(sources: readonly FontSource[]) {
    if (!sources.length) throw new RangeError("Provide at least one font")
    for (const { id, data, postscriptName, unicodeRanges } of sources) {
      if (typeof id !== "string" || !id.trim() || this.#ids.has(id))
        throw new TypeError("Expected a unique nonempty font id")
      const font = create(
        data instanceof Uint8Array ? Uint8Array.from(data) : new Uint8Array(data.slice(0)),
        postscriptName,
      )
      if (!font || !("layout" in font))
        throw new TypeError("Select a font from the collection by postscriptName")
      const ranges = unicodeRanges?.map(([first, last]) => {
        if (
          !Number.isInteger(first) ||
          !Number.isInteger(last) ||
          first < 0 ||
          last < first ||
          last > 0x10ffff
        )
          throw new RangeError("Expected inclusive Unicode code-point ranges")
        return [first, last] as const
      })
      const face = { id, font, ranges }
      this.#faces.push(face)
      this.#ids.set(id, face)
    }
  }
  #face(id: string) {
    const face = this.#ids.get(id)
    if (!face) throw new RangeError("Unknown font id " + id)
    return face
  }
  #select(style: TextStyle) {
    if (!Number.isFinite(style.fontSize) || style.fontSize <= 0)
      throw new RangeError("Expected a positive finite fontSize")
    if (!Number.isFinite(style.letterSpacing ?? 0) || !Number.isFinite(style.wordSpacing ?? 0))
      throw new RangeError("Expected finite spacing")
    if (!["ltr", "rtl", "auto"].includes(style.direction ?? "auto"))
      throw new TypeError("Unexpected direction")
    if (style.fontId === undefined || style.fontId === this.#faces[0].id) return this.#faces
    const face = this.#face(style.fontId)
    return [face, ...this.#faces.filter((f) => f !== face)]
  }
  metrics(style: TextStyle): FontMetrics {
    return metrics(this.#select(style)[0].font, style.fontSize)
  }
  shape(text: string, style: TextStyle): GlyphRun[] {
    const line = text.replace(/[\n\r\t\f\v\u0085\u2028\u2029]/g, " ")
    return shapeLine(this.#select(style), line, style, levels(line, style), 0, line.length)
  }
  measure(text: string, style: TextStyle): number {
    return advance(this.shape(text, style))
  }
  layout(text: string, options: LayoutOptions): Paragraph {
    return paragraph(this.#select(options), text, options)
  }
  breakPoints(text: string): number[] {
    return breakPoints(text)
  }
  tracePath(runs: readonly GlyphRun[], sink: PathSink, x = 0, baseline = 0): void {
    if (!Number.isFinite(x) || !Number.isFinite(baseline))
      throw new RangeError("Expected finite baseline coordinates")
    for (const run of runs) traceRun(this.#face(run.fontId).font, run, sink, x, baseline)
  }
}
