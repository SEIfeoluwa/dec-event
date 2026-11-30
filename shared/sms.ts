// Text-message rules shared by the admin "Send Text" pop-up (src/) and the
// API (server/), so both agree on what a valid text blast is.
import { z } from 'zod'

import { MESSAGES, normalizePhone } from './rsvp.js'

export const SMS_LIMITS = {
  // Twilio's maximum message length
  messageMax: 1600,
} as const

export const SMS_AUDIENCES = ['all', 'yes', 'no'] as const
export type SmsAudience = (typeof SMS_AUDIENCES)[number]

export const SMS_AUDIENCE_LABELS: Record<SmsAudience, string> = {
  all: 'Everyone who RSVPed',
  yes: 'Attending guests only',
  no: 'Guests who can’t attend',
}

export const smsBlastSchema = z.object({
  message: z
    .string()
    .trim()
    .min(1, 'Write a message first.')
    .max(SMS_LIMITS.messageMax, `Messages cannot exceed ${SMS_LIMITS.messageMax} characters.`),
  audience: z.enum(SMS_AUDIENCES).default('all'),
  // When set, the message goes only to this number (a test), not to guests
  testPhone: z
    .string()
    .nullish()
    .transform((value, ctx) => {
      if (!value?.trim()) return null
      const phone = normalizePhone(value)
      if (!phone) {
        ctx.addIssue({ code: 'custom', message: MESSAGES.phone })
        return z.NEVER
      }
      return phone
    }),
})

export type SmsBlastInput = z.input<typeof smsBlastSchema>

export interface SmsBlastResult {
  sent: number
  failed: number
  failures: Array<{ name: string; phone: string; error: string }>
}

// Plain-ASCII texts use the GSM-7 alphabet (160 characters per text, 153 when
// split); anything else, like emoji or curly quotes, drops it to 70/67.
const isGsm = (text: string) => /^[\n\r\x20-\x7E]*$/.test(text)

/** About how many texts each recipient's message is billed as. */
export function smsSegments(text: string): number {
  if (!text) return 0
  const [single, multi] = isGsm(text) ? [160, 153] : [70, 67]
  const length = [...text].length
  return length <= single ? 1 : Math.ceil(length / multi)
}
