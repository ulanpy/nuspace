import { renderMathToHtml } from "@/components/shared/page-editor/blocks/_lib/math"

export type MathPopoverAnchor =
  | { element: HTMLElement }
  | {
      doc: Document
      rect: { left: number; top: number; right: number; bottom: number }
    }

export type MathPopoverOptions = {
  anchor: MathPopoverAnchor
  latex: string
  displayMode: boolean
  isNew?: boolean
  onSave: (latex: string) => void
  onDelete?: () => void
}

const POPOVER_SELECTOR = ".nuspace-math-popover"

export function closeMathPopovers(doc: Document): void {
  for (const el of Array.from(doc.querySelectorAll(POPOVER_SELECTOR))) {
    el.remove()
  }
}

export function openMathPopover({
  anchor,
  latex,
  displayMode,
  isNew = false,
  onSave,
  onDelete,
}: MathPopoverOptions): void {
  const doc = "element" in anchor ? anchor.element.ownerDocument : anchor.doc
  const win = doc.defaultView ?? window
  const rect =
    "element" in anchor ? anchor.element.getBoundingClientRect() : anchor.rect

  closeMathPopovers(doc)

  const popover = doc.createElement("div")
  popover.className = "nuspace-math-popover"
  popover.setAttribute("role", "dialog")
  popover.setAttribute(
    "aria-label",
    displayMode ? "Edit block math" : "Edit inline math"
  )

  const header = doc.createElement("div")
  header.className = "nuspace-math-popover-header"
  header.textContent = displayMode ? "Block math (LaTeX)" : "Inline math (LaTeX)"
  popover.appendChild(header)

  const input: HTMLInputElement | HTMLTextAreaElement = displayMode
    ? doc.createElement("textarea")
    : doc.createElement("input")
  input.className = "nuspace-math-popover-input"
  input.value = latex
  input.placeholder = displayMode ? "O(n \\times log(n))" : "O(n^2)"
  input.spellcheck = false
  if (input instanceof HTMLTextAreaElement) {
    input.rows = 3
  } else {
    input.type = "text"
  }
  popover.appendChild(input)

  const preview = doc.createElement("div")
  preview.className = displayMode
    ? "nuspace-math-popover-preview nuspace-math-popover-preview--block"
    : "nuspace-math-popover-preview"
  popover.appendChild(preview)

  const updatePreview = (value: string) => {
    const trimmed = value.trim()
    if (!trimmed) {
      preview.textContent = "Preview appears here"
      preview.classList.add("nuspace-math-popover-preview--empty")
      return
    }
    preview.classList.remove("nuspace-math-popover-preview--empty")
    preview.innerHTML = renderMathToHtml(trimmed, displayMode)
  }
  updatePreview(latex)

  const actions = doc.createElement("div")
  actions.className = "nuspace-math-popover-actions"

  if (!isNew && onDelete) {
    const deleteBtn = doc.createElement("button")
    deleteBtn.type = "button"
    deleteBtn.className =
      "nuspace-math-popover-btn nuspace-math-popover-btn--danger"
    deleteBtn.textContent = "Delete"
    deleteBtn.addEventListener("click", () => {
      cleanup()
      onDelete()
    })
    actions.appendChild(deleteBtn)
  }

  const spacer = doc.createElement("span")
  spacer.style.flex = "1"
  actions.appendChild(spacer)

  const cancelBtn = doc.createElement("button")
  cancelBtn.type = "button"
  cancelBtn.className = "nuspace-math-popover-btn"
  cancelBtn.textContent = "Cancel"
  actions.appendChild(cancelBtn)

  const saveBtn = doc.createElement("button")
  saveBtn.type = "button"
  saveBtn.className =
    "nuspace-math-popover-btn nuspace-math-popover-btn--primary"
  saveBtn.textContent = isNew ? "Insert" : "Apply"
  actions.appendChild(saveBtn)

  popover.appendChild(actions)
  doc.body.appendChild(popover)

  // Position near anchor, clamped to viewport.
  const popRect = popover.getBoundingClientRect()
  const margin = 8
  const left = Math.max(
    margin,
    Math.min(rect.left, win.innerWidth - popRect.width - margin)
  )
  const spaceBelow = win.innerHeight - rect.bottom - margin
  const top =
    spaceBelow >= popRect.height || rect.top < popRect.height + margin
      ? Math.min(rect.bottom + 6, win.innerHeight - popRect.height - margin)
      : Math.max(margin, rect.top - popRect.height - 6)

  popover.style.left = `${left}px`
  popover.style.top = `${top}px`

  const commit = () => {
    const trimmed = input.value.trim()
    cleanup()
    if (!trimmed) {
      if (!isNew) onDelete?.()
      return
    }
    onSave(trimmed)
  }

  const handlePointerDown = (event: Event) => {
    if (event.target instanceof Node && popover.contains(event.target)) {
      return
    }
    cleanup()
  }

  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      event.preventDefault()
      event.stopPropagation()
      cleanup()
    }
  }

  function cleanup() {
    doc.removeEventListener("pointerdown", handlePointerDown, true)
    doc.removeEventListener("keydown", handleKeyDown, true)
    popover.remove()
  }

  input.addEventListener("input", () => {
    updatePreview(input.value)
  })

  input.addEventListener("keydown", (event: Event) => {
    if (!(event instanceof KeyboardEvent)) return
    if (
      event.key === "Enter" &&
      (!displayMode || event.metaKey || event.ctrlKey)
    ) {
      event.preventDefault()
      event.stopPropagation()
      commit()
    }
  })

  cancelBtn.addEventListener("click", () => {
    cleanup()
  })

  saveBtn.addEventListener("click", () => {
    commit()
  })

  // Delay outside-click registration past the opening click event.
  win.setTimeout(() => {
    if (!popover.isConnected) return
    doc.addEventListener("pointerdown", handlePointerDown, true)
    doc.addEventListener("keydown", handleKeyDown, true)
  }, 0)

  input.focus()
  input.select()
}
