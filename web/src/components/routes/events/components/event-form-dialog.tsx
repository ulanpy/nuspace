import { apiErrorMessage } from "@/api/errors"
import { toast } from "sonner"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { useCreateEvent, useUpdateEvent } from "@/lib/events"
import { EventForm } from "@/components/routes/events/components/event-form"
import type { Event } from "@/lib/events"
import { PAPER_GRAIN } from "./board-style"

interface EventFormDialogProps {
  /** Omitted when creating. */
  event?: Event
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Called with the saved event once the request succeeds. */
  onSaved?: (event: Event) => void
}

const POSTER_FAILED =
  "Event saved, but the poster didn’t upload. Edit the event to add it."

/**
 * The create/edit dialog, with its mutations.
 *
 * Lives here rather than in each route because both the events list and the
 * event detail page open the same form, and the media sequencing behind it —
 * create, then upload, then poll — is not something a route should be repeating.
 */
export function EventFormDialog({
  event,
  open,
  onOpenChange,
  onSaved,
}: EventFormDialogProps) {
  const createEvent = useCreateEvent()
  const updateEvent = useUpdateEvent()

  const isPending = createEvent.isPending || updateEvent.isPending
  const error = createEvent.error ?? updateEvent.error

  const close = () => {
    createEvent.reset()
    updateEvent.reset()
    onOpenChange(false)
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        // Closing mid-upload would orphan the poster: the event exists, the
        // PUT is still in flight, and nothing is left to report the outcome.
        if (!next && !isPending) close()
      }}
    >
      <DialogContent className="board-sheet max-h-[90vh] overflow-y-auto rounded-[2px] border-board-rule bg-board-paper text-board-ink shadow-[0_1px_1px_rgb(0_0_0/0.35),0_18px_28px_-10px_rgb(0_0_0/0.55)] sm:max-w-2xl">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-[0.12] mix-blend-multiply"
          style={{ backgroundImage: PAPER_GRAIN }}
        />
        <DialogHeader className="relative border-b border-dashed border-board-rule pb-3">
          <DialogTitle className="font-serif text-headline">
            {event ? "Edit event" : "Create event"}
          </DialogTitle>
        </DialogHeader>

        {open && (
          <div className="relative">
            <EventForm
              key={event?.id ?? "new"}
              event={event}
              isPending={isPending}
              submitError={
                error
                  ? apiErrorMessage(
                      error,
                      "Couldn’t save the event. Try again."
                    )
                  : null
              }
              onCancel={close}
              onSubmit={({ create, update, files }) => {
                if (event) {
                  updateEvent.mutate(
                    { id: event.id, body: update, files },
                    {
                      onSuccess: (result) => {
                        onSaved?.(result.entity)
                        close()
                        if (result.mediaStatus === "failed") {
                          toast.warning(POSTER_FAILED)
                        }
                      },
                    }
                  )
                } else {
                  createEvent.mutate(
                    { body: create, files },
                    {
                      onSuccess: (result) => {
                        onSaved?.(result.entity)
                        close()
                        if (result.mediaStatus === "failed") {
                          toast.warning(POSTER_FAILED)
                        }
                      },
                    }
                  )
                }
              }}
            />
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
