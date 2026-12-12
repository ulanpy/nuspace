import { test } from "node:test"
import assert from "node:assert/strict"
import type { Config } from "@puckeditor/core"
import { applyTemplate } from "./template"

function fakeConfig(): Config {
  return {
    components: {
      Text: {
        defaultProps: {
          text: "Body text",
          align: "left",
          textColor: "#0f172a",
        },
        fields: {},
      },
      Hero: {
        defaultProps: {
          title: "Hero",
          description: "<p>Description</p>",
          buttons: [],
          image: { url: "", alt: "", aspectRatio: "original" },
        },
        fields: {},
      },
      Flex: {
        defaultProps: { gap: 24, items: [] },
        fields: { items: { type: "slot" } },
      },
    },
  } as unknown as Config
}

test("replaces authored text, keeps layout and style", () => {
  const source = {
    root: {},
    content: [
      {
        type: "Text",
        props: {
          text: "Our real blurb",
          align: "center",
          textColor: "#123456",
        },
      },
    ],
  }
  const result = applyTemplate(source, fakeConfig())
  assert.deepEqual(result.content[0].props, {
    text: "Body text",
    align: "center",
    textColor: "#123456",
  })
})

test("replaces a nested image url but keeps the framing", () => {
  const source = {
    root: {},
    content: [
      {
        type: "Hero",
        props: {
          title: "Join us",
          buttons: [{ label: "Sign up", href: "/x" }],
          image: { url: "nuspace.kz/hero.jpg", aspectRatio: "4/3" },
        },
      },
    ],
  }
  const result = applyTemplate(source, fakeConfig())
  assert.deepEqual(result.content[0].props, {
    title: "Hero",
    description: "<p>Description</p>",
    buttons: [],
    image: { url: "", aspectRatio: "4/3" },
  })
})

test("walks nested Flex/Grid slots", () => {
  const source = {
    root: {},
    content: [
      {
        type: "Flex",
        props: {
          gap: 16,
          items: [
            { type: "Text", props: { text: "inner words", align: "right" } },
          ],
        },
      },
    ],
  }
  const result = applyTemplate(source, fakeConfig())
  assert.deepEqual(result.content[0].props, {
    gap: 16,
    items: [{ type: "Text", props: { text: "Body text", align: "right" } }],
  })
})

test("leaves unknown block types untouched", () => {
  const source = {
    root: {},
    content: [{ type: "Mystery", props: { anything: "at all" } }],
  }
  const result = applyTemplate(source, fakeConfig())
  assert.equal(result.content[0], source.content[0])
})

test("does not mutate the source data", () => {
  const source = {
    root: {},
    content: [{ type: "Text", props: { text: "real", align: "left" } }],
  }
  applyTemplate(source, fakeConfig())
  assert.equal(source.content[0].props.text, "real")
})

test("handles empty and missing content", () => {
  assert.deepEqual(
    applyTemplate({ root: {}, content: [] }, fakeConfig()).content,
    []
  )
  assert.deepEqual(
    (applyTemplate({ root: {} }, fakeConfig()) as Record<string, unknown>)
      .content,
    []
  )
})

test("clears authored fields on Card, Callout, Accordion and keeps Divider", () => {
  const cfg = {
    components: {
      Card: {
        defaultProps: {
          title: "Card title",
          subtitle: "",
          description: "Short description for this item.",
          badge: "",
          buttons: [],
          image: "",
          alt: "",
          backgroundColor: "#ffffff",
        },
        fields: {},
      },
      Callout: {
        defaultProps: {
          title: "Note",
          text: "Default note",
          tone: "subtle",
        },
        fields: {},
      },
      Accordion: {
        defaultProps: {
          items: [{ question: "Question", answer: "Answer details go here." }],
        },
        fields: {},
      },
      Divider: {
        defaultProps: { thickness: "1px", width: "full", align: "center" },
        fields: {},
      },
      CodeBlock: {
        defaultProps: {
          code: "print('hi')",
          language: "python",
          filename: "",
          theme: "dark",
        },
        fields: {},
      },
      Table: {
        defaultProps: {
          caption: "",
          tableData: {
            headers: ["Col 1"],
            rows: [["Cell 1"]],
            alignments: ["left"],
          },
          striped: true,
        },
        fields: {},
      },
    },
  } as unknown as Config

  const source = {
    root: {},
    content: [
      {
        type: "Card",
        props: {
          title: "Hoodie",
          subtitle: "9 000 KZT",
          badge: "In Stock",
          buttons: [{ label: "Buy", href: "/buy" }],
          image: "hoodie.jpg",
          backgroundColor: "#f8fafc",
        },
      },
      {
        type: "Callout",
        props: { title: "Important", text: "Pickup Friday", tone: "warning" },
      },
      {
        type: "Accordion",
        props: { items: [{ question: "Sizes?", answer: "S-XL" }] },
      },
      {
        type: "Divider",
        props: { thickness: "2px", width: "half", align: "center" },
      },
      {
        type: "CodeBlock",
        props: {
          code: "def bubbleSort(): pass",
          language: "typescript",
          filename: "sort.py",
          theme: "light",
        },
      },
      {
        type: "Table",
        props: {
          caption: "Complexity",
          tableData: {
            headers: ["Best", "Worst"],
            rows: [["O(n)", "O(n^2)"]],
            alignments: ["left", "right"],
          },
          striped: false,
        },
      },
    ],
  }

  const result = applyTemplate(source, cfg)
  assert.deepEqual(result.content[0].props, {
    title: "Card title",
    subtitle: "",
    description: "Short description for this item.",
    badge: "",
    buttons: [],
    image: "",
    alt: "",
    backgroundColor: "#f8fafc",
  })
  assert.deepEqual(result.content[1].props, {
    title: "Note",
    text: "Default note",
    tone: "warning",
  })
  assert.deepEqual(result.content[2].props, {
    items: [{ question: "Question", answer: "Answer details go here." }],
  })
  assert.deepEqual(result.content[3].props, {
    thickness: "2px",
    width: "half",
    align: "center",
  })
  assert.deepEqual(result.content[4].props, {
    code: "print('hi')",
    language: "typescript",
    filename: "",
    theme: "light",
  })
  assert.deepEqual(result.content[5].props, {
    caption: "",
    tableData: {
      headers: ["Col 1"],
      rows: [["Cell 1"]],
      alignments: ["left"],
    },
    striped: false,
  })
})
