import { useSuspenseQuery } from "@tanstack/react-query"

import { PageRenderer } from "@/components/shared/page-editor/components/page-renderer"
import { pageTemplateQueryOptions } from "@/lib/pages"

export function TemplatePreviewScreen({ slug }: { slug: string }) {
  const { data: template } = useSuspenseQuery(pageTemplateQueryOptions(slug))

  return (
    <article className="min-h-svh bg-background">
      <PageRenderer data={template.page_content ?? {}} />
    </article>
  )
}
