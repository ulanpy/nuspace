import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { cn } from "./cn"

describe("cn", () => {
  it("keeps foreground colour when overriding font size with named type scale", () => {
    // Vendor shadcn primitives ship with Tailwind's `text-sm` alongside semantic
    // colour tokens; this tests that our named type scale replaces only the size.
    // oxlint-disable-next-line better-tailwindcss/no-restricted-classes
    const vendorBase =
      "rounded-lg bg-primary text-sm text-primary-foreground shadow-xs"
    const merged = cn(vendorBase, "rounded-control text-body shadow-raised")
    assert.ok(
      merged.includes("text-primary-foreground"),
      `expected text-primary-foreground in "${merged}"`
    )
    assert.ok(merged.includes("text-body"), `expected text-body in "${merged}"`)
    assert.ok(
      !merged.includes("text-sm"),
      `expected text-sm to be dropped from "${merged}"`
    )
    assert.ok(
      merged.includes("rounded-control") && !merged.includes("rounded-lg"),
      `expected rounded-control to replace rounded-lg in "${merged}"`
    )
    assert.ok(
      merged.includes("shadow-raised") && !merged.includes("shadow-xs"),
      `expected shadow-raised to replace shadow-xs in "${merged}"`
    )
  })

  it("still overrides text colour without dropping named font size", () => {
    const merged = cn(
      "text-meta text-primary-foreground",
      "text-muted-foreground"
    )
    assert.ok(
      merged.includes("text-muted-foreground"),
      `expected text-muted-foreground in "${merged}"`
    )
    assert.ok(
      !merged.includes("text-primary-foreground"),
      `expected text-primary-foreground to be replaced in "${merged}"`
    )
    assert.ok(
      merged.includes("text-meta"),
      `expected text-meta to stay in "${merged}"`
    )
  })
})
