import { createFileRoute, useRouter } from "@tanstack/react-router"
import type { ErrorComponentProps } from "@tanstack/react-router"

import { ApiError } from "@/api/client"
import { EventDetailScreen } from "@/components/routes/events/$eventId"
import {
  EventErrorDialog,
  EventUnavailableDialog,
} from "@/components/routes/events/components/event-dialog"
import { useCloseEventDialog } from "@/components/routes/events/components/use-close-event-dialog"
import { eventDetailQueryOptions } from "@/lib/events"

export const Route = createFileRoute("/_app/events/$eventId/")({
  // Fetched during navigation rather than after render, so the dialog does not
  // flash a skeleton on an already-cached event. A poster preloads it on hover.
  loader: ({ context, params }) =>
    context.queryClient.ensureQueryData(
      eventDetailQueryOptions(Number(params.eventId))
    ),
  component: EventDetailRoute,
  // The board stays up behind either of these.
  errorComponent: EventErrorRoute,
  notFoundComponent: EventNotFoundRoute,
})

function EventDetailRoute() {
  const eventId = Number(Route.useParams().eventId)

  return <EventDetailScreen eventId={eventId} />
}

function EventNotFoundRoute() {
  const close = useCloseEventDialog()

  return <EventUnavailableDialog onClose={close} />
}

function EventErrorRoute({ error, reset }: ErrorComponentProps) {
  const close = useCloseEventDialog()
  const router = useRouter()

  if (error instanceof ApiError && error.status === 404) {
    return <EventUnavailableDialog onClose={close} />
  }

  return (
    <EventErrorDialog
      error={error}
      onClose={close}
      onRetry={() => {
        reset()
        void router.invalidate()
      }}
    />
  )
}
