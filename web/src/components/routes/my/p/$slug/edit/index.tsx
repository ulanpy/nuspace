import { useRef, useState } from "react"
import { useNavigate } from "@tanstack/react-router"
import { useSuspenseQuery } from "@tanstack/react-query"
import { toast } from "sonner"

import { apiErrorMessage } from "@/api/errors"
import { pageContentText } from "@/components/shared/page-editor/blocks/_lib"
import { Editor } from "@/components/shared/page-editor/components/editor"
import { UploadContext } from "@/components/shared/page-editor/context"
import {
  isPageRevisionConflict,
  pageDetailQueryOptions,
  usePublishPage,
} from "@/lib/pages"

export function PageEditorScreen({ slug }: { slug: string }) {
  const { data: page } = useSuspenseQuery(pageDetailQueryOptions(slug))
  const navigate = useNavigate()
  const publishPage = usePublishPage()
  const [pageContent] = useState(page.page_content ?? {})
  // The revision the editor's content was loaded at. Read once, like the
  // content: the detail query may refetch in the background, and a newer
  // revision paired with older content would defeat the check. It only moves
  // when our own save succeeds.
  const baseRevision = useRef(page.revision)

  const handlePublish = (data: Record<string, unknown>) => {
    const loading = toast.loading("Publishing Page\u2026")
    publishPage.mutate(
      {
        slug,
        pageContent: data,
        contentText: pageContentText(data),
        baseRevision: baseRevision.current,
      },
      {
        onSuccess: (saved) => {
          baseRevision.current = saved.revision
          toast.success("Page published.", { id: loading })
          void navigate({ to: "/my/p/$slug", params: { slug } })
        },
        onError: (error) => {
          // No navigation and no reset: the editor keeps the user's unsaved work.
          if (isPageRevisionConflict(error)) {
            toast.error(
              apiErrorMessage(
                error,
                "This Page was changed elsewhere. Reload to see the latest version."
              ),
              { id: loading, duration: 10_000 }
            )
            return
          }
          toast.error(apiErrorMessage(error, "Couldn't publish. Try again."), {
            id: loading,
          })
        },
      }
    )
  }

  return (
    <UploadContext.Provider value={{ entityType: "pages", entityId: page.id }}>
      <div className="h-dvh">
        <Editor
          data={pageContent}
          onPublish={handlePublish}
          onCancel={() => navigate({ to: "/my/p/$slug", params: { slug } })}
        />
      </div>
    </UploadContext.Provider>
  )
}
