import { afterEach, describe, expect, it, vi } from 'vitest'

import { confirmationText, sendSms, sendToMany, toE164, twilioConfig } from './sms.js'
import type { TwilioConfig } from './sms.js'

const config: TwilioConfig = {
  accountSid: 'AC123',
  authToken: 'secret',
  sender: { MessagingServiceSid: 'MG456' },
}

const twilioReply = (status: number, body: object = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('twilioConfig', () => {
  it('is null until the account and a sender are set', () => {
    expect(twilioConfig({})).toBeNull()
    expect(twilioConfig({ TWILIO_ACCOUNT_SID: 'AC1', TWILIO_AUTH_TOKEN: 't' })).toBeNull()
  })

  it('prefers a Messaging Service over a plain number', () => {
    expect(
      twilioConfig({
        TWILIO_ACCOUNT_SID: 'AC1',
        TWILIO_AUTH_TOKEN: 't',
        TWILIO_MESSAGING_SERVICE_SID: 'MG1',
        TWILIO_FROM_NUMBER: '+13015550000',
      })?.sender,
    ).toEqual({ MessagingServiceSid: 'MG1' })
  })

  it('falls back to the from number', () => {
    expect(
      twilioConfig({ TWILIO_ACCOUNT_SID: 'AC1', TWILIO_AUTH_TOKEN: 't', TWILIO_FROM_NUMBER: '+13015550000' })?.sender,
    ).toEqual({ From: '+13015550000' })
  })
})

describe('sendSms', () => {
  it('posts the text to Twilio with basic auth', async () => {
    const fetchMock = vi.fn().mockResolvedValue(twilioReply(201, { sid: 'SM1' }))
    vi.stubGlobal('fetch', fetchMock)

    expect(await sendSms(config, '+13015551234', 'Hello')).toEqual({ ok: true })

    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://api.twilio.com/2010-04-01/Accounts/AC123/Messages.json')
    expect(init.method).toBe('POST')
    expect(init.headers.Authorization).toBe(`Basic ${Buffer.from('AC123:secret').toString('base64')}`)
    expect(Object.fromEntries(init.body)).toEqual({
      To: '+13015551234',
      Body: 'Hello',
      MessagingServiceSid: 'MG456',
    })
  })

  it('explains well-known Twilio errors in plain words', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(twilioReply(400, { code: 21610, message: 'unsubscribed' })))

    expect(await sendSms(config, '+13015551234', 'Hello')).toEqual({
      ok: false,
      error: 'This guest has opted out (replied STOP).',
    })
  })

  it('passes other Twilio errors through', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(twilioReply(400, { code: 99999, message: 'Something odd' })))

    expect(await sendSms(config, '+13015551234', 'Hello')).toEqual({
      ok: false,
      error: 'Twilio error 99999: Something odd',
    })
  })

  it('never throws when Twilio is unreachable', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network down')))

    expect(await sendSms(config, '+13015551234', 'Hello')).toEqual({ ok: false, error: 'network down' })
  })
})

describe('sendToMany', () => {
  it('texts every recipient once and reports the failures', async () => {
    const fetchMock = vi.fn(async (_url: string, init: { body: URLSearchParams }) =>
      init.body.get('To') === '+13015550002'
        ? twilioReply(400, { code: 21614, message: 'not mobile' })
        : twilioReply(201),
    )
    vi.stubGlobal('fetch', fetchMock)

    const recipients = Array.from({ length: 12 }, (_, i) => ({
      name: `Guest ${i}`,
      phone: `30155500${String(i).padStart(2, '0')}`,
    }))

    const result = await sendToMany(config, recipients, 'Hi all', 5)

    expect(fetchMock).toHaveBeenCalledTimes(12)
    expect(new Set(fetchMock.mock.calls.map(([, init]) => init.body.get('To'))).size).toBe(12)
    expect(result).toEqual({
      sent: 11,
      failed: 1,
      failures: [{ name: 'Guest 2', phone: '3015550002', error: 'Not a mobile number.' }],
    })
  })

  it('handles an empty list', async () => {
    expect(await sendToMany(config, [], 'Hi')).toEqual({ sent: 0, failed: 0, failures: [] })
  })
})

describe('confirmationText', () => {
  it('confirms attending guests with the party size and event details', () => {
    const text = confirmationText({ full_name: 'ada  LOVELACE', attendance: 'yes', guest_count: 3 })

    expect(text).toBe(
      "Hi Ada! Your RSVP for Pastor Oluwakemi Adebisi's 60th Birthday Celebration is confirmed for 3 guests. " +
        'See you Tue, Dec 8 at 6:00 PM at 1625 Olive St NE, Washington, DC 20019. Reply STOP to opt out.',
    )
  })

  it('uses the singular for one guest', () => {
    expect(confirmationText({ full_name: 'Ada', attendance: 'yes', guest_count: 1 })).toContain('for 1 guest.')
  })

  it('thanks guests who can’t attend', () => {
    expect(confirmationText({ full_name: 'Ada Lovelace', attendance: 'no', guest_count: 0 })).toMatch(
      /^Hi Ada, thank you for letting us know you can't make it/,
    )
  })

  it('stays plain ASCII so each text is billed at the cheaper rate', () => {
    for (const attendance of ['yes', 'no'] as const) {
      expect(confirmationText({ full_name: 'Ada', attendance, guest_count: 2 })).toMatch(/^[\x20-\x7E]*$/)
    }
  })
})

describe('toE164', () => {
  it('adds the US country code', () => {
    expect(toE164('3015551234')).toBe('+13015551234')
  })
})
