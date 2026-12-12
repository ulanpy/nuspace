import { SendIcon } from "lucide-react"

import { TEAM, type TeamMember } from "./data"
import { ExternalLink } from "@/components/shared/external-link"
import { ResilientImage } from "@/components/shared/media/resilient-image"
import { Page as PageLayout } from "@/components/shared/page"
import { SUPPORT_TELEGRAM } from "@/components/shared/support"

function MemberRow({ member }: { member: TeamMember }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
      <div className="flex min-w-0 items-center gap-3">
        <ResilientImage
          src={member.photo}
          alt=""
          aria-hidden
          containerClassName="size-10 shrink-0 rounded-full"
          fallback={
            <span
              aria-hidden
              className="grid size-full place-items-center bg-muted text-meta font-medium text-muted-foreground"
            >
              {member.name.charAt(0)}
            </span>
          }
        />
        <div className="min-w-0">
          <p className="truncate text-body font-medium text-foreground">
            {member.name}
          </p>
          <p className="truncate text-meta text-muted-foreground">
            {member.role}
          </p>
        </div>
      </div>

      {member.links.length > 0 && (
        <ul className="flex flex-wrap items-center gap-x-3 gap-y-1 pl-13 sm:pl-0">
          {member.links.map((link) => (
            <li key={link.kind}>
              <ExternalLink
                href={link.href}
                className="rounded-control text-meta text-muted-foreground hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                {/* Named rather than iconified: lucide carries no brand marks,
                    and a name reads correctly to a screen reader anyway. */}
                {link.kind}
                <span className="sr-only"> — {member.name}</span>
              </ExternalLink>
            </li>
          ))}
        </ul>
      )}
    </li>
  )
}

export function AboutScreen() {
  return (
    <PageLayout
      title="About Nuspace"
      description="Built for NU: your campus platform for Nazarbayev University."
      width="prose"
    >
      <p className="text-body">
        Nuspace brings together everything a Nazarbayev University student
        needs: courses, events, contacts, and campus services in one place.
      </p>

      <div className="space-y-8">
        <section className="space-y-3">
          <h2 className="text-headline">Mission</h2>
          <p className="text-body text-muted-foreground">
            We build tools that help students make the most of their time at NU
            — track academics, find events worth attending, and reach the right
            office without guessing who to contact.
          </p>
        </section>

        <section className="space-y-4">
          <div className="space-y-2">
            <h2 className="text-headline">The team</h2>
            <p className="text-body text-muted-foreground">
              Nuspace is built and run by students.
            </p>
          </div>

          <ul className="divide-y divide-border border-y border-border">
            {TEAM.map((member) => (
              <MemberRow key={member.name} member={member} />
            ))}
          </ul>
        </section>

        <section className="space-y-4">
          <h2 className="text-headline">Contact</h2>
          <p className="text-body text-muted-foreground">
            Found a bug or need a hand? Message us on Telegram.
          </p>
          <div className="grid gap-4 sm:grid-cols-3">
            <ExternalLink
              href={SUPPORT_TELEGRAM.href}
              hideIcon
              className="flex flex-col items-start gap-2 rounded-panel border border-border bg-card p-4 text-body transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <SendIcon className="size-5" aria-hidden />
              <span className="font-medium">Telegram</span>
              <span className="text-caption break-all text-muted-foreground">
                {SUPPORT_TELEGRAM.handle}
              </span>
            </ExternalLink>
          </div>
        </section>
      </div>
    </PageLayout>
  )
}
