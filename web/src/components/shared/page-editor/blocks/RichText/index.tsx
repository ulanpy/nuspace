import { type CSSProperties, type ReactNode } from "react"
import {
  RichTextMenu,
  type ComponentConfig,
  type RichtextField,
} from "@puckeditor/core"
import { Sigma, SquareSigma } from "lucide-react"

import { Section } from "@/components/shared/page-editor/blocks/_shared/section"
import {
  resolveRadius,
  styleFields,
  TEXT_SIZE_DEFAULT,
  textSizeField,
  withLayout,
  type WithLayout,
  type ComponentStyleProps,
  type TextSize,
} from "@/components/shared/page-editor/blocks/_lib"
import {
  CodeBlockFenceExit,
  MathematicsExtension,
} from "@/components/shared/page-editor/blocks/RichText/math-extension"
import { openMathPopover } from "@/components/shared/page-editor/blocks/RichText/math-popover"
import { RichTextView } from "@/components/shared/page-editor/blocks/RichText/rich-text-view"

export type RichTextProps = WithLayout<
  ComponentStyleProps & {
    richtext?: ReactNode
    size?: TextSize
  }
>

type RichTextMenuEditor = Parameters<
  NonNullable<RichtextField["renderMenu"]>
>[0]["editor"]

function insertOrPromptMath(
  editor: RichTextMenuEditor,
  displayMode: boolean
): void {
  if (!editor) return
  const { from, to } = editor.state.selection
  const selected = editor.state.doc.textBetween(from, to, " ").trim()
  if (selected) {
    if (displayMode) {
      editor
        .chain()
        .focus()
        .deleteRange({ from, to })
        .insertBlockMath({ latex: selected, pos: from })
        .run()
    } else {
      editor
        .chain()
        .focus()
        .deleteRange({ from, to })
        .insertInlineMath({ latex: selected, pos: from })
        .run()
    }
    return
  }

  const coords = editor.view.coordsAtPos(from)
  const doc = editor.view.dom.ownerDocument
  openMathPopover({
    anchor: { doc, rect: coords },
    latex: "",
    displayMode,
    isNew: true,
    onSave: (latex) => {
      if (displayMode) {
        editor.chain().focus().insertBlockMath({ latex, pos: from }).run()
      } else {
        editor.chain().focus().insertInlineMath({ latex, pos: from }).run()
      }
    },
  })
}

const RichTextInner: ComponentConfig<RichTextProps> = {
  fields: {
    richtext: {
      type: "richtext",
      label: "Content",
      options: {
        codeBlock: {
          enableTabIndentation: true,
          tabSize: 2,
        },
      },
      tiptap: {
        extensions: [MathematicsExtension, CodeBlockFenceExit],
      },
      renderMenu: ({ children, editor, readOnly }) => (
        <RichTextMenu>
          {children}
          <RichTextMenu.Group>
            <RichTextMenu.InlineCode />
            <RichTextMenu.CodeBlock />
            <RichTextMenu.Blockquote />
            <RichTextMenu.HorizontalRule />
          </RichTextMenu.Group>
          <RichTextMenu.Group>
            <RichTextMenu.Control
              icon={<Sigma />}
              title="Inline math ($...$)"
              disabled={readOnly || !editor}
              active={false}
              onClick={(event) => {
                event.stopPropagation()
                insertOrPromptMath(editor, false)
              }}
            />
            <RichTextMenu.Control
              icon={<SquareSigma />}
              title="Block math ($$...$$)"
              disabled={readOnly || !editor}
              active={false}
              onClick={(event) => {
                event.stopPropagation()
                insertOrPromptMath(editor, true)
              }}
            />
          </RichTextMenu.Group>
        </RichTextMenu>
      ),
    },
    size: textSizeField,
    ...styleFields({ backgroundDefault: "transparent" }),
  },
  defaultProps: {
    richtext: "<h2>Heading</h2><p>Body</p>",
    size: TEXT_SIZE_DEFAULT,
  },
  render: ({
    richtext,
    size,
    textColor,
    backgroundColor,
    radius,
    fontFamily,
  }) => {
    const style: CSSProperties = {
      color: textColor || undefined,
      backgroundColor: backgroundColor || undefined,
      borderRadius: resolveRadius(radius),
      fontFamily: fontFamily || undefined,
      fontSize: `${size ?? TEXT_SIZE_DEFAULT}px`,
      lineHeight: 1.625,
      fontWeight: 300,
    }
    return (
      <Section>
        <RichTextView className="nuspace-richtext" style={style}>
          {richtext}
        </RichTextView>
      </Section>
    )
  },
}

export const RichText = withLayout(RichTextInner)
