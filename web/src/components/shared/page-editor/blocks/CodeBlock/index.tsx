import { useEffect, useMemo, useState, type ReactElement } from "react"
import {
  FieldLabel,
  type ComponentConfig,
  type CustomFieldRender,
} from "@puckeditor/core"
import { Check, Copy } from "lucide-react"

import { Section } from "@/components/shared/page-editor/blocks/_shared/section"
import {
  optionsField,
  resolveRadius,
  styleFields,
  withLayout,
  type ComponentStyleProps,
  type WithLayout,
} from "@/components/shared/page-editor/blocks/_lib"
import {
  CODE_LANGUAGE_OPTIONS,
  codeLanguageLabel,
  highlightCode,
  normalizeCodeLanguage,
} from "./highlight"

export type CodeBlockProps = WithLayout<
  ComponentStyleProps & {
    code?: string
    language?: string
    filename?: string
    showLineNumbers?: boolean
    theme?: "dark" | "light"
  }
>

function CodeInputField({
  field,
  name,
  value,
  onChange,
  readOnly,
}: Parameters<CustomFieldRender<string | undefined>>[0]): ReactElement {
  return (
    <FieldLabel label={field?.label ?? name} readOnly={readOnly}>
      <textarea
        value={value ?? ""}
        readOnly={readOnly}
        rows={10}
        spellCheck={false}
        placeholder="Paste or write code..."
        onChange={(event) => onChange(event.currentTarget.value)}
        onKeyDown={(event) => {
          if (readOnly || event.key !== "Tab") return
          event.preventDefault()
          const target = event.currentTarget
          const start = target.selectionStart
          const end = target.selectionEnd
          const current = target.value
          const next = `${current.slice(0, start)}  ${current.slice(end)}`
          onChange(next)
          requestAnimationFrame(() => {
            target.selectionStart = start + 2
            target.selectionEnd = start + 2
          })
        }}
        style={{
          width: "100%",
          minHeight: 160,
          resize: "vertical",
          padding: "10px 12px",
          fontFamily: "ui-monospace, monospace",
          fontSize: 12,
          lineHeight: 1.55,
          tabSize: 2,
          whiteSpace: "pre",
          overflowX: "auto",
          color: "var(--puck-field-color-text)",
          background: "var(--puck-field-color-bg)",
          border: "1px solid var(--puck-field-color-border)",
          borderRadius: "var(--puck-field-radius)",
        }}
      />
    </FieldLabel>
  )
}

function CodeBlockView({
  code = "",
  language = "python",
  filename = "",
  showLineNumbers = true,
  theme = "dark",
  radius,
}: CodeBlockProps) {
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!copied) return undefined
    const timer = setTimeout(() => setCopied(false), 1500)
    return () => clearTimeout(timer)
  }, [copied])

  const normalizedLanguage = normalizeCodeLanguage(language)
  const languageLabel = codeLanguageLabel(normalizedLanguage)
  const highlightedHtml = useMemo(
    () => highlightCode(code, normalizedLanguage),
    [code, normalizedLanguage]
  )
  const lineCount = useMemo(() => {
    if (!code) return 1
    return code.split("\n").length
  }, [code])

  const handleCopy = async () => {
    if (typeof navigator === "undefined" || !navigator.clipboard?.writeText) {
      return
    }
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
    } catch {
      // Clipboard may be unavailable in restricted contexts.
    }
  }

  return (
    <Section>
      <div
        className={`nuspace-codeblock nuspace-codeblock--${theme === "light" ? "light" : "dark"}`}
        style={{
          borderRadius: resolveRadius(radius, "var(--nuspace-radius, 12px)"),
        }}
      >
        <div className="nuspace-codeblock-header">
          <div className="nuspace-codeblock-meta">
            {filename ? (
              <span className="nuspace-codeblock-filename">{filename}</span>
            ) : null}
            <span className="nuspace-codeblock-lang">{languageLabel}</span>
          </div>
          <button
            type="button"
            className="nuspace-codeblock-copy"
            onClick={() => void handleCopy()}
            aria-label={copied ? "Copied code" : "Copy code"}
          >
            {copied ? (
              <>
                <Check size={13} aria-hidden />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy size={13} aria-hidden />
                <span>Copy</span>
              </>
            )}
          </button>
        </div>

        <div className="nuspace-codeblock-body">
          {showLineNumbers ? (
            <div className="nuspace-codeblock-gutter" aria-hidden="true">
              {Array.from({ length: lineCount }, (_, index) => (
                <span key={index}>{index + 1}</span>
              ))}
            </div>
          ) : null}
          <pre className="nuspace-codeblock-pre">
            <code
              className={`language-${normalizedLanguage}`}
              // oxlint-disable-next-line react/no-danger -- highlight.js outputs escaped token spans
              dangerouslySetInnerHTML={{ __html: highlightedHtml }}
            />
          </pre>
        </div>
      </div>
    </Section>
  )
}

const CodeBlockInner: ComponentConfig<CodeBlockProps> = {
  label: "Code Block",
  fields: {
    code: {
      type: "custom",
      label: "Code",
      render: CodeInputField,
    },
    language: optionsField<CodeBlockProps["language"]>(
      "Language",
      CODE_LANGUAGE_OPTIONS
    ),
    filename: {
      type: "text",
      label: "Title / filename",
      placeholder: "Optional (e.g. sort.py)",
    },
    showLineNumbers: {
      type: "radio",
      label: "Line numbers",
      options: [
        { label: "Show", value: true },
        { label: "Hide", value: false },
      ],
    },
    theme: {
      type: "radio",
      label: "Theme",
      options: [
        { label: "Dark", value: "dark" },
        { label: "Light", value: "light" },
      ],
    },
    ...styleFields({
      background: false,
      text: false,
      font: false,
    }),
  },
  defaultProps: {
    code: `def greet(name):\n    print(f"Hello, {name}!")\n\ngreet("Nuspace")`,
    language: "python",
    filename: "",
    showLineNumbers: true,
    theme: "dark",
    layout: {
      padding: "8px",
    },
  },
  render: (props) => <CodeBlockView {...props} />,
}

export const CodeBlock = withLayout(CodeBlockInner)
