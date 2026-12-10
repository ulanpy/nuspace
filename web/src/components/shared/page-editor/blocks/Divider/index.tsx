import { type CSSProperties } from "react"
import type { ComponentConfig, CustomField } from "@puckeditor/core"

import { Section } from "@/components/shared/page-editor/blocks/_shared/section"
import {
  ColorField,
  withLayout,
  type WithLayout,
} from "@/components/shared/page-editor/blocks/_lib"

export type DividerProps = WithLayout<{
  thickness?: "1px" | "2px"
  width?: "full" | "half" | "short"
  align?: "left" | "center" | "right"
  color?: string
}>

const WIDTH_VALUE: Record<NonNullable<DividerProps["width"]>, string> = {
  full: "100%",
  half: "50%",
  short: "96px",
}

const DividerInternal: ComponentConfig<DividerProps> = {
  fields: {
    thickness: {
      type: "radio",
      label: "Thickness",
      options: [
        { label: "Thin", value: "1px" },
        { label: "Bold", value: "2px" },
      ],
    },
    width: {
      type: "radio",
      label: "Width",
      options: [
        { label: "Full", value: "full" },
        { label: "Half", value: "half" },
        { label: "Short", value: "short" },
      ],
    },
    align: {
      type: "radio",
      label: "Align",
      options: [
        { label: "Left", value: "left" },
        { label: "Center", value: "center" },
        { label: "Right", value: "right" },
      ],
    },
    color: {
      type: "custom",
      label: "Color",
      defaultColor: "transparent",
      render: ColorField,
    } as CustomField<string | undefined> & { defaultColor: string },
  },
  defaultProps: {
    thickness: "1px",
    width: "full",
    align: "center",
    color: "",
    layout: {
      padding: "8px",
    },
  },
  render: ({
    thickness = "1px",
    width = "full",
    align = "center",
    color,
  }) => {
    const lineWidth = WIDTH_VALUE[width] ?? "100%"
    const style: CSSProperties = {
      width: lineWidth,
      border: "none",
      borderTop: `${thickness} solid ${color || "color-mix(in srgb, currentColor 16%, transparent)"}`,
      marginLeft: align === "left" ? 0 : "auto",
      marginRight: align === "right" ? 0 : "auto",
      marginTop: 0,
      marginBottom: 0,
    }

    return (
      <Section>
        <hr style={style} />
      </Section>
    )
  },
}

export const Divider = withLayout(DividerInternal)
