import { type CSSProperties } from "react"
import type { ComponentConfig } from "@puckeditor/core"

import { InlineFormattedText } from "@/components/shared/page-editor/blocks/_shared/inline-formatted-text"
import { Section } from "@/components/shared/page-editor/blocks/_shared/section"
import {
  getComponentStyle,
  resolveRadius,
  styleFields,
  withLayout,
  type ComponentStyleProps,
  type WithLayout,
} from "@/components/shared/page-editor/blocks/_lib"
import { TableEditorField } from "./table-editor-field"
import { DEFAULT_TABLE_DATA, type TableData } from "./types"

export type { TableAlign, TableData } from "./types"

export type TableProps = WithLayout<
  ComponentStyleProps & {
    caption?: string
    tableData?: TableData
    showHeader?: boolean
    striped?: boolean
    bordered?: boolean
    compact?: boolean
  }
>

const TableInner: ComponentConfig<TableProps> = {
  label: "Table",
  fields: {
    tableData: {
      type: "custom",
      label: "Table data",
      render: TableEditorField,
    },
    caption: {
      type: "text",
      label: "Caption",
      placeholder: "Optional table caption",
    },
    showHeader: {
      type: "radio",
      label: "Header row",
      options: [
        { label: "Show", value: true },
        { label: "Hide", value: false },
      ],
    },
    striped: {
      type: "radio",
      label: "Striped rows",
      options: [
        { label: "On", value: true },
        { label: "Off", value: false },
      ],
    },
    bordered: {
      type: "radio",
      label: "Column borders",
      options: [
        { label: "On", value: true },
        { label: "Off", value: false },
      ],
    },
    compact: {
      type: "radio",
      label: "Density",
      options: [
        { label: "Comfortable", value: false },
        { label: "Compact", value: true },
      ],
    },
    ...styleFields({ backgroundDefault: "transparent" }),
  },
  defaultProps: {
    caption: "",
    tableData: DEFAULT_TABLE_DATA,
    showHeader: true,
    striped: true,
    bordered: true,
    compact: false,
    layout: {
      padding: "8px",
    },
  },
  render: ({
    caption,
    tableData,
    showHeader = true,
    striped = true,
    bordered = true,
    compact = false,
    ...style
  }) => {
    const data = tableData ?? DEFAULT_TABLE_DATA
    const headers = Array.isArray(data.headers) ? data.headers : []
    const rows = Array.isArray(data.rows) ? data.rows : []
    const alignments = Array.isArray(data.alignments) ? data.alignments : []

    const colCount = Math.max(
      1,
      headers.length,
      ...rows.map((row) => (Array.isArray(row) ? row.length : 0))
    )

    const wrapStyle: CSSProperties = {
      ...getComponentStyle(style),
      borderRadius: resolveRadius(
        style.radius,
        "var(--nuspace-radius, 12px)"
      ),
    }

    const tableClasses = [
      "nuspace-table",
      striped ? "nuspace-table--striped" : "",
      bordered ? "nuspace-table--bordered" : "",
      compact ? "nuspace-table--compact" : "",
    ]
      .filter(Boolean)
      .join(" ")

    return (
      <Section>
        <div className="nuspace-table-wrap" style={wrapStyle}>
          <table className={tableClasses}>
            {caption ? <caption>{caption}</caption> : null}
            {showHeader ? (
              <thead>
                <tr>
                  {Array.from({ length: colCount }, (_, colIndex) => (
                    <th
                      key={colIndex}
                      scope="col"
                      style={{ textAlign: alignments[colIndex] ?? "left" }}
                    >
                      <InlineFormattedText text={headers[colIndex] ?? ""} />
                    </th>
                  ))}
                </tr>
              </thead>
            ) : null}
            <tbody>
              {rows.map((row, rowIndex) => (
                <tr key={rowIndex}>
                  {Array.from({ length: colCount }, (_, colIndex) => (
                    <td
                      key={colIndex}
                      style={{ textAlign: alignments[colIndex] ?? "left" }}
                    >
                      <InlineFormattedText text={row[colIndex] ?? ""} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>
    )
  },
}

export const Table = withLayout(TableInner)
