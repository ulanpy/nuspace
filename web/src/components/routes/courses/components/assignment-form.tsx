import { useEffect, useRef } from "react"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { Loader2Icon } from "lucide-react"
import { z } from "zod"

import { FormActions } from "@/components/shared/form/form-actions"
import { FormField } from "@/components/shared/form/form-field"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"

import type { CourseItemDraft } from "@/lib/courses"

/**
 * A number field that is allowed to be blank.
 *
 * Inputs hand back strings, and an untaken exam is a real, expected state — so
 * "" has to mean "not graded yet" rather than 0. Scoring 0 on a midterm and not
 * having sat it are very different numbers to a GPA, and conflating them is the
 * mistake this exists to prevent.
 */
function numericField(label: string, max: number) {
  return z
    .string()
    .trim()
    .refine((value) => value === "" || Number.isFinite(Number(value)), {
      message: `${label} must be a number`,
    })
    .transform((value) => (value === "" ? null : Number(value)))
    .refine((value) => value === null || value >= 0, {
      message: `${label} cannot be negative`,
    })
    .refine((value) => value === null || value <= max, {
      message: `${label} cannot exceed ${String(max)}`,
    })
}

// The API caps scores at 99999.99; weights are a percentage of the course.
const assignmentSchema = z
  .object({
    item_name: z.string().trim().min(1, "Name is required"),
    total_weight_pct: numericField("Weight", 100),
    obtained_score: numericField("Score", 99999.99),
    max_score: numericField("Max score", 99999.99),
  })
  .refine(
    (values) =>
      values.obtained_score === null ||
      (values.max_score !== null && values.max_score > 0),
    {
      // Without this the item looks entered but is skipped by every GPA
      // reading, because a score with nothing to divide by can't be graded.
      message: "Enter what the score is out of",
      path: ["max_score"],
    }
  )

type AssignmentInput = z.input<typeof assignmentSchema>
type AssignmentOutput = z.output<typeof assignmentSchema>

function toInput(item: CourseItemDraft | undefined): AssignmentInput {
  return {
    item_name: item?.item_name ?? "",
    total_weight_pct: item?.total_weight_pct?.toString() ?? "",
    obtained_score: item?.obtained_score?.toString() ?? "",
    max_score: item?.max_score?.toString() ?? "",
  }
}

interface AssignmentFormProps {
  /** Omitted when adding. */
  item?: CourseItemDraft
  onSubmit: (values: AssignmentOutput) => void
  onCancel: () => void
  isPending: boolean
  /** A destructive action, kept apart from Save — the delete action, when editing. */
  children?: React.ReactNode
}

export function AssignmentForm({
  item,
  onSubmit,
  onCancel,
  isPending,
  children,
}: AssignmentFormProps) {
  const form = useForm<AssignmentInput, unknown, AssignmentOutput>({
    resolver: zodResolver(assignmentSchema),
    defaultValues: toInput(item),
  })

  const { errors } = form.formState

  /**
   * This form replaces the control that opened it — the row being edited, or
   * the "Add assignment" button. Without moving focus here, that control is
   * unmounted from under the keyboard and focus falls back to the document, so
   * a keyboard user lands at the top of the page instead of in the field they
   * just asked for.
   */
  const nameRef = useRef<HTMLInputElement | null>(null)
  useEffect(() => {
    nameRef.current?.focus()
  }, [])

  const nameField = form.register("item_name")

  return (
    <form
      onSubmit={(event) => {
        // Course cards nest these; without stopping propagation an inner
        // submit would bubble to any outer form.
        event.stopPropagation()
        void form.handleSubmit(onSubmit)(event)
      }}
      className="space-y-4"
    >
      <FormField
        label="Name"
        htmlFor="item_name"
        error={errors.item_name?.message}
      >
        <Input
          id="item_name"
          placeholder="Midterm"
          aria-invalid={Boolean(errors.item_name)}
          {...nameField}
          ref={(element) => {
            nameField.ref(element)
            nameRef.current = element
          }}
        />
      </FormField>

      <div className="grid gap-3 sm:grid-cols-3">
        <FormField
          label="Weight %"
          htmlFor="total_weight_pct"
          error={errors.total_weight_pct?.message}
        >
          <Input
            id="total_weight_pct"
            inputMode="decimal"
            placeholder="25"
            aria-invalid={Boolean(errors.total_weight_pct)}
            {...form.register("total_weight_pct")}
          />
        </FormField>
        <FormField
          label="Score"
          htmlFor="obtained_score"
          error={errors.obtained_score?.message}
        >
          <Input
            id="obtained_score"
            inputMode="decimal"
            placeholder="—"
            aria-invalid={Boolean(errors.obtained_score)}
            {...form.register("obtained_score")}
          />
        </FormField>
        <FormField
          label="Out of"
          htmlFor="max_score"
          error={errors.max_score?.message}
        >
          <Input
            id="max_score"
            inputMode="decimal"
            placeholder="100"
            aria-invalid={Boolean(errors.max_score)}
            {...form.register("max_score")}
          />
        </FormField>
      </div>

      <FormActions start={children}>
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={isPending}>
          {isPending ? (
            <Loader2Icon className="animate-spin" aria-hidden />
          ) : null}
          {item ? "Save assignment" : "Add assignment"}
        </Button>
      </FormActions>
    </form>
  )
}
