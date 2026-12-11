import { useState } from "react"
import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query"
import { toast } from "sonner"

import { apiErrorMessage } from "@/api/errors"
import { api, unwrap } from "@/api/client"
import { qk } from "@/api/query-keys"
import type { Event } from "@/lib/events"
import { eventDetailQueryOptions, useDeleteEvent } from "@/lib/events"
import { useMinuteNow } from "@/hooks/use-minute-now"
import { useSession } from "@/hooks/use-session"
import { beginLogin } from "@/lib/user"
import { ConfirmDialog } from "@/components/shared/confirm-dialog"
import { EventDialog } from "@/components/routes/events/components/event-dialog"
import { EventFormDialog } from "@/components/routes/events/components/event-form-dialog"
import { useCloseEventDialog } from "@/components/routes/events/components/use-close-event-dialog"

/**
 * The event's own route, shown as a dialog over the board. The board is the
 * parent route's, so this renders nothing but the dialog.
 */
export function EventDetailScreen({ eventId }: { eventId: number }) {
  const { data: event } = useSuspenseQuery(eventDetailQueryOptions(eventId))

  const close = useCloseEventDialog()
  const [isEditing, setIsEditing] = useState(false)
  const [isConfirmingDelete, setIsConfirmingDelete] = useState(false)
  const deleteEvent = useDeleteEvent()
  const queryClient = useQueryClient()
  const session = useSession()
  const now = useMinuteNow()

  const toggleGoing = useMutation({
    mutationFn: (nextGoing: boolean) =>
      nextGoing
        ? unwrap(
            api.PUT("/events/{event_id}/going", {
              params: { path: { event_id: event.id } },
            })
          )
        : unwrap(
            api.DELETE("/events/{event_id}/going", {
              params: { path: { event_id: event.id } },
            })
          ),
    onMutate: async (nextGoing) => {
      const key = qk.events.detail(event.id)
      await queryClient.cancelQueries({ queryKey: key })
      const previous = queryClient.getQueryData<Event>(key)
      if (previous) {
        queryClient.setQueryData<Event>(key, {
          ...previous,
          is_going: nextGoing,
          attendees_count: Math.max(
            0,
            previous.attendees_count + (nextGoing ? 1 : -1)
          ),
        })
      }
      return { previous }
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: qk.events.detail(event.id),
      })
      await queryClient.invalidateQueries({ queryKey: qk.events.all() })
    },
    onError: (error, _nextGoing, context) => {
      if (context?.previous) {
        queryClient.setQueryData(qk.events.detail(event.id), context.previous)
      }
      toast.error(
        apiErrorMessage(error, "Couldn’t update attendance. Try again.")
      )
    },
  })

  return (
    <EventDialog
      event={event}
      now={now}
      onClose={close}
      isTogglingGoing={toggleGoing.isPending}
      onToggleGoing={() => {
        if (!session) {
          beginLogin()
          return
        }
        toggleGoing.mutate(!event.is_going)
      }}
      onEdit={() => {
        setIsEditing(true)
      }}
      onDelete={() => {
        setIsConfirmingDelete(true)
      }}
      deleteError={
        deleteEvent.isError
          ? apiErrorMessage(
              deleteEvent.error,
              "Couldn’t delete the event. Try again."
            )
          : null
      }
    >
      <EventFormDialog
        event={event}
        open={isEditing}
        onOpenChange={setIsEditing}
      />

      <ConfirmDialog
        open={isConfirmingDelete}
        onOpenChange={setIsConfirmingDelete}
        title="Delete this event?"
        description={`“${event.name}” and its poster will be removed for everyone. This can’t be undone.`}
        confirmLabel="Delete event"
        contentClassName="board-sheet rounded-[2px] border-board-rule bg-board-paper text-board-ink shadow-[0_1px_1px_rgb(0_0_0/0.35),0_18px_28px_-10px_rgb(0_0_0/0.55)]"
        titleClassName="font-serif text-headline"
        isPending={deleteEvent.isPending}
        onConfirm={() => {
          deleteEvent.mutate(event.id, {
            onSuccess: () => {
              setIsConfirmingDelete(false)
              // The event is gone; the route would 404 on its own loader.
              close()
            },
          })
        }}
      />
    </EventDialog>
  )
}
