import { createCn } from "cn/config"

/**
 * Design-system-aware `cn`.
 *
 * The stock `cn` package treats unknown `text-*` tokens as text colours, which
 * causes `text-body` / `text-meta` / `text-caption` to strip colour utilities
 * like `text-primary-foreground` when passed to `<Button>`. Registering our
 * `@theme` scales here keeps font sizes, radii, and shadows in their own
 * merge groups.
 */
export const cn = createCn({
  extend: {
    theme: {
      text: ["hero", "display", "headline", "title", "body", "meta", "caption"],
      radius: ["tile", "control", "panel"],
      shadow: ["flat", "raised", "overlay"],
    },
  },
})
