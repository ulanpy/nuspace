function blockId(prefix: string): string {
  const id =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
  return `${prefix}-${id}`
}

/**
 * Starter Puck document for Blank Page creation: generous top/bottom `Space`,
 * `Heading`, and `Text` inside a comfortable reading measure.
 */
export function createBlankPageContent(title?: string): Record<string, unknown> {
  const cleanTitle = title?.trim()
  return {
    root: {
      props: {
        backgroundColor: "#ffffff",
        textColor: "",
        accentColor: "#1d4ed8",
        fontFamily: "Inter",
        borderRadius: "12px",
        contentWidth: "960px",
      },
    },
    zones: {},
    content: [
      {
        type: "Space",
        props: {
          id: blockId("Space"),
          size: "40px",
          direction: "vertical",
        },
      },
      {
        type: "Heading",
        props: {
          id: blockId("Heading"),
          text: cleanTitle || "Untitled Page",
          level: "1",
          size: 20,
          align: "left",
          layout: {
            grow: false,
            padding: "8px",
            spanCol: 1,
            spanRow: 1,
            paddingX: "16px",
          },
        },
      },
      {
        type: "Space",
        props: {
          id: blockId("Space"),
          size: "16px",
          direction: "vertical",
        },
      },
      {
        type: "Text",
        props: {
          id: blockId("Text"),
          text: "Start writing your page here.",
          size: 16,
          align: "left",
          maxWidth: "",
          layout: {
            grow: false,
            padding: "0px",
            spanCol: 1,
            spanRow: 1,
            paddingX: "16px",
          },
        },
      },
      {
        type: "Space",
        props: {
          id: blockId("Space"),
          size: "48px",
          direction: "vertical",
        },
      },
    ],
  }
}
