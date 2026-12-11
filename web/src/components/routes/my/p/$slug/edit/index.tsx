import { useState } from "react"
import { useNavigate } from "@tanstack/react-router"
import { useSuspenseQuery } from "@tanstack/react-query"
import { toast } from "sonner"

import { apiErrorMessage } from "@/api/errors"
import { pageContentText } from "@/components/shared/page-editor/blocks/_lib"
import { Editor } from "@/components/shared/page-editor/components/editor"
import { UploadContext } from "@/components/shared/page-editor/context"
import { pageDetailQueryOptions, usePublishPage } from "@/lib/pages"

export function PageEditorScreen({ slug }: { slug: string }) {
  const { data: page } = useSuspenseQuery(pageDetailQueryOptions(slug))
  const navigate = useNavigate()
  const publishPage = usePublishPage()
  const [pageContent] = useState(page.page_content ?? {})

  const handlePublish = (data: Record<string, unknown>) => {
    const loading = toast.loading("Publishing page\u2026")
    publishPage.mutate(
      {
        slug,
        pageContent: data,
        contentText: pageContentText(data),
      },
      {
        onSuccess: () => {
          toast.success("Page published.", { id: loading })
          void navigate({ to: "/my/p/$slug", params: { slug } })
        },
        onError: (error) => {
          toast.error(apiErrorMessage(error, "Could not publish. Try again."), {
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
