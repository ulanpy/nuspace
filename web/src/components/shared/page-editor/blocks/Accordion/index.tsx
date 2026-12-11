import { type CSSProperties } from "react"
import type { ComponentConfig } from "@puckeditor/core"

import { Section } from "@/components/shared/page-editor/blocks/_shared/section"
import {
  getComponentStyle,
  resolveRadius,
  styleFields,
  withLayout,
  type ComponentStyleProps,
  type WithLayout,
} from "@/components/shared/page-editor/blocks/_lib"

export type AccordionItem = {
  question: string
  answer: string
}

export type AccordionProps = WithLayout<
  ComponentStyleProps & {
    items?: AccordionItem[]
  }
>

const AccordionInternal: ComponentConfig<AccordionProps> = {
  fields: {
    items: {
      type: "array",
      label: "Items",
      getItemSummary: (item, i) => item.question || `Item #${i}`,
      defaultItemProps: {
        question: "Question",
        answer: "Answer details go here.",
      },
      arrayFields: {
        question: {
          type: "text",
          label: "Question / Header",
          contentEditable: true,
        },
        answer: {
          type: "textarea",
          label: "Answer / Content",
          contentEditable: true,
        },
      },
    },
    ...styleFields({ backgroundDefault: "transparent" }),
  },
  defaultProps: {
    items: [
      {
        question: "Question",
        answer: "Answer details go here.",
      },
    ],
    layout: {
      padding: "8px",
    },
  },
  render: ({ items = [], ...style }) => {
    const containerStyle: CSSProperties = {
      ...getComponentStyle(style),
      borderRadius: resolveRadius(
        style.radius,
        "var(--nuspace-radius, 12px)"
      ),
      border: "1px solid color-mix(in srgb, currentColor 14%, transparent)",
      overflow: "hidden",
    }

    return (
      <Section>
        <div style={containerStyle}>
          {items.map((item, index) => (
            <details
              key={index}
              style={{
                borderTop:
                  index === 0
                    ? "none"
                    : "1px solid color-mix(in srgb, currentColor 12%, transparent)",
                padding: "14px 18px",
              }}
            >
              <summary
                style={{
                  cursor: "pointer",
                  fontSize: 15,
                  fontWeight: 600,
                  lineHeight: 1.4,
                }}
              >
                {item.question}
              </summary>
              <p
                style={{
                  margin: "8px 0 0",
                  fontSize: 14,
                  lineHeight: 1.6,
                  opacity: 0.85,
                  whiteSpace: "pre-line",
                }}
              >
                {item.answer}
              </p>
            </details>
          ))}
        </div>
      </Section>
    )
  },
}

export const Accordion = withLayout(AccordionInternal)
