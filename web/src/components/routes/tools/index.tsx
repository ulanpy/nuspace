import { useState } from "react"
import { PlusIcon } from "lucide-react"

import { ExternalLink } from "@/components/shared/external-link"
import { Page } from "@/components/shared/page"
import { Button, buttonVariants } from "@/components/ui/button"
import {
  STUDENT_TOOLS,
  TOOL_CATEGORIES,
  type StudentTool,
} from "@/lib/student-tools"

function ToolCard({ tool }: { tool: StudentTool }) {
  return (
    <li className="flex flex-col overflow-hidden rounded-xl border bg-card">
      <div className="grid aspect-8/5 place-items-center overflow-hidden border-b bg-muted">
        <img
          loading="lazy"
          src={tool.screenshot ?? tool.logo}
          alt=""
          className={
            tool.screenshot ? "size-full object-cover" : "size-20 rounded-xl"
          }
        />
      </div>
      <div className="flex flex-1 flex-col gap-3 p-5">
        <div className="flex items-center gap-3">
          {tool.screenshot && (
            <img src={tool.logo} alt="" className="size-9 rounded-tile" />
          )}
          <div>
            <p className="text-meta text-muted-foreground">{tool.category}</p>
            <h2 className="text-title font-semibold">
              <ExternalLink href={tool.href} className="hover:underline">
                {tool.name}
              </ExternalLink>
            </h2>
          </div>
        </div>
        <p className="text-body text-muted-foreground">{tool.description}</p>
        {tool.creators.length > 0 && (
          <div className="mt-auto border-t pt-3 text-meta text-muted-foreground">
            {tool.creators.map((creator) => (
              <p key={creator.name}>
                By{" "}
                {creator.href ? (
                  <ExternalLink href={creator.href} className="hover:underline">
                    {creator.name}
                  </ExternalLink>
                ) : (
                  creator.name
                )}
                {creator.contact && (
                  <ExternalLink
                    className="ml-2 hover:underline"
                    href={creator.contact}
                  >
                    Contact
                  </ExternalLink>
                )}
              </p>
            ))}
          </div>
        )}
      </div>
    </li>
  )
}

export function ToolsScreen() {
  const [category, setCategory] = useState<"All" | StudentTool["category"]>(
    "All"
  )
  return (
    <Page
      title="Student tools"
      description="Discover tools built by the NU community."
      actions={
        <ExternalLink
          className={buttonVariants()}
          href="https://github.com/ulanpy/nuspace/issues/new?template=student-tool.yml"
        >
          <PlusIcon aria-hidden />
          Submit a tool
        </ExternalLink>
      }
    >
      <fieldset
        aria-label="Filter by category"
        className="mb-5 flex flex-wrap gap-2"
      >
        {(["All", ...TOOL_CATEGORIES] as const).map((item) => (
          <Button
            key={item}
            variant={category === item ? "default" : "outline"}
            aria-pressed={category === item}
            onClick={() => setCategory(item)}
          >
            {item}
          </Button>
        ))}
      </fieldset>
      <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {STUDENT_TOOLS.filter(
          (tool) => category === "All" || tool.category === category
        ).map((tool) => (
          <ToolCard key={tool.href} tool={tool} />
        ))}
      </ul>
    </Page>
  )
}
