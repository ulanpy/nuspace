import { useRef, type ReactNode } from "react"
import { useNavigate } from "@tanstack/react-router"
import { SearchIcon, XIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group"
import { cn } from "@/lib/utils"

/**
 * Campus Signage search field: one crisp bordered container for both the front
 * door (`hero`) and the results header (`bar`).
 *
 * `hero` sits on a white/elevated `--card` panel with an inset primary `Search`
 * button inside the right edge. `bar` sits recessed on `--background` inside
 * the card header. Both variants clear inline when non-empty.
 *
 * Submitting goes to the root host's `/?q=`, dropping any kind: a new term
 * starts from every kind. A blank field goes nowhere.
 */
export function SearchField({
  value,
  onValueChange,
  size = "bar",
  className,
  children,
}: {
  value: string
  onValueChange: (value: string) => void
  size?: "bar" | "hero"
  className?: string
  /** Extra controls inside the form, below the field ("I'm feeling lucky"). */
  children?: ReactNode
}) {
  const navigate = useNavigate()
  const inputRef = useRef<HTMLInputElement>(null)
  const isHero = size === "hero"

  function clear() {
    onValueChange("")
    inputRef.current?.focus()
  }

  return (
    <form
      className={cn("w-full", className)}
      onSubmit={(event) => {
        event.preventDefault()
        const q = value.trim()
        if (q) void navigate({ to: "/", search: { q } })
      }}
    >
      <InputGroup
        className={cn(
          "w-full transition-[border-color,box-shadow]",
          "has-[[data-slot=input-group-control]:focus-visible]:border-primary",
          "has-[[data-slot=input-group-control]:focus-visible]:ring-2",
          "has-[[data-slot=input-group-control]:focus-visible]:ring-ring/25",
          isHero
            ? "h-12 rounded-panel border-border bg-card shadow-raised sm:h-13 dark:bg-card"
            : "h-10 rounded-control border-input bg-background shadow-none dark:bg-background"
        )}
      >
        <InputGroupAddon className={isHero ? "pl-3.5" : "pl-3"}>
          <SearchIcon
            aria-hidden
            className={cn(
              "text-muted-foreground transition-colors group-focus-within/input-group:text-foreground",
              isHero ? "size-5" : "size-4"
            )}
          />
        </InputGroupAddon>

        <InputGroupInput
          ref={inputRef}
          name="q"
          type="search"
          value={value}
          onChange={(event) => {
            onValueChange(event.target.value)
          }}
          aria-label="Search Nuspace"
          placeholder={
            isHero ? "Search courses, pages, events, people" : "Search"
          }
          autoComplete="off"
          enterKeyHint="search"
          className={cn(
            "h-full text-title font-normal sm:text-body [&::-webkit-search-cancel-button]:hidden",
            isHero ? "px-2.5" : "px-2"
          )}
        />

        {isHero || value ? (
          <InputGroupAddon
            align="inline-end"
            className={cn(
              "py-0 has-[>button]:mr-0",
              isHero ? "gap-1.5 pr-0" : "pr-1.5"
            )}
          >
            {value ? (
              <InputGroupButton
                size="icon-sm"
                aria-label="Clear search"
                className="rounded-control text-muted-foreground hover:text-foreground"
                onClick={clear}
              >
                <XIcon aria-hidden />
              </InputGroupButton>
            ) : null}

            {isHero ? (
              <Button
                type="submit"
                className="mr-1.5 h-9 shrink-0 rounded-control px-4 text-body font-medium sm:h-10"
              >
                Search
              </Button>
            ) : null}
          </InputGroupAddon>
        ) : null}
      </InputGroup>

      {children}
    </form>
  )
}
