import type { ReactNode } from "react"

import { cn } from "@/lib/utils"
import { Field } from "@/components/ui/field"

/** Muted "(optional)" after a label. Mark the minority: use it only when most fields are required. */
export function OptionalMark() {
  return <span className="font-normal text-muted-foreground"> (optional)</span>
}

interface FormFieldProps {
  label: ReactNode
  /** Id of the control; wires the label to it. */
  htmlFor: string
  optional?: boolean
  /** Muted line under the control. Replaced by `error` while there is one. */
  helper?: ReactNode
  error?: ReactNode
  /** Small right-aligned text on the label row, e.g. a character count. */
  aside?: ReactNode
  className?: string
  children: ReactNode
}

/**
 * The one field layout: label above the control, helper text below it, and the
 * error taking the helper's place. Give the control `aria-invalid={Boolean(error)}`.
 *
 * The label is a plain element, not `FieldLabel`, because `ui/label` hard-codes
 * `text-sm` and the type scale cannot reliably override it.
 */
export function FormField({
  label,
  htmlFor,
  optional,
  helper,
  error,
  aside,
  className,
  children,
}: FormFieldProps) {
  return (
    <Field className={cn("gap-1.5", className)} data-invalid={Boolean(error)}>
      <div className="flex items-baseline justify-between gap-2">
        <label
          htmlFor={htmlFor}
          className="text-body font-medium text-foreground"
        >
          {label}
          {optional ? <OptionalMark /> : null}
        </label>
        {aside ? (
          <span className="text-meta text-muted-foreground tabular-nums">
            {aside}
          </span>
        ) : null}
      </div>
      {children}
      {error ? (
        <p role="alert" className="text-meta text-destructive">
          {error}
        </p>
      ) : helper ? (
        <p className="text-meta text-muted-foreground">{helper}</p>
      ) : null}
    </Field>
  )
}
