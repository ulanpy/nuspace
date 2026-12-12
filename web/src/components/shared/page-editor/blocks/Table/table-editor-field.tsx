import { useState, type ReactElement } from "react"
import { FieldLabel, type CustomFieldRender } from "@puckeditor/core"
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowUp,
  Maximize2,
  Plus,
  Trash2,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  DEFAULT_TABLE_DATA,
  type TableAlign,
  type TableData,
} from "./types"

export type { TableAlign, TableData } from "./types"

function normalizeTableData(raw?: TableData): Required<TableData> {
  const source = raw ?? DEFAULT_TABLE_DATA
  const rawHeaders = Array.isArray(source.headers) ? source.headers : []
  const rawRows = Array.isArray(source.rows) ? source.rows : []
  const colCount = Math.max(
    1,
    rawHeaders.length,
    ...rawRows.map((row) => (Array.isArray(row) ? row.length : 0))
  )

  const headers = Array.from({ length: colCount }, (_, i) =>
    typeof rawHeaders[i] === "string" ? rawHeaders[i] : ""
  )
  const alignments: TableAlign[] = Array.from({ length: colCount }, (_, i) => {
    const align = source.alignments?.[i]
    return align === "center" || align === "right" ? align : "left"
  })
  const rows =
    rawRows.length > 0
      ? rawRows.map((row) =>
          Array.from({ length: colCount }, (_, i) =>
            Array.isArray(row) && typeof row[i] === "string" ? row[i] : ""
          )
        )
      : [Array.from({ length: colCount }, () => "")]

  return { headers, rows, alignments }
}

function nextAlign(current: TableAlign): TableAlign {
  if (current === "left") return "center"
  if (current === "center") return "right"
  return "left"
}

function AlignIcon({ align }: { align: TableAlign }) {
  if (align === "center") return <AlignCenter />
  if (align === "right") return <AlignRight />
  return <AlignLeft />
}

function TableGridEditor({
  data,
  onChange,
  readOnly,
  expanded = false,
}: {
  data: Required<TableData>
  onChange: (next: TableData) => void
  readOnly?: boolean
  expanded?: boolean
}) {
  const colCount = data.headers.length
  const rowCount = data.rows.length

  const updateHeader = (colIndex: number, value: string) => {
    const headers = [...data.headers]
    headers[colIndex] = value
    onChange({ ...data, headers })
  }

  const cycleAlignment = (colIndex: number) => {
    const alignments = [...data.alignments]
    alignments[colIndex] = nextAlign(alignments[colIndex] ?? "left")
    onChange({ ...data, alignments })
  }

  const updateCell = (rowIndex: number, colIndex: number, value: string) => {
    const rows = data.rows.map((row, r) =>
      r === rowIndex
        ? row.map((cell, c) => (c === colIndex ? value : cell))
        : row
    )
    onChange({ ...data, rows })
  }

  const addColumn = () => {
    onChange({
      headers: [...data.headers, `Column ${colCount + 1}`],
      alignments: [...data.alignments, "left"],
      rows: data.rows.map((row) => [...row, ""]),
    })
  }

  const removeColumn = (colIndex: number) => {
    if (colCount <= 1) return
    onChange({
      headers: data.headers.filter((_, i) => i !== colIndex),
      alignments: data.alignments.filter((_, i) => i !== colIndex),
      rows: data.rows.map((row) => row.filter((_, i) => i !== colIndex)),
    })
  }

  const addRow = () => {
    onChange({
      ...data,
      rows: [...data.rows, Array.from({ length: colCount }, () => "")],
    })
  }

  const removeRow = (rowIndex: number) => {
    if (rowCount <= 1) return
    onChange({
      ...data,
      rows: data.rows.filter((_, i) => i !== rowIndex),
    })
  }

  const moveRow = (rowIndex: number, delta: -1 | 1) => {
    const target = rowIndex + delta
    if (target < 0 || target >= rowCount) return
    const rows = [...data.rows]
    const [moved] = rows.splice(rowIndex, 1)
    rows.splice(target, 0, moved)
    onChange({ ...data, rows })
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs text-muted-foreground tabular-nums">
          {colCount} × {rowCount}
        </span>
        {!readOnly ? (
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              size="xs"
              variant="outline"
              onClick={addColumn}
            >
              <Plus />
              Col
            </Button>
            <Button type="button" size="xs" variant="outline" onClick={addRow}>
              <Plus />
              Row
            </Button>
          </div>
        ) : null}
      </div>

      <div
        className={
          expanded
            ? "max-h-[60vh] overflow-auto rounded-lg border border-border bg-card"
            : "max-h-72 overflow-auto rounded-lg border border-border bg-card"
        }
      >
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr className="border-b border-border bg-muted/60">
              {data.headers.map((header, colIndex) => (
                <th
                  key={colIndex}
                  className={
                    expanded
                      ? "min-w-44 border-r border-border/70 p-1.5 font-medium last:border-r-0"
                      : "min-w-28 border-r border-border/70 p-1 font-medium last:border-r-0"
                  }
                >
                  <div className="flex items-center gap-1">
                    <input
                      type="text"
                      value={header}
                      disabled={readOnly}
                      aria-label={`Header column ${colIndex + 1}`}
                      placeholder={`Col ${colIndex + 1}`}
                      onChange={(event) =>
                        updateHeader(colIndex, event.currentTarget.value)
                      }
                      className="min-w-0 flex-1 rounded bg-background px-1.5 py-1 text-xs font-medium text-foreground ring-1 ring-border/70 outline-none focus:ring-2 focus:ring-ring"
                    />
                    {!readOnly ? (
                      <>
                        <Button
                          type="button"
                          size="icon-xs"
                          variant="ghost"
                          title={`Column ${colIndex + 1} alignment: ${data.alignments[colIndex]}`}
                          aria-label={`Toggle alignment for column ${colIndex + 1}`}
                          onClick={() => cycleAlignment(colIndex)}
                        >
                          <AlignIcon align={data.alignments[colIndex]} />
                        </Button>
                        {colCount > 1 ? (
                          <Button
                            type="button"
                            size="icon-xs"
                            variant="ghost"
                            title={`Remove column ${colIndex + 1}`}
                            aria-label={`Remove column ${colIndex + 1}`}
                            onClick={() => removeColumn(colIndex)}
                          >
                            <Trash2 />
                          </Button>
                        ) : null}
                      </>
                    ) : null}
                  </div>
                </th>
              ))}
              {!readOnly ? (
                <th className="w-16 p-1 text-center font-normal text-muted-foreground">
                  Row
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {data.rows.map((row, rowIndex) => (
              <tr
                key={rowIndex}
                className="border-b border-border/60 last:border-b-0"
              >
                {row.map((cell, colIndex) => (
                  <td
                    key={colIndex}
                    className="border-r border-border/60 p-1 align-top last:border-r-0"
                  >
                    <textarea
                      value={cell}
                      disabled={readOnly}
                      rows={expanded ? 2 : 1}
                      aria-label={`Row ${rowIndex + 1} column ${colIndex + 1}`}
                      placeholder="Value..."
                      onChange={(event) =>
                        updateCell(
                          rowIndex,
                          colIndex,
                          event.currentTarget.value
                        )
                      }
                      className="w-full resize-y rounded bg-transparent px-1.5 py-1 text-xs/snug text-foreground outline-none focus:bg-background focus:ring-2 focus:ring-ring"
                    />
                  </td>
                ))}
                {!readOnly ? (
                  <td className="p-1 align-top">
                    <div className="flex items-center justify-center gap-0.5">
                      <Button
                        type="button"
                        size="icon-xs"
                        variant="ghost"
                        disabled={rowIndex === 0}
                        aria-label={`Move row ${rowIndex + 1} up`}
                        onClick={() => moveRow(rowIndex, -1)}
                      >
                        <ArrowUp />
                      </Button>
                      <Button
                        type="button"
                        size="icon-xs"
                        variant="ghost"
                        disabled={rowIndex === rowCount - 1}
                        aria-label={`Move row ${rowIndex + 1} down`}
                        onClick={() => moveRow(rowIndex, 1)}
                      >
                        <ArrowDown />
                      </Button>
                      {rowCount > 1 ? (
                        <Button
                          type="button"
                          size="icon-xs"
                          variant="ghost"
                          aria-label={`Remove row ${rowIndex + 1}`}
                          onClick={() => removeRow(rowIndex)}
                        >
                          <Trash2 />
                        </Button>
                      ) : null}
                    </div>
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="text-[11px] leading-snug text-muted-foreground">
        Supports <code>**bold**</code>, <code>*italic*</code>,{" "}
        <code>`code`</code>, <code>[links](url)</code>, and{" "}
        <code>$math$</code>.
      </p>
    </div>
  )
}

export function TableEditorField({
  field,
  name,
  value,
  onChange,
  readOnly,
}: Parameters<CustomFieldRender<TableData | undefined>>[0]): ReactElement {
  const [expanded, setExpanded] = useState(false)
  const normalized = normalizeTableData(value)

  return (
    <FieldLabel label={field?.label ?? name} readOnly={readOnly}>
      <div className="w-full space-y-2">
        <div className="flex justify-end">
          <Button
            type="button"
            size="xs"
            variant="ghost"
            onClick={() => setExpanded(true)}
          >
            <Maximize2 />
            Expand editor
          </Button>
        </div>

        <TableGridEditor
          data={normalized}
          onChange={onChange}
          readOnly={readOnly}
        />

        <Dialog open={expanded} onOpenChange={setExpanded}>
          <DialogContent className="sm:max-w-4xl">
            <DialogHeader>
              <DialogTitle>Edit Table</DialogTitle>
              <DialogDescription>
                Edit headers, alignments, and cells. Line breaks and Markdown
                inline syntax render on the page.
              </DialogDescription>
            </DialogHeader>
            <TableGridEditor
              data={normalized}
              onChange={onChange}
              readOnly={readOnly}
              expanded
            />
          </DialogContent>
        </Dialog>
      </div>
    </FieldLabel>
  )
}
