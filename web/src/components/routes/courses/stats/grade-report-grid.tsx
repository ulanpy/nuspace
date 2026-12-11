import { useLayoutEffect, useRef, useState, type ReactNode } from "react"
import { useWindowVirtualizer } from "@tanstack/react-virtual"

import { CardGrid } from "@/components/shared/page/card-grid"

const ROW_GAP = 16

export function GradeReportGrid({ cards }: { cards: ReactNode[] }) {
  const gridRef = useRef<HTMLDivElement>(null)
  const [columns, setColumns] = useState(1)
  const [scrollMargin, setScrollMargin] = useState(0)

  useLayoutEffect(() => {
    const grid = gridRef.current
    if (!grid) return

    const desktop = window.matchMedia("(min-width: 64rem)")
    function measure() {
      setColumns(desktop.matches ? 2 : 1)
      if (grid)
        setScrollMargin(grid.getBoundingClientRect().top + window.scrollY)
    }

    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(grid)
    if (grid.parentElement) observer.observe(grid.parentElement)
    desktop.addEventListener("change", measure)
    return () => {
      observer.disconnect()
      desktop.removeEventListener("change", measure)
    }
  }, [])

  const rows = useWindowVirtualizer({
    count: Math.ceil(cards.length / columns),
    estimateSize: () => 180,
    gap: ROW_GAP,
    overscan: 3,
    scrollMargin,
  })

  return (
    <div
      ref={gridRef}
      className="relative"
      style={{ height: rows.getTotalSize() }}
    >
      {rows.getVirtualItems().map((row) => (
        <div
          key={row.key}
          ref={rows.measureElement}
          data-index={row.index}
          className="absolute inset-x-0 top-0"
          style={{ transform: `translateY(${row.start - scrollMargin}px)` }}
        >
          <CardGrid columns={1} className="lg:grid-cols-2">
            {cards.slice(row.index * columns, (row.index + 1) * columns)}
          </CardGrid>
        </div>
      ))}
    </div>
  )
}
