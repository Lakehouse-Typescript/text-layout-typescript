# Text Layout TypeScript features

[Build the package](README.md#quick-start) and run `npm test` to exercise the [multilingual examples](https://github.com/Lakehouse-Typescript/text-layout-typescript/blob/main/test/text-layout.test.mjs). The [bundled fonts](https://github.com/Lakehouse-Typescript/text-layout-typescript/tree/main/test/fonts/) cover Latin, Arabic, Hebrew and Devanagari text.

## Measure and shape text

- Use `measure` for a line’s advance and `metrics` for ascent, descent and line gap. `shape` returns positioned glyphs in visual order with source ranges for the original text.
- Choose a preferred font and apply fallback to complete graphemes. Adjust kerning, ligatures, letter spacing or word spacing for the selected style.
- [Wrap a paragraph](README.md#measurements-and-wrapping) at words, grapheme boundaries or explicit line breaks. Each line carries its own baseline, width and horizontal offset.

## Draw the same layout twice

[Trace a paragraph](README.md#paint-a-paragraph) into Canvas 2D or a Skia path, or draw the shaped runs directly onto a Skia surface. The [HarfBuzz comparison](https://github.com/Lakehouse-Typescript/text-layout-typescript/blob/main/scripts/harfbuzz.mjs) checks glyph positions, advances and IDs across four writing systems.
