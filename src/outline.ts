import type { Font } from "fontkit"
import type { GlyphRun, PathSink } from "./types.js"

export function traceRun(font: Font, run: GlyphRun, sink: PathSink, x: number, baseline: number) {
  const scale = run.fontSize / font.unitsPerEm
  for (const glyph of run.glyphs) {
    const left = x + run.x + glyph.x
    const top = baseline + glyph.y
    for (const { command, args } of font.getGlyph(glyph.id).path.commands) {
      const ax = left + scale * args[0]
      const ay = top - scale * args[1]
      switch (command) {
        case "moveTo":
          sink.moveTo(ax, ay)
          break
        case "lineTo":
          sink.lineTo(ax, ay)
          break
        case "quadraticCurveTo": {
          const bx = left + scale * args[2],
            by = top - scale * args[3]
          if ("quadTo" in sink) sink.quadTo(ax, ay, bx, by)
          else sink.quadraticCurveTo(ax, ay, bx, by)
          break
        }
        case "bezierCurveTo": {
          const bx = left + scale * args[2],
            by = top - scale * args[3]
          const cx = left + scale * args[4],
            cy = top - scale * args[5]
          if ("cubicTo" in sink) sink.cubicTo(ax, ay, bx, by, cx, cy)
          else sink.bezierCurveTo(ax, ay, bx, by, cx, cy)
          break
        }
        case "closePath":
          if ("closePath" in sink) sink.closePath()
          else sink.close()
      }
    }
  }
}
