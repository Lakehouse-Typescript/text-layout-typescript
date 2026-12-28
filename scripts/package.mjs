import { deepEqual, equal, ok } from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { buildSync } from "esbuild"
import { chromium } from "playwright"

const cwd = mkdtempSync(join(tmpdir(), "text-layout-consumer-"))
const run = (file, args) => execFileSync(file, args, { cwd, encoding: "utf8" })
const write = (name, data) => writeFileSync(join(cwd, name), JSON.stringify(data))
try {
  const [tar] = JSON.parse(
    execFileSync("npm", ["pack", "--silent", "--json", "--pack-destination", cwd], { encoding: "utf8" }),
  )
  for (const { path } of tar.files)
    ok(!/^(test|src|node_modules|scripts)\/|\.(node|wasm|ttf|woff)$/.test(path), path)
  for (const name of ["README.md", "LICENSE", "dist/index.js", "dist/index.d.ts"])
    ok(
      tar.files.some((f) => f.path === name),
      name,
    )
  write("package.json", { name: "sample", type: "module", private: true })
  run("npm", [
    "install",
    "--ignore-scripts",
    "--no-audit",
    "--no-fund",
    "--prefer-offline",
    join(cwd, tar.filename),
  ])
  copyFileSync("test/api.ts", join(cwd, "api.ts"))
  write("tsconfig.json", {
    compilerOptions: {
      target: "ES2023",
      module: "NodeNext",
      types: [],
      strict: true,
      noEmit: true,
      lib: ["ES2023", "DOM"],
    },
    files: ["api.ts"],
  })
  run(resolve("node_modules/.bin/tsc"), ["-p", "tsconfig.json"])
  const names = ["NotoSans", "NotoSansArabic", "NotoSansHebrew", "NotoSansDevanagari"]
  const sources = names.map((id) => ({
    id,
    data: readFileSync("test/fonts/" + id + "-Regular.ttf").toString("base64"),
  }))
  write("fonts.json", sources)
  const text = "Office سلام שלום भारत"
  writeFileSync(
    join(cwd, "check.mjs"),
    `
    import { TextLayout } from "text-layout-typescript"
    import { readFileSync } from "node:fs"
    const sources=JSON.parse(readFileSync("fonts.json","utf8"))
    const engine=new TextLayout(sources.map(({id,data})=>({id,data:Buffer.from(data,"base64")})))
    const result=engine.layout(${JSON.stringify(text)},{fontSize:28,width:360})
    console.log(JSON.stringify(result))
  `,
  )
  const node = JSON.parse(run(process.execPath, ["check.mjs"]))
  equal(node.lines.length, 1)
  deepEqual(
    [...new Set(node.lines[0].runs.map((run) => run.fontId))],
    [names[0], names[2], names[1], names[3]],
  )
  const bundle = buildSync({
    absWorkingDir: cwd,
    entryPoints: ["text-layout-typescript"],
    bundle: true,
    platform: "browser",
    format: "iife",
    globalName: "Typography",
    minify: true,
    write: false,
  }).outputFiles[0]
  const browser = await chromium.launch(existsSync(chromium.executablePath()) ? {} : { channel: "chrome" })
  try {
    const page = await browser.newPage()
    await page.addScriptTag({ content: bundle.text })
    const { result, ink } = await page.evaluate(
      ({ sources, text }) => {
        const engine = new Typography.TextLayout(
          sources.map(({ id, data }) => ({ id, data: Uint8Array.from(atob(data), (c) => c.charCodeAt(0)) })),
        )
        const result = engine.layout(text, { fontSize: 28, width: 360 })
        const canvas = document.createElement("canvas")
        canvas.width = 400
        canvas.height = 90
        const context = canvas.getContext("2d")
        context.beginPath()
        for (const line of result.lines) engine.tracePath(line.runs, context, 10 + line.x, 10 + line.baseline)
        context.fill()
        const ink = context.getImageData(0, 0, 400, 90).data.filter(Boolean).length
        return { result: JSON.parse(JSON.stringify(result)), ink }
      },
      { sources, text },
    )
    deepEqual(result, node)
    ok(ink > 450, "Expected visible glyphs in Chromium")
    console.log(
      "Verified " +
        tar.filename +
        " in a fresh Node consumer, strict TypeScript and Chromium " +
        browser.version() +
        " (" +
        ink +
        " pixels of glyph ink).",
    )
  } finally {
    await browser.close()
  }
} finally {
  rmSync(cwd, { recursive: true, force: true })
}
