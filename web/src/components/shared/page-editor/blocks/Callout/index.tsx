import { type CSSProperties } from "react"
import type { ComponentConfig } from "@puckeditor/core"

import { Section } from "@/components/shared/page-editor/blocks/_shared/section"
import {
  getComponentStyle,
  getIcon,
  iconSelectOptions,
  optionsField,
  resolveRadius,
  styleFields,
  withLayout,
  type ComponentStyleProps,
  type WithLayout,
} from "@/components/shared/page-editor/blocks/_lib"

export type CalloutTone = "subtle" | "outlined" | "emphasis" | "warning"

type LegacyCalloutTone = CalloutTone | "neutral" | "accent"

export type CalloutProps = WithLayout<
  ComponentStyleProps & {
    title?: string
    text?: string
    tone?: LegacyCalloutTone
    icon?: string
  }
>

const TONE_STYLES: Record<CalloutTone, { border: string; background: string }> = {
  subtle: {
    border: "1px solid color-mix(in srgb, currentColor 12%, transparent)",
    background: "color-mix(in srgb, currentColor 3.5%, transparent)",
  },
  outlined: {
    border: "1px solid color-mix(in srgb, currentColor 18%, transparent)",
    background: "transparent",
  },
  emphasis: {
    border:
      "1px solid color-mix(in srgb, var(--nuspace-accent, #1d4ed8) 22%, transparent)",
    background:
      "color-mix(in srgb, var(--nuspace-accent, #1d4ed8) 7%, transparent)",
  },
  warning: {
    border: "1px solid color-mix(in srgb, #d97706 32%, transparent)",
    background: "color-mix(in srgb, #f59e0b 8%, transparent)",
  },
}

function normalizeTone(tone?: LegacyCalloutTone): CalloutTone {
  if (tone === "neutral") return "subtle"
  if (tone === "accent") return "emphasis"
  if (tone && tone in TONE_STYLES) return tone
  return "subtle"
}

const CalloutInternal: ComponentConfig<CalloutProps> = {
  fields: {
    title: {
      type: "text",
      label: "Title",
      placeholder: "Optional heading",
      contentEditable: true,
    },
    text: {
      type: "textarea",
      label: "Message",
      contentEditable: true,
    },
    tone: {
      type: "radio",
      label: "Tone",
      options: [
        { label: "Subtle", value: "subtle" },
        { label: "Outlined", value: "outlined" },
        { label: "Emphasis", value: "emphasis" },
        { label: "Warning", value: "warning" },
      ],
    },
    icon: optionsField<CalloutProps["icon"]>("Icon", iconSelectOptions),
    ...styleFields({ backgroundDefault: "transparent" }),
  },
  defaultProps: {
    title: "Note",
    text: "Highlight important details, deadlines, or instructions here.",
    tone: "subtle",
    icon: "none",
    layout: {
      padding: "8px",
    },
  },
  render: ({ title, text = "", tone = "subtle", icon = "none", ...style }) => {
    const resolvedTone = normalizeTone(tone)
    const toneStyle = TONE_STYLES[resolvedTone]
    const showIcon = !!icon && icon !== "none"
    const Icon = getIcon(icon)

    const boxStyle: CSSProperties = {
      ...getComponentStyle(style),
      backgroundColor: style.backgroundColor || toneStyle.background,
      borderRadius: resolveRadius(
        style.radius,
        "var(--nuspace-radius, 12px)"
      ),
      border: toneStyle.border,
      padding: "18px 22px",
      display: "flex",
      alignItems: "flex-start",
      gap: 12,
    }

    return (
      <Section>
        <div style={boxStyle}>
          {showIcon ? (
            <Icon
              size={18}
              aria-hidden
              style={{
                flexShrink: 0,
                marginTop: 2,
                color:
                  resolvedTone === "emphasis"
                    ? "var(--nuspace-accent, #1d4ed8)"
                    : resolvedTone === "warning"
                      ? "#b45309"
                      : "currentColor",
                opacity:
                  resolvedTone === "emphasis" || resolvedTone === "warning"
                    ? 1
                    : 0.72,
              }}
            />
          ) : null}

          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 4,
              minWidth: 0,
            }}
          >
            {title ? (
              <div
                style={{
                  fontSize: 15,
                  fontWeight: 600,
                  letterSpacing: "-0.01em",
                  lineHeight: 1.35,
                }}
              >
                {title}
              </div>
            ) : null}
            {text ? (
              <p
                style={{
                  margin: 0,
                  fontSize: 14,
                  lineHeight: 1.6,
                  whiteSpace: "pre-line",
                  opacity: 0.86,
                }}
              >
                {text}
              </p>
            ) : null}
          </div>
        </div>
      </Section>
    )
  },
}

export const Callout = withLayout(CalloutInternal)
