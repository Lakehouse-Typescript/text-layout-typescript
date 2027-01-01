# Text Layout TypeScript features

[Project overview](README.md) · [Quick start](README.md#quick-start)

[Build the package](README.md#quick-start) and run `npm test` to exercise the [multilingual examples](https://github.com/Lakehouse-Typescript/text-layout-typescript/blob/main/test/text-layout.test.mjs). The [bundled fonts](https://github.com/Lakehouse-Typescript/text-layout-typescript/tree/main/test/fonts/) cover Latin, Arabic, Hebrew and Devanagari text.

## Measure and shape text

- Use `measure` for a line’s advance and `metrics` for ascent, descent and line gap. `shape` returns positioned glyphs in visual order with source ranges for the original text.
- Choose a preferred font and apply fallback to complete graphemes. Adjust kerning, ligatures, letter spacing or word spacing for the selected style.
- [Wrap a paragraph](README.md#measurements-and-wrapping) at words, grapheme boundaries or explicit line breaks. Each line carries its own baseline, width and horizontal offset.
- Use a zero-width space (`\u200b`) to allow a word break or a word joiner (`\u2060`) to prevent one. Invisible controls stay with nearby text in narrow columns and keep their original source offsets.
- Insert a soft hyphen (`\u00ad`) to offer a break inside a long label. A line ending at that break includes the visible hyphen in its glyphs and width. Its text and offsets preserve the source.
- Reuse a `TextLayout` instance across chart panels and print previews. It keeps a bounded set of recently shaped labels and gives each caller independent glyph positions.

## Draw the same layout twice

[Trace a paragraph](README.md#paint-a-paragraph) into Canvas 2D or a Skia path, or draw the shaped runs directly onto a Skia surface. The [HarfBuzz comparison](https://github.com/Lakehouse-Typescript/text-layout-typescript/blob/main/scripts/harfbuzz.mjs) checks glyph positions, advances and IDs across four writing systems.
