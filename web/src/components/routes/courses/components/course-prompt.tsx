import type { ReactNode } from "react"
import { CalculatorIcon, LogInIcon } from "lucide-react"

import { useSignInHref } from "@/components/layouts/site/use-sign-in-href"
import { buttonVariants } from "@/components/ui/button"
import { Card } from "@/components/ui/card"

export function CoursePrompt({
  title,
  description,
  children,
}: {
  title: string
  description: string
  children: ReactNode
}) {
  return (
    <Card className="items-center gap-3 rounded-lg border border-border p-6 text-center ring-0">
      <div className="flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary">
        <CalculatorIcon className="size-6" aria-hidden />
      </div>
      <div>
        <h2 className="text-title">{title}</h2>
        <p className="text-meta text-muted-foreground">{description}</p>
      </div>
      {children}
    </Card>
  )
}

const signInCopy = {
  courses: {
    title: "Sign in to track your courses",
    description: "Your assignments and grades are saved to your account.",
  },
  planner: {
    title: "Sign in to build a schedule",
    description: "Your plans are saved to your account.",
  },
  audit: {
    title: "Sign in to run a degree audit",
    description: "See how your transcript matches your degree requirements.",
  },
}

export function CourseSignIn({
  section,
}: {
  section: keyof typeof signInCopy
}) {
  const signInHref = useSignInHref()

  return (
    <CoursePrompt {...signInCopy[section]}>
      <a href={signInHref} className={buttonVariants()}>
        <LogInIcon aria-hidden />
        Sign in
      </a>
    </CoursePrompt>
  )
}
