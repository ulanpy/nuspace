import { useRef, useState } from "react"
import { Controller, useForm, useWatch } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { Loader2Icon } from "lucide-react"
import { z } from "zod"

import { toCampusInputValue, toCampusNaiveDateTime } from "@/lib/utils"
import { MarkdownToolbar } from "@/components/shared/markdown/toolbar"
import { FormActions } from "@/components/shared/form/form-actions"
import { FormField } from "@/components/shared/form/form-field"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { MediaPicker } from "@/components/shared/media/picker"
import {
  EventDatePicker,
  EventTimePicker,
} from "@/components/routes/events/components/date-time-picker"
import {
  EVENT_TAGS,
  EVENT_TYPES,
  REGISTRATION_POLICIES,
  canEditField,
  type Event,
  type EventCreate,
  type EventUpdate,
} from "@/lib/events"

const MAX_NAME = 75
const MAX_PLACE = 100

const eventSchema = z
  .object({
    name: z.string().trim().min(1, "Name is required").max(MAX_NAME),
    place: z.string().trim().min(1, "Place is required").max(MAX_PLACE),
    description: z.string().trim().min(1, "Description is required"),
    startDate: z.string().min(1, "Start date is required"),
    startTime: z.string().min(1, "Start time is required"),
    endDate: z.string().min(1, "End date is required"),
    endTime: z.string().min(1, "End time is required"),
    type: z.enum(EVENT_TYPES),
    policy: z.enum(REGISTRATION_POLICIES),
    registrationLink: z.string().trim(),
    /** Edit mode only, and only for an admin — see EVENT_TAGS and the policy. */
    tag: z.enum(EVENT_TAGS),
  })
  .refine(
    (values) =>
      values.policy !== "registration" || values.registrationLink !== "",
    {
      // An event that says "registration" with nowhere to register is the one
      // failure students actually hit — the page renders no button at all.
      message: "Add a registration link.",
      path: ["registrationLink"],
    }
  )
  .refine(
    (values) =>
      new Date(`${values.endDate}T${values.endTime}`).getTime() >
      new Date(`${values.startDate}T${values.startTime}`).getTime(),
    {
      // The backend refuses this too, with a 422 whose message names
      // `end_datetime` rather than a field on screen.
      message: "End must be after the start.",
      path: ["endTime"],
    }
  )

type EventFormValues = z.infer<typeof eventSchema>

function toValues(event?: Event): EventFormValues {
  const start = event
    ? toCampusInputValue(event.start_datetime)
    : { date: "", time: "" }
  const end = event
    ? toCampusInputValue(event.end_datetime)
    : { date: "", time: "" }

  return {
    name: event?.name ?? "",
    place: event?.place ?? "",
    description: event?.description ?? "",
    startDate: start.date,
    startTime: start.time,
    endDate: end.date,
    endTime: end.time,
    type: event?.type ?? EVENT_TYPES[0],
    policy: event?.policy ?? "open",
    registrationLink: event?.registration_link ?? "",
    tag: event?.tag ?? "regular",
  }
}

export interface EventSubmitPayload {
  create: EventCreate
  update: EventUpdate
  files: File[]
}

interface EventFormProps {
  /** Omitted when creating. */
  event?: Event
  onSubmit: (payload: EventSubmitPayload) => void
  onCancel: () => void
  isPending: boolean
  submitError?: string | null
}

/**
 * Create and edit an event.
 *
 * In edit mode the server decides which fields are editable, per user and per
 * event, and sends the list on the event itself. A disabled field here is one
 * the PATCH would refuse with a 403 naming the field — the old app instead let
 * anyone type into `tag` and surfaced the refusal only on save.
 */
export function EventForm({
  event,
  onSubmit,
  onCancel,
  isPending,
  submitError,
}: EventFormProps) {
  const form = useForm<EventFormValues>({
    resolver: zodResolver(eventSchema),
    defaultValues: toValues(event),
  })

  const { errors } = form.formState
  const descriptionRef = useRef<HTMLTextAreaElement | null>(null)
  const name = useWatch({ control: form.control, name: "name" })
  const place = useWatch({ control: form.control, name: "place" })
  const description = useWatch({ control: form.control, name: "description" })
  const policy = useWatch({ control: form.control, name: "policy" })
  const type = useWatch({ control: form.control, name: "type" })
  const startDate = useWatch({ control: form.control, name: "startDate" })
  const startTime = useWatch({ control: form.control, name: "startTime" })
  const endDate = useWatch({ control: form.control, name: "endDate" })
  const endTime = useWatch({ control: form.control, name: "endTime" })
  const isRecruitment = type === "recruitment"

  const [files, setFiles] = useState<File[]>([])
  const [removedMedia, setRemovedMedia] = useState<number[]>([])

  const existingMedia = (event?.media ?? []).filter(
    (media) => media.media_format === "carousel"
  )

  // Everything is editable while creating; afterwards the server's list rules.
  const editable = (field: string) => !event || canEditField(event, field)

  /** `{field: value}` when the server allows it, `{}` when it does not. */
  const ifEditable = <K extends keyof EventUpdate>(
    field: K,
    value: EventUpdate[K]
  ): Partial<EventUpdate> => (editable(field) ? { [field]: value } : {})

  const descriptionField = form.register("description")

  return (
    <form
      onSubmit={(event_) => {
        void form.handleSubmit((values) => {
          const start = toCampusNaiveDateTime(
            values.startDate,
            values.startTime
          )
          const end = toCampusNaiveDateTime(values.endDate, values.endTime)
          const registrationLink =
            values.registrationLink === "" ? null : values.registrationLink

          onSubmit({
            create: {
              // The backend resolves "me" to the caller; sending a sub here
              // would be a request to create an event for someone else, which
              // the policy refuses for non-admins.
              creator_sub: "me",
              name: values.name,
              place: values.place,
              description: values.description,
              start_datetime: start,
              end_datetime: end,
              type: values.type,
              policy: values.policy,
              registration_link: registrationLink,
            },
            // Only the fields this user may change are sent at all. Undefined
            // properties are dropped from the JSON body, so a field the server
            // would refuse never reaches it — a non-null `tag` from a
            // non-admin is a 403 on the whole update, not just on that field.
            update: {
              ...ifEditable("name", values.name),
              ...ifEditable("place", values.place),
              ...ifEditable("description", values.description),
              ...ifEditable("start_datetime", start),
              ...ifEditable("end_datetime", end),
              ...ifEditable("type", values.type),
              ...ifEditable("policy", values.policy),
              ...ifEditable("registration_link", registrationLink),
              ...ifEditable("tag", values.tag),
              media_ids_to_delete:
                removedMedia.length > 0 ? removedMedia : null,
            },
            files,
          })
        })(event_)
      }}
      className="space-y-5"
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField
          label="Name"
          htmlFor="event-name"
          aside={count(name, MAX_NAME)}
          error={errors.name?.message}
        >
          <Input
            id="event-name"
            maxLength={MAX_NAME}
            aria-invalid={Boolean(errors.name)}
            disabled={isPending || !editable("name")}
            {...form.register("name")}
          />
        </FormField>

        <FormField
          label="Place"
          htmlFor="event-place"
          aside={count(place, MAX_PLACE)}
          error={errors.place?.message}
        >
          <Input
            id="event-place"
            placeholder="Block 7, room 7.202"
            maxLength={MAX_PLACE}
            aria-invalid={Boolean(errors.place)}
            disabled={isPending || !editable("place")}
            {...form.register("place")}
          />
        </FormField>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <fieldset
          className="space-y-2"
          disabled={isPending || !editable("start_datetime")}
        >
          <legend className="text-body font-medium">
            {isRecruitment ? "Opens" : "Starts"}
          </legend>
          <div className="grid gap-2 sm:grid-cols-2">
            <EventDatePicker
              value={startDate}
              onChange={(value) =>
                form.setValue("startDate", value, { shouldValidate: true })
              }
              disabled={isPending || !editable("start_datetime")}
              label={isRecruitment ? "Opening date" : "Start date"}
            />
            <EventTimePicker
              value={startTime}
              onChange={(value) =>
                form.setValue("startTime", value, { shouldValidate: true })
              }
              disabled={isPending || !editable("start_datetime")}
              label={isRecruitment ? "Opening time" : "Start time"}
            />
          </div>
          <FieldError
            message={errors.startDate?.message ?? errors.startTime?.message}
          />
        </fieldset>

        <fieldset
          className="space-y-2"
          disabled={isPending || !editable("end_datetime")}
        >
          <legend className="text-body font-medium">
            {isRecruitment ? "Deadline" : "Ends"}
          </legend>
          <div className="grid gap-2 sm:grid-cols-2">
            <EventDatePicker
              value={endDate}
              onChange={(value) =>
                form.setValue("endDate", value, { shouldValidate: true })
              }
              disabled={isPending || !editable("end_datetime")}
              label={isRecruitment ? "Deadline date" : "End date"}
            />
            <EventTimePicker
              value={endTime}
              onChange={(value) =>
                form.setValue("endTime", value, { shouldValidate: true })
              }
              disabled={isPending || !editable("end_datetime")}
              label={isRecruitment ? "Deadline time" : "End time"}
            />
          </div>
          <FieldError
            message={errors.endDate?.message ?? errors.endTime?.message}
          />
        </fieldset>
      </div>

      <p className="text-meta text-muted-foreground">
        Times are in Almaty time, whatever your device’s time zone.
      </p>

      <FormField
        label="Description"
        htmlFor="event-description"
        error={errors.description?.message}
      >
        <MarkdownToolbar
          textareaRef={descriptionRef}
          value={description}
          disabled={isPending || !editable("description")}
          onChange={(next) => {
            form.setValue("description", next, { shouldValidate: true })
          }}
        />

        <Textarea
          id="event-description"
          placeholder="What’s happening, who it’s for, and what to bring."
          className="min-h-30"
          aria-invalid={Boolean(errors.description)}
          disabled={isPending || !editable("description")}
          {...descriptionField}
          ref={(element) => {
            descriptionField.ref(element)
            descriptionRef.current = element
          }}
        />
      </FormField>

      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Type" htmlFor="event-type">
          <Controller
            control={form.control}
            name="type"
            render={({ field }) => (
              <Select
                value={field.value}
                onValueChange={(value) => {
                  if (value) field.onChange(value)
                }}
                disabled={isPending || !editable("type")}
              >
                <SelectTrigger id="event-type" className="w-full capitalize">
                  <SelectValue>{field.value}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {EVENT_TYPES.map((eventType) => (
                    <SelectItem
                      key={eventType}
                      value={eventType}
                      className="capitalize"
                    >
                      {eventType}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
        </FormField>

        <FormField
          label="How people join"
          htmlFor="event-policy"
          helper={
            policy === "open"
              ? "Anyone can join from the event."
              : "Students go to your registration form."
          }
        >
          <Controller
            control={form.control}
            name="policy"
            render={({ field }) => (
              <Select
                value={field.value}
                onValueChange={(value) => {
                  if (value) field.onChange(value)
                }}
                disabled={isPending || !editable("policy")}
              >
                <SelectTrigger id="event-policy" className="w-full">
                  <SelectValue>
                    {field.value === "open"
                      ? "Open entry"
                      : "Registration form"}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="open">Open entry</SelectItem>
                  <SelectItem value="registration">
                    Registration form
                  </SelectItem>
                </SelectContent>
              </Select>
            )}
          />
        </FormField>
      </div>

      {policy === "registration" && (
        <FormField
          label="Registration link"
          htmlFor="event-registration-link"
          helper="Link to the form students fill in."
          error={errors.registrationLink?.message}
        >
          <Input
            id="event-registration-link"
            inputMode="url"
            placeholder="https://forms.gle/…"
            aria-invalid={Boolean(errors.registrationLink)}
            disabled={isPending || !editable("registration_link")}
            {...form.register("registrationLink")}
          />
        </FormField>
      )}

      {/* Tag exists on every event but is admin-only, and there is nothing
          sensible for a creator to set it to at creation time. */}
      {event && canEditField(event, "tag") && (
        <FormField
          label="Tag"
          htmlFor="event-tag"
          helper="Admins only. Featured promotes the event on the landing page."
        >
          <Controller
            control={form.control}
            name="tag"
            render={({ field }) => (
              <Select
                value={field.value}
                onValueChange={(value) => {
                  if (value) field.onChange(value)
                }}
                disabled={isPending}
              >
                <SelectTrigger id="event-tag" className="w-full capitalize">
                  <SelectValue>{field.value}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {EVENT_TAGS.map((tag) => (
                    <SelectItem key={tag} value={tag} className="capitalize">
                      {tag}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
        </FormField>
      )}

      <MediaPicker
        label="Poster"
        aspectRatio="portrait"
        maxFiles={5}
        files={files}
        onFilesChange={setFiles}
        existing={existingMedia}
        markedForDeletion={removedMedia}
        onToggleDeletion={(id) => {
          setRemovedMedia((previous) =>
            previous.includes(id)
              ? previous.filter((entry) => entry !== id)
              : [...previous, id]
          )
        }}
        disabled={isPending}
        hint="Up to 5 posters."
      />

      {submitError && (
        <p className="text-body text-destructive" role="alert">
          {submitError}
        </p>
      )}

      <FormActions>
        <Button
          type="button"
          variant="ghost"
          onClick={onCancel}
          disabled={isPending}
        >
          Cancel
        </Button>
        <Button type="submit" disabled={isPending}>
          {isPending ? (
            <Loader2Icon className="animate-spin" aria-hidden />
          ) : null}
          {event ? "Save event" : "Create event"}
        </Button>
      </FormActions>
    </form>
  )
}

function count(value: string, max: number) {
  return `${String(value.length)} / ${String(max)}`
}

function FieldError({ message }: { message?: string }) {
  if (!message) return null
  return (
    <p role="alert" className="text-meta text-destructive">
      {message}
    </p>
  )
}
