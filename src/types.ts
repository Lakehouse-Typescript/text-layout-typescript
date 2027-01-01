/** Inclusive start and end code points for a font face. */
export type UnicodeRange = readonly [start: number, end: number]

export interface FontSource {
  id: string
  data: Uint8Array | ArrayBuffer
  /** Select a single face from a collection. */
  postscriptName?: string
  /** Inclusive Unicode code-point ranges eligible for this face during fallback. */
  unicodeRanges?: readonly UnicodeRange[]
}

export interface TextStyle {
  fontSize: number
  /** Preferred font. Fallback follows registration order. */
  fontId?: string
  direction?: "ltr" | "rtl" | "auto"
  letterSpacing?: number
  wordSpacing?: number
  /** OpenType feature tags, e.g. { kern: false }. */
  features?: Readonly<Record<string, boolean | number>>
  /** OpenType language system tag. */
  language?: string
}

export interface FontMetrics {
  ascent: number
  descent: number
  lineGap: number
}

export interface Glyph {
  id: number
  /** Positioned origin relative to the run's baseline, with positive y down. */
  x: number
  y: number
  /** Horizontal pen movement in pixels, including spacing. */
  advance: number
}

export interface GlyphRun extends FontMetrics {
  fontId: string
  fontSize: number
  direction: "ltr" | "rtl"
  /** Logical UTF-16 offsets. The end is exclusive. */
  start: number
  end: number
  /** Horizontal offset from the line origin, in visual order. */
  x: number
  width: number
  glyphs: Glyph[]
}

export interface LayoutOptions extends TextStyle {
  width?: number
  lineHeight?: number
  wrap?: "word" | "grapheme" | "none"
  align?: "start" | "end" | "left" | "right" | "center"
}

export interface TextLine {
  text: string
  start: number
  end: number
  x: number
  y: number
  baseline: number
  width: number
  height: number
  runs: GlyphRun[]
}
export interface Paragraph {
  lines: TextLine[]
  width: number
  height: number
}

interface Lines {
  moveTo(x: number, y: number): void
  lineTo(x: number, y: number): void
}

export type PathSink = Lines &
  (
    | {
        quadTo(cx: number, cy: number, x: number, y: number): void
        cubicTo(c1x: number, c1y: number, c2x: number, c2y: number, x: number, y: number): void
        close(): void
      }
    | {
        quadraticCurveTo(cx: number, cy: number, x: number, y: number): void
        bezierCurveTo(c1x: number, c1y: number, c2x: number, c2y: number, x: number, y: number): void
        closePath(): void
      }
  )
