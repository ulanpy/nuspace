// Stands in for /my/p/$slug (my.nuspace.kz/p/$slug), with $slug substituted
// as "icpc-2026".
//
// Prototype question:
// Does removing the sticky Page header in favor of pure chromeless Puck output
// (with only a subtle corner Edit / Settings pill when can_edit is true) let
// authored Pages read as clean standalone microsites?

import { useState } from "react"

import { PencilIcon, SettingsIcon } from "lucide-react"

import { PageRenderer } from "@/components/shared/page-editor/components/page-renderer"
import { Button } from "@/components/ui/button"

const DESIGN = {
  content: [
    {
      type: "Hero",
      props: {
        id: "hero",
        title: "ICPC 2026",
        description:
          "<p>The NU regional contest. Three hours, one problem set, and a team of three.</p>",
        fontSize: 16,
        align: "left",
        verticalAlign: "center",
        buttons: [
          {
            label: "Register team",
            href: "#",
            variant: "primary",
            size: "large",
            icon: "none",
            iconPosition: "left",
            iconOnly: false,
          },
          {
            label: "Contest rules",
            href: "#",
            variant: "secondary",
            size: "large",
            icon: "none",
            iconPosition: "left",
            iconOnly: false,
          },
        ],
        image: {
          mode: "inline",
          placement: "right",
          url: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='800' height='600'%3E%3Cdefs%3E%3ClinearGradient id='g' x1='0' y1='0' x2='1' y2='1'%3E%3Cstop offset='0' stop-color='%231d4ed8'/%3E%3Cstop offset='1' stop-color='%230e7490'/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width='800' height='600' fill='url(%23g)'/%3E%3C/svg%3E",
          alt: "",
          aspectRatio: "original",
        },
        verticalGap: "24px",
        horizontalGap: "24px",
        layout: { paddingX: "16px", padding: "64px" },
      },
    },
    {
      type: "Heading",
      props: { id: "schedule", text: "Schedule", level: "2", size: 14 },
    },
    {
      type: "RichText",
      props: {
        id: "schedule-body",
        richtext:
          "<p>Registration opens at 09:00. The practice round runs from 10:00 to 12:00, and the main contest starts at 13:00 sharp.</p>",
        size: 14,
      },
    },
    {
      type: "Heading",
      props: { id: "where", text: "Venue", level: "2", size: 14 },
    },
    {
      type: "Text",
      props: {
        id: "where-body",
        text: "Assembly Hall, Block 1. Doors open an hour before the first round.",
        size: 14,
      },
    },
  ],
  root: {
    props: {
      backgroundColor: "#ffffff",
      textColor: "",
      accentColor: "#1d4ed8",
      fontFamily: "Inter",
      borderRadius: "12px",
    },
  },
}

export default function MyChromelessPageScreen() {
  const [canEdit, setCanEdit] = useState(true)

  return (
    <article className="relative min-h-full bg-background">
      {canEdit ? (
        <div
          aria-label="Page author controls"
          className="fixed top-18 right-4 z-40 flex items-center gap-1 rounded-full border bg-card/95 p-1 shadow-sm backdrop-blur-sm"
        >
          <Button
            size="sm"
            variant="ghost"
            className="rounded-full"
            nativeButton={false}
            render={<a href="?c=p-icpc-2026-editor" />}
          >
            <PencilIcon aria-hidden />
            Edit
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="rounded-full"
            nativeButton={false}
            render={<a href="?c=p-icpc-2026-settings" />}
          >
            <SettingsIcon aria-hidden />
            Settings
          </Button>
        </div>
      ) : null}

      <PageRenderer data={DESIGN} />

      <div className="fixed right-4 bottom-4 z-50 flex items-center gap-2 rounded-full border bg-background/95 px-2 py-1 shadow-lg backdrop-blur">
        <Button
          size="sm"
          variant={canEdit ? "secondary" : "default"}
          className="h-7 rounded-full px-3 text-xs"
          onClick={() => setCanEdit((prev) => !prev)}
        >
          {canEdit ? "can_edit: true" : "Visitor (chromeless)"}
        </Button>
        <span className="pr-2 text-xs text-muted-foreground">viewer</span>
      </div>
    </article>
  )
}
