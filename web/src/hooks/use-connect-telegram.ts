import { useMutation } from "@tanstack/react-query"
import { z } from "zod"

import { api, unwrap } from "@/api/client"
import type { TelegramBindChallenge } from "@/lib/user"

/**
 * `/connect-tg` returns a bare dict with no response_model, so OpenAPI types it
 * as `unknown`. Like `/me`, it is parsed rather than asserted — see
 * src/lib/user/constants.ts for why those two endpoints are the exceptions.
 */
const bindResponseSchema = z.object({
  link: z.url(),
})

/**
 * Starts Telegram linking with a one-time deeplink and bot confirmation.
 *
 * The sub travels in the body for the endpoint's sake, but the backend takes
 * the caller's from the session and refuses anyone else's.
 */
export function useConnectTelegram() {
  return useMutation({
    mutationFn: async (sub: string): Promise<TelegramBindChallenge> => {
      const raw = await unwrap(api.POST("/connect-tg", { body: { sub } }))
      return bindResponseSchema.parse(raw)
    },
  })
}
