import { MailIcon, PhoneIcon, SendIcon } from "lucide-react"

import type { LegalDocument } from "./data"
import { ExternalLink } from "@/components/shared/external-link"
import { Page } from "@/components/shared/page"

function ContactLink({
  href,
  icon: Icon,
  label,
  value,
  external,
}: {
  href: string
  icon: typeof MailIcon
  label: string
  value: string
  external?: boolean
}) {
  const className =
    "flex flex-col items-center gap-2 rounded-panel border border-border bg-card p-4 text-body transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
  const body = (
    <>
      <Icon className="size-5" aria-hidden />
      <span className="font-medium">{label}</span>
      <span className="text-caption break-all text-muted-foreground">
        {value}
      </span>
    </>
  )
  return external ? (
    <ExternalLink href={href} hideIcon className={className}>
      {body}
    </ExternalLink>
  ) : (
    <a href={href} className={className}>
      {body}
    </a>
  )
}

/**
 * Both legal documents render identically, so they share a renderer rather than
 * two near-copies of the same 130-line page. Section numbers come from position
 * — the old data carried a hand-written `id` that had to stay in sync with the
 * order.
 */
export function LegalPage({ document }: { document: LegalDocument }) {
  return (
    <Page
      title={document.title}
      description={`Last updated: ${document.lastUpdated}`}
      width="prose"
    >
      <p className="rounded-panel border border-border bg-card p-4 text-body">
        {document.introduction}
      </p>

      <div className="space-y-8">
        {document.sections.map((section, index) => (
          <section key={section.title} className="space-y-3">
            <h2 className="text-headline">
              {index + 1}. {section.title}
            </h2>

            {section.description && (
              <p className="text-body text-muted-foreground">
                {section.description}
              </p>
            )}

            {section.points && (
              <ul className="list-disc space-y-2 pl-6 text-body text-muted-foreground">
                {section.points.map((point) => (
                  <li key={point}>{point}</li>
                ))}
              </ul>
            )}
          </section>
        ))}
      </div>

      <section className="space-y-6 border-t border-border pt-8">
        <h2 className="text-headline">Contact</h2>
        <p className="text-body text-muted-foreground">
          {document.contact.message}
        </p>
        <div className="grid gap-4 text-center sm:grid-cols-3">
          <ContactLink
            href={`mailto:${document.contact.email}`}
            icon={MailIcon}
            label="Email"
            value={document.contact.email}
          />
          <ContactLink
            href={`tel:${document.contact.phone.replace(/\s+/g, "")}`}
            icon={PhoneIcon}
            label="Phone"
            value={document.contact.phone}
          />
          <ContactLink
            href={document.contact.telegram}
            icon={SendIcon}
            label="Telegram"
            value={document.contact.telegramHandle}
            external
          />
        </div>
      </section>
    </Page>
  )
}
