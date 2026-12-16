import { useQuery } from "@tanstack/react-query"

import { api, ApiError, unwrap } from "@/api/client"
import { qk } from "@/api/query-keys"
import { CourseOverview } from "@/components/routes/courses/stats/course-overview"
import { ExternalLink } from "@/components/shared/external-link"
import {
  EmptyState,
  QueryError,
  SkeletonLines,
} from "@/components/shared/query/boundary"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"

export function SyllabusDialog({
  code,
  onClose,
}: {
  code: string
  onClose: () => void
}) {
  const query = useQuery({
    queryKey: qk.courses.info(code),
    queryFn: () =>
      unwrap(api.GET("/course-info", { params: { query: { code } } })),
  })

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader className="pr-8">
          <DialogTitle>Syllabus · {code}</DialogTitle>
          <DialogDescription>
            {query.data?.title ?? "Course syllabus"}
          </DialogDescription>
        </DialogHeader>
        {query.data?.source_url && (
          <ExternalLink
            href={query.data.source_url}
            className="w-fit text-meta font-medium text-primary hover:underline"
          >
            Original syllabus
          </ExternalLink>
        )}
        {query.isPending ? (
          <SkeletonLines />
        ) : query.isError &&
          query.error instanceof ApiError &&
          query.error.status === 404 ? (
          <EmptyState
            title="Syllabus not available"
            description={`No course information was found for ${code}.`}
          />
        ) : query.isError ? (
          <QueryError
            title="Couldn't load the syllabus"
            error={query.error}
            onRetry={() => void query.refetch()}
          />
        ) : !query.data.syllabus ? (
          <EmptyState
            title="Syllabus not available"
            description="This course does not have a syllabus in the catalog yet."
          />
        ) : (
          <CourseOverview syllabus={query.data.syllabus} />
        )}
      </DialogContent>
    </Dialog>
  )
}
