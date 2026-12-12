import { Extension, InputRule, type Editor } from "@tiptap/core"
import {
  BlockMath,
  InlineMath,
  migrateMathStrings,
} from "@tiptap/extension-mathematics"
import type { Node as PmNode } from "@tiptap/pm/model"
import { TextSelection } from "@tiptap/pm/state"

import { openMathPopover } from "./math-popover"

function openNodePopover(
  editor: Editor,
  node: PmNode,
  pos: number,
  displayMode: boolean,
  dom: HTMLElement
): void {
  const initialLatex =
    typeof node.attrs.latex === "string" ? node.attrs.latex : ""
  openMathPopover({
    anchor: { element: dom },
    latex: initialLatex,
    displayMode,
    onSave: (nextLatex) => {
      if (displayMode) {
        editor
          .chain()
          .setNodeSelection(pos)
          .updateBlockMath({ latex: nextLatex, pos })
          .focus()
          .run()
      } else {
        editor
          .chain()
          .setNodeSelection(pos)
          .updateInlineMath({ latex: nextLatex, pos })
          .focus()
          .run()
      }
    },
    onDelete: () => {
      if (displayMode) {
        editor.chain().deleteBlockMath({ pos }).focus().run()
      } else {
        editor.chain().deleteInlineMath({ pos }).focus().run()
      }
    },
  })
}

const NuspaceInlineMath = InlineMath.extend({
  addInputRules() {
    const parentRules = this.parent?.() ?? []
    return [
      ...parentRules,
      new InputRule({
        find: /(?<!\$)(?<!\\)\$([^$\s]|[^$\s][^$\n]*?[^$\s])\$(?!\$)/,
        handler: ({ state, range, match }) => {
          const $from = state.doc.resolve(range.from)
          if ($from.parent.type.name === "codeBlock") return
          const after = state.doc.textBetween(
            range.to,
            Math.min(range.to + 1, state.doc.content.size),
            "",
            ""
          )
          if (/^\d/.test(after)) return
          const latex = match[1]
          state.tr.replaceWith(range.from, range.to, this.type.create({ latex }))
        },
      }),
    ]
  },

  addNodeView() {
    const parentFactory = this.parent?.()
    const editor = this.editor
    return (props) => {
      const view = parentFactory?.(props)
      if (!view) {
        return { dom: document.createElement("span") }
      }
      const onDomClick = (event: MouseEvent) => {
        if (!editor.isEditable) return
        event.preventDefault()
        event.stopPropagation()
        const pos = props.getPos()
        if (typeof pos === "number" && view.dom instanceof HTMLElement) {
          openNodePopover(editor, props.node, pos, false, view.dom)
        }
      }
      view.dom.addEventListener("click", onDomClick)
      const prevDestroy = view.destroy
      return {
        ...view,
        destroy: () => {
          view.dom.removeEventListener("click", onDomClick)
          prevDestroy?.()
        },
      }
    }
  },
}).configure({
  katexOptions: {
    displayMode: false,
    throwOnError: false,
    strict: false,
    trust: false,
  },
})

const NuspaceBlockMath = BlockMath.extend({
  addInputRules() {
    const parentRules = this.parent?.() ?? []
    return [
      ...parentRules,
      new InputRule({
        find: /^\$\$([^$\n]+?)\$\$$/,
        handler: ({ state, range, match }) => {
          const { tr } = state
          const $from = state.doc.resolve(range.from)
          if ($from.parent.type.name === "codeBlock") return
          const latex = match[1].trim()
          if (!latex) return
          const node = this.type.create({ latex })
          const replacementRange =
            $from.depth > 0 &&
            $from.parent.isTextblock &&
            range.from === $from.start() &&
            range.to === $from.end() &&
            $from
              .node(-1)
              .canReplaceWith($from.index(-1), $from.indexAfter(-1), this.type)
              ? { from: $from.before(), to: $from.after() }
              : range
          tr.replaceWith(replacementRange.from, replacementRange.to, node)
        },
      }),
    ]
  },

  addNodeView() {
    const parentFactory = this.parent?.()
    const editor = this.editor
    return (props) => {
      const view = parentFactory?.(props)
      if (!view) {
        return { dom: document.createElement("div") }
      }
      const onDomClick = (event: MouseEvent) => {
        if (!editor.isEditable) return
        event.preventDefault()
        event.stopPropagation()
        const pos = props.getPos()
        if (typeof pos === "number" && view.dom instanceof HTMLElement) {
          openNodePopover(editor, props.node, pos, true, view.dom)
        }
      }
      view.dom.addEventListener("click", onDomClick)
      const prevDestroy = view.destroy
      return {
        ...view,
        destroy: () => {
          view.dom.removeEventListener("click", onDomClick)
          prevDestroy?.()
        },
      }
    }
  },
}).configure({
  katexOptions: {
    displayMode: true,
    throwOnError: false,
    strict: false,
    trust: false,
  },
})

/**
 * Official `@tiptap/extension-mathematics` bundle (`InlineMath` + `BlockMath`)
 * with interactive click-to-edit popovers, `$...$` / `$$...$$` input rules,
 * and one-time migration of legacy raw `$...$` strings on editor mount.
 */
export const MathematicsExtension = Extension.create({
  name: "nuspaceMathematics",

  addExtensions() {
    return [NuspaceBlockMath, NuspaceInlineMath]
  },

  onCreate() {
    if (
      this.editor.isEditable &&
      this.editor.state.doc.textContent.includes("$")
    ) {
      migrateMathStrings(this.editor)
    }
  },
})

/**
 * Lets authors exit a RichText `codeBlock` by typing a closing ```` ``` ````
 * line and pressing Enter, matching standard Markdown fence behavior.
 */
export const CodeBlockFenceExit = Extension.create({
  name: "codeBlockFenceExit",

  addKeyboardShortcuts() {
    return {
      Enter: () => {
        const { state, dispatch } = this.editor.view
        const { $from, empty } = state.selection
        if (!empty || $from.parent.type.name !== "codeBlock") {
          return false
        }

        const textBefore = $from.parent.textBetween(
          0,
          $from.parentOffset,
          "\n",
          "\n"
        )
        const lastNewline = textBefore.lastIndexOf("\n")
        const currentLine =
          lastNewline === -1 ? textBefore : textBefore.slice(lastNewline + 1)

        if (currentLine.trim() !== "```") {
          return false
        }

        const paragraphType = state.schema.nodes.paragraph
        if (!paragraphType) {
          return false
        }

        const lineStartInParent = lastNewline === -1 ? 0 : lastNewline
        const deleteFrom = $from.start() + lineStartInParent
        const deleteTo = $from.pos
        const afterCodeBlock = $from.after()

        const tr = state.tr.delete(deleteFrom, deleteTo)
        const mappedAfter = tr.mapping.map(afterCodeBlock)
        tr.insert(mappedAfter, paragraphType.create())
        tr.setSelection(TextSelection.create(tr.doc, mappedAfter + 1))
        dispatch(tr)
        return true
      },
    }
  },
})
