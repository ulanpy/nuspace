import { LifeBuoyIcon } from "lucide-react"

import { TEAM, type TeamMember } from "./data"
import { ExternalLink } from "@/components/shared/external-link"
import { ResilientImage } from "@/components/shared/media/resilient-image"
import { Page as PageLayout } from "@/components/shared/page"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"

function MemberCard({ member }: { member: TeamMember }) {
  return (
    <Card className="flex flex-col items-center gap-3 p-6 text-center">
      <ResilientImage
        src={member.photo}
        alt=""
        aria-hidden
        containerClassName="size-20 rounded-full"
        fallback={
          <span
            aria-hidden
            className="grid size-full place-items-center bg-muted text-headline text-muted-foreground"
          >
            {member.name.charAt(0)}
          </span>
        }
      />

      <div className="space-y-0.5">
        <h3 className="text-title">{member.name}</h3>
        <p className="text-meta text-muted-foreground">{member.role}</p>
      </div>

      {member.links.length > 0 && (
        <ul className="flex flex-wrap justify-center gap-x-3 gap-y-1">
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
    </Card>
  )
}

export function AboutScreen() {
  return (
    <PageLayout
      title="About Nuspace"
      description="Built for NU: your campus platform for Nazarbayev University."
    >
      <section className="space-y-4 rounded-panel border border-border bg-card p-6">
        <h2 className="text-headline">Mission</h2>
        <p className="text-body text-muted-foreground">
          Nuspace brings together everything a Nazarbayev University student
          needs: courses, events, contacts, and campus services in one place.
        </p>
        <p className="text-body text-muted-foreground">
          We build tools that help students make the most of their time at NU —
          track academics, find events worth attending, and reach the right
          office without guessing who to contact.
        </p>
      </section>

      <section className="space-y-6">
        <div className="space-y-1">
          <h2 className="text-headline">The team</h2>
          <p className="text-body text-muted-foreground">
            Nuspace is built and run by students.
          </p>
        </div>
        {/* The old page hid the team behind a modal; there is no reason for a
				    static list of names to need a click to read. */}
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {TEAM.map((member) => (
            <li key={member.name}>
              <MemberCard member={member} />
            </li>
          ))}
        </ul>
      </section>

      <section className="space-y-4 rounded-panel border border-border bg-card p-6">
        <div className="flex items-center gap-3">
          <LifeBuoyIcon className="size-5 shrink-0 text-primary" aria-hidden />
          <h2 className="text-headline">Need help?</h2>
        </div>
        <p className="text-body text-muted-foreground">
          Found a bug or having issues? Reach out directly for quick assistance.
        </p>
        <Button
          nativeButton={false}
          render={
            <ExternalLink href="https://t.me/kamikadze24">
              Contact on Telegram
            </ExternalLink>
          }
        />
      </section>
    </PageLayout>
  )
}
