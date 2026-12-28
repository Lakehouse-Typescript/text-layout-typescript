import {
  TextLayout,
  type FontSource,
  type GlyphRun,
  type Paragraph,
  type PathSink,
} from "text-layout-typescript"
declare const font: Uint8Array
declare const canvas: CanvasRenderingContext2D
const fonts: FontSource[] = [{ id: "latin", data: font }]
const engine = new TextLayout(fonts)
const style = { fontSize: 20, fontId: "latin", features: { kern: true } }
const shaped: GlyphRun[] = engine.shape("AV", style)
const width: number = engine.measure("AV", style)
const sink: PathSink = canvas
engine.tracePath(shaped, sink, 0, 30)
const block: Paragraph = engine.layout("A B", { ...style, width, align: "start", wrap: "word" })
for (const line of block.lines) engine.tracePath(line.runs, new Path2D(), line.x, line.baseline)
const breaks: number[] = engine.breakPoints("hello")
if (breaks.length) console.log(engine.metrics(style))
