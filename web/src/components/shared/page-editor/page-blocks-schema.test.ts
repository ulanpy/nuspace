import { after, before, test } from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { createServer, type ViteDevServer } from "vite-plus"

/**
 * Drift guard between the Puck config and the committed block schema that the
 * backend validates against (and serves to AI clients):
 * backend/modules/pages/blocks/page-blocks.schema.json
 *
 * The real config is loaded through a throwaway Vite SSR server so JSX, the
 * `@/` alias and CSS imports resolve exactly as they do in the app.
 */

type Dict = Record<string, any> // oxlint-disable-line typescript/no-explicit-any

const HERE = path.dirname(fileURLToPath(import.meta.url))
const WEB_ROOT = path.resolve(HERE, "../../../..")
const SCHEMA_PATH = path.resolve(
  WEB_ROOT,
  "../backend/modules/pages/blocks/page-blocks.schema.json"
)

const schema: Dict = JSON.parse(readFileSync(SCHEMA_PATH, "utf8"))

let server: ViteDevServer
let config: Dict
let styleFields: Dict
let icons: Dict
let highlight: Dict
let options: Dict

before(async () => {
  server = await createServer({
    configFile: false,
    root: WEB_ROOT,
    logLevel: "error",
    appType: "custom",
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true, include: [] },
    resolve: { alias: { "@": path.join(WEB_ROOT, "src") } },
  })
  const dir = "/src/components/shared/page-editor"
  config = (await server.ssrLoadModule(`${dir}/config.tsx`)).pageEditorConfig
  styleFields = await server.ssrLoadModule(
    `${dir}/blocks/_lib/style-fields.tsx`
  )
  icons = await server.ssrLoadModule(`${dir}/blocks/_lib/icons.tsx`)
  options = await server.ssrLoadModule(`${dir}/blocks/_lib/options.ts`)
  highlight = await server.ssrLoadModule(`${dir}/blocks/CodeBlock/highlight.ts`)
})

after(async () => {
  await server?.close()
})

const byString = (list: unknown[]): unknown[] =>
  [...list].sort((a, b) => String(a).localeCompare(String(b)))

const keys = (value: unknown): string[] => Object.keys(value ?? {}).sort()

const values = (opts: { value: unknown }[]): unknown[] =>
  opts.map((option) => option.value)

/** Props the schema documents for old saved content only; the config never lists them. */
const nonLegacy = (props: Dict): string[] =>
  Object.keys(props)
    .filter((name) => !props[name].legacy)
    .sort()

/** Runtime-built field lists that need a parent block to resolve; compare the static ones. */
function fieldKeys(
  fields: Dict | undefined,
  defaults: Dict | undefined
): string[] {
  return [
    ...new Set([...Object.keys(fields ?? {}), ...Object.keys(defaults ?? {})]),
  ].sort()
}

test("schema and Puck config list the same block types", () => {
  assert.deepEqual(keys(schema.blocks), keys(config.components))
})

test("every block has a description, an example of its own type, and a writable flag", () => {
  for (const [name, block] of Object.entries<Dict>(schema.blocks)) {
    assert.ok(block.description, `${name} needs a description`)
    assert.equal(block.example?.type, name, `${name} example type`)
    assert.equal(typeof block.writable, "boolean", `${name}.writable`)
  }
})

test("each block's fields and defaultProps match the schema props", () => {
  for (const [name, block] of Object.entries<Dict>(schema.blocks)) {
    const component = config.components[name]
    assert.deepEqual(
      nonLegacy(block.props),
      fieldKeys(component.fields, component.defaultProps),
      `${name}: props drifted from fields/defaultProps`
    )
  }
})

test("slot, array and object props line up with the config field types", () => {
  for (const [name, block] of Object.entries<Dict>(schema.blocks)) {
    const fields: Dict = config.components[name].fields ?? {}
    for (const [prop, spec] of Object.entries<Dict>(block.props)) {
      if (spec.legacy) continue
      const field = fields[prop]
      if (!field) continue
      const where = `${name}.${prop}`
      assert.equal(
        field.type === "slot",
        spec.type === "slot",
        `${where}: slot`
      )
      assert.equal(
        field.type === "array",
        spec.type === "array",
        `${where}: array`
      )
      if (field.type === "object") {
        assert.equal(spec.type, "object", `${where}: object`)
        assert.deepEqual(
          keys(spec.properties),
          keys(field.objectFields),
          `${where}: object sub-fields`
        )
      }
      if (field.type === "array") {
        assert.deepEqual(
          keys(spec.items.properties),
          keys(field.arrayFields),
          `${where}: array item fields`
        )
        if (field.min !== undefined)
          assert.equal(spec.minItems, field.min, `${where}: min`)
        if (field.max !== undefined)
          assert.equal(spec.maxItems, field.max, `${where}: max`)
      }
      if (field.type === "number") {
        if (field.min !== undefined)
          assert.equal(spec.minimum, field.min, `${where}: min`)
        if (field.max !== undefined)
          assert.equal(spec.maximum, field.max, `${where}: max`)
      }
      if (field.type === "radio") {
        if (spec.type === "boolean") {
          assert.deepEqual(
            byString(values(field.options)),
            [false, true],
            `${where}: boolean radio`
          )
        } else {
          assert.deepEqual(
            byString(spec.enum),
            byString(values(field.options)),
            `${where}: radio options`
          )
        }
      }
    }
  }
})

test("schema defaults equal the config defaultProps", () => {
  for (const [name, block] of Object.entries<Dict>(schema.blocks)) {
    const defaults: Dict = config.components[name].defaultProps ?? {}
    for (const [prop, spec] of Object.entries<Dict>(block.props)) {
      if (spec.legacy) continue
      assert.deepEqual(spec.default, defaults[prop], `${name}.${prop} default`)
    }
    for (const prop of block.required) {
      assert.ok(prop in block.props, `${name}: required ${prop} is not a prop`)
    }
  }
})

test("shared option lists match the editor's pickers", () => {
  const spacing = values(options.spacingOptions)
  const gaps = ["0px", ...spacing]
  const expectations: Record<string, unknown[]> = {
    size: values(styleFields.textSizeOptions),
    fontSize: values(styleFields.textSizeOptions),
    radius: values(styleFields.radiusOptions),
    fontFamily: values(styleFields.fontOptions),
    icon: values(icons.iconSelectOptions),
    aspectRatio: values(styleFields.aspectRatioOptions),
    language: values(highlight.CODE_LANGUAGE_OPTIONS),
  }
  for (const [name, block] of Object.entries<Dict>(schema.blocks)) {
    for (const [prop, spec] of Object.entries<Dict>(block.props)) {
      // Image/Video/Hero `size` is s/m/l, not a text size.
      const isTextSize =
        (prop === "size" && ["Heading", "Text", "RichText"].includes(name)) ||
        prop === "fontSize"
      const expected =
        prop === "size" && !isTextSize
          ? name === "Space"
            ? spacing
            : undefined
          : expectations[prop === "fontSize" ? "fontSize" : prop]
      if (expected && !spec.legacy && spec.enum)
        assert.deepEqual(spec.enum, expected, `${name}.${prop} options`)
      if (prop === "layout") {
        for (const key of ["padding", "paddingX"]) {
          assert.deepEqual(
            spec.properties[key].enum,
            gaps,
            `${name}.layout.${key}`
          )
        }
      }
      if (prop === "buttons") {
        const item = spec.items.properties
        assert.deepEqual(
          item.icon.enum,
          expectations.icon,
          `${name}.buttons.icon`
        )
        assert.deepEqual(item.radius.enum, expectations.radius)
        assert.deepEqual(item.fontFamily.enum, expectations.fontFamily)
      }
      if (prop === "verticalGap" || prop === "horizontalGap") {
        assert.deepEqual(spec.enum, gaps, `${name}.${prop}`)
      }
    }
  }
  assert.deepEqual(
    schema.blocks.Hero.props.image.properties.aspectRatio.enum,
    expectations.aspectRatio
  )
})

test("root props match the root config", () => {
  const rootFields = Object.keys(config.root.fields).filter(
    (name) => !schema.root.uiOnlyProps.includes(name)
  )
  assert.deepEqual(keys(schema.root.props), byString(rootFields))
  assert.deepEqual(keys(schema.root.props), keys(config.root.defaultProps))
  for (const [name, spec] of Object.entries<Dict>(schema.root.props)) {
    assert.deepEqual(
      spec.default,
      config.root.defaultProps[name],
      `root.${name} default`
    )
  }
  for (const name of schema.root.uiOnlyProps) {
    assert.ok(name in config.root.fields, `uiOnly ${name} is not a root field`)
    assert.ok(!(name in config.root.defaultProps))
  }
  assert.deepEqual(
    schema.root.props.fontFamily.enum,
    values(styleFields.rootFontOptions)
  )
  assert.deepEqual(
    schema.root.props.borderRadius.enum,
    values(styleFields.rootRadiusOptions)
  )
  assert.deepEqual(
    schema.root.props.contentWidth.enum,
    values(styleFields.rootContentWidthOptions)
  )
})
