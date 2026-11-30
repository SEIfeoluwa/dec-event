import { describe, expect, it } from 'vitest'

import { MESSAGES } from './rsvp.js'
import { SMS_LIMITS, smsBlastSchema, smsSegments } from './sms.js'

describe('smsBlastSchema', () => {
  it('trims the message and defaults to everyone, with no test number', () => {
    expect(smsBlastSchema.parse({ message: '  Parking is free.  ' })).toEqual({
      message: 'Parking is free.',
      audience: 'all',
      testPhone: null,
    })
  })

  it.each(['', '   '])('rejects an empty message (%j)', (message) => {
    expect(smsBlastSchema.safeParse({ message }).success).toBe(false)
  })

  it('rejects a message over the limit', () => {
    expect(smsBlastSchema.safeParse({ message: 'a'.repeat(SMS_LIMITS.messageMax + 1) }).success).toBe(false)
  })

  it('rejects an unknown audience', () => {
    expect(smsBlastSchema.safeParse({ message: 'Hi', audience: 'maybe' }).success).toBe(false)
  })

  it('normalizes a test number to digits', () => {
    expect(smsBlastSchema.parse({ message: 'Hi', testPhone: '+1 (301) 555-1234' }).testPhone).toBe('3015551234')
  })

  it.each([undefined, null, '', '  '])('treats %j as no test number', (testPhone) => {
    expect(smsBlastSchema.parse({ message: 'Hi', testPhone }).testPhone).toBeNull()
  })

  it('rejects an invalid test number', () => {
    const result = smsBlastSchema.safeParse({ message: 'Hi', testPhone: '555-1234' })
    expect(result.error?.issues[0]?.message).toBe(MESSAGES.phone)
  })
})

describe('smsSegments', () => {
  it.each([
    ['', 0],
    ['a'.repeat(160), 1],
    ['a'.repeat(161), 2],
    ['a'.repeat(306), 2],
    ['a'.repeat(307), 3],
    // A curly apostrophe or emoji switches to the 70-character encoding
    ['’'.repeat(70), 1],
    ['’'.repeat(71), 2],
    ['🎉', 1],
  ])('%#: counts %j as %i text(s)', (text, segments) => {
    expect(smsSegments(text)).toBe(segments)
  })
})
