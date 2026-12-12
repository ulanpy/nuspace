export type TableAlign = "left" | "center" | "right"

export type TableData = {
  headers: string[]
  rows: string[][]
  alignments?: TableAlign[]
}

export const DEFAULT_TABLE_DATA: TableData = {
  headers: ["Column 1", "Column 2"],
  rows: [
    ["Cell 1", "Cell 2"],
    ["Cell 3", "Cell 4"],
  ],
  alignments: ["left", "left"],
}
