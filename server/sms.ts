// Text messages through Twilio's REST API. Plain fetch, no SDK, so it runs the
// same locally and in Vercel Functions.
import type { SmsBlastResult } from '../shared/sms.js'

const TWILIO_API = 'https://api.twilio.com/2010-04-01'

export type TwilioConfig = {
  accountSid: string
  authToken: string
  // A Messaging Service (where an A2P 10DLC campaign is attached) is preferred;
  // a plain Twilio number works too.
  sender: { MessagingServiceSid: string } | { From: string }
}

/** Twilio settings from the environment, or null if texting isn't set up. */
export function twilioConfig(env: NodeJS.ProcessEnv = process.env): TwilioConfig | null {
  const accountSid = env.TWILIO_ACCOUNT_SID?.trim()
  const authToken = env.TWILIO_AUTH_TOKEN?.trim()
  const serviceSid = env.TWILIO_MESSAGING_SERVICE_SID?.trim()
  const from = env.TWILIO_FROM_NUMBER?.trim()

  if (!accountSid || !authToken || !(serviceSid || from)) return null

  return {
    accountSid,
    authToken,
    sender: serviceSid ? { MessagingServiceSid: serviceSid } : { From: from! },
  }
}

/** Stored phones are 10 US digits (see normalizePhone); Twilio wants +1XXXXXXXXXX. */
export const toE164 = (phone: string) => `+1${phone}`

// Twilio error codes guests or admins are likely to hit, in plain words
const TWILIO_ERRORS: Record<number, string> = {
  20003: 'Twilio rejected the login. Check TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN.',
  21211: 'Not a valid phone number.',
  21408: 'Texting to this region isn’t enabled in Twilio.',
  21606: 'The sending number can’t send texts. Check TWILIO_FROM_NUMBER.',
  21610: 'This guest has opted out (replied STOP).',
  21614: 'Not a mobile number.',
}

export type SmsResult = { ok: true } | { ok: false; error: string }

/** Sends one text. Never throws: failures come back as { ok: false }. */
export async function sendSms(config: TwilioConfig, to: string, body: string): Promise<SmsResult> {
  try {
    const res = await fetch(`${TWILIO_API}/Accounts/${config.accountSid}/Messages.json`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(`${config.accountSid}:${config.authToken}`).toString('base64')}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({ To: to, Body: body, ...config.sender }),
      signal: AbortSignal.timeout(10_000),
    })

    if (res.ok) return { ok: true }

    const error = (await res.json().catch(() => ({}))) as { code?: number; message?: string }
    return {
      ok: false,
      error:
        (error.code ? TWILIO_ERRORS[error.code] : undefined) ??
        `Twilio error ${error.code ?? res.status}: ${error.message ?? res.statusText}`,
    }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Could not reach Twilio.' }
  }
}

/** Sends the same text to each recipient, a few at a time. */
export async function sendToMany(
  config: TwilioConfig,
  recipients: Array<{ name: string; phone: string }>,
  body: string,
  concurrency = 5,
): Promise<SmsBlastResult> {
  const result: SmsBlastResult = { sent: 0, failed: 0, failures: [] }
  const queue = [...recipients]

  const worker = async () => {
    for (let recipient = queue.shift(); recipient; recipient = queue.shift()) {
      const sent = await sendSms(config, toE164(recipient.phone), body)
      if (sent.ok) {
        result.sent++
      } else {
        result.failed++
        result.failures.push({ ...recipient, error: sent.error })
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, recipients.length) }, worker))
  return result
}

// Keep in sync with the event details on the site (src/components/home/)
const EVENT = {
  name: "Pastor Oluwakemi Adebisi's 60th Birthday Celebration",
  when: 'Tue, Dec 8 at 6:00 PM',
  where: '1625 Olive St NE, Washington, DC 20019',
}

const firstName = (fullName: string) => {
  const first = fullName.trim().split(/\s+/)[0]?.toLowerCase() ?? ''
  return first.charAt(0).toUpperCase() + first.slice(1)
}

/** The text a guest gets right after they RSVP. Plain ASCII keeps it cheap (see smsSegments). */
export function confirmationText(rsvp: { full_name: string; attendance: 'yes' | 'no'; guest_count: number }) {
  const name = firstName(rsvp.full_name)

  if (rsvp.attendance === 'no') {
    return `Hi ${name}, thank you for letting us know you can't make it to ${EVENT.name}. You will be missed! Reply STOP to opt out.`
  }

  const guests = `${rsvp.guest_count} guest${rsvp.guest_count === 1 ? '' : 's'}`
  return `Hi ${name}! Your RSVP for ${EVENT.name} is confirmed for ${guests}. See you ${EVENT.when} at ${EVENT.where}. Reply STOP to opt out.`
}
