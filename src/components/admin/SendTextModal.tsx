import { useEffect, useState } from 'react'

import { normalizePhone } from '../../../shared/rsvp'
import {
  SMS_AUDIENCE_LABELS,
  SMS_AUDIENCES,
  SMS_LIMITS,
  smsBlastSchema,
  smsSegments,
} from '../../../shared/sms'
import type { SmsAudience, SmsBlastResult } from '../../../shared/sms'
import Modal from '../common/Modal'
import { getSmsStatus, sendTextBlast } from '../../services/sms'
import type { RsvpRecord } from '../../types/database'

interface SendTextModalProps {
  rsvps: RsvpRecord[]
  onClose: () => void
}

type TestSent = { phone: string; result: SmsBlastResult }
type BlastSent = { message: string; audience: SmsAudience; result: SmsBlastResult }

const formatPhone = (digits: string) => `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`

// For mid-sentence use: "everyone who RSVPed", keeping "RSVPed" intact
const audienceText = (audience: SmsAudience) => {
  const label = SMS_AUDIENCE_LABELS[audience]
  return label.charAt(0).toLowerCase() + label.slice(1)
}

export default function SendTextModal({ rsvps, onClose }: SendTextModalProps) {
  const [configured, setConfigured] = useState<boolean | null>(null)
  const [message, setMessage] = useState('')
  // Most texts are event updates, so default to the people who are coming
  const [audience, setAudience] = useState<SmsAudience>('yes')
  const [testPhone, setTestPhone] = useState('')
  const [sending, setSending] = useState<'test' | 'blast' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [testSent, setTestSent] = useState<TestSent | null>(null)
  // Once a blast goes out the form is replaced by its result, so it can't be sent twice
  const [blastSent, setBlastSent] = useState<BlastSent | null>(null)

  useEffect(() => {
    getSmsStatus()
      .then((status) => setConfigured(status.configured))
      .catch(() => setConfigured(null))
  }, [])

  const recipientCount = rsvps.filter((rsvp) => audience === 'all' || rsvp.attendance === audience).length
  const length = message.trim().length
  const segments = smsSegments(message.trim())

  const send = async (kind: 'test' | 'blast') => {
    setError(null)
    setTestSent(null)

    const input = { message, audience, testPhone: kind === 'test' ? testPhone : null }
    const parsed = smsBlastSchema.safeParse(input)

    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Please check the message.')
      return
    }

    if (kind === 'test' && !parsed.data.testPhone) {
      setError('Enter a phone number to send the test to.')
      return
    }

    if (
      kind === 'blast' &&
      !window.confirm(
        `Text ${plural(recipientCount, 'guest')} (${audienceText(audience)})? This cannot be undone.`,
      )
    ) {
      return
    }

    try {
      setSending(kind)
      const result = await sendTextBlast(input)

      if (kind === 'blast') {
        setBlastSent({ message: parsed.data.message, audience, result })
      } else {
        setTestSent({ phone: parsed.data.testPhone!, result })
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send the text.')
    } finally {
      setSending(null)
    }
  }

  // Don't let a stray Escape or click close the pop-up mid-send
  const close = () => {
    if (!sending) onClose()
  }

  if (blastSent) {
    const { result } = blastSent
    const total = result.sent + result.failed

    return (
      <Modal title={result.sent > 0 ? 'Text Sent' : 'Text Not Sent'} onClose={close}>
        <div className="add-rsvp-form sms-sent" role="status">
          <p className="sms-sent-summary">
            {result.sent > 0 ? 'Your text has been sent to ' : 'Your text could not be sent to '}
            <strong>
              {result.sent > 0 ? `${result.sent} of ${plural(total, 'guest')}` : plural(total, 'guest')}
            </strong>{' '}
            ({audienceText(blastSent.audience)}).
          </p>

          {result.sent > 0 && (
            <p className="sms-sent-warning">It has already gone out, so there’s no need to send it again.</p>
          )}

          <blockquote className="sms-sent-message">{blastSent.message}</blockquote>

          {result.failures.length > 0 && (
            <div className="sms-sent-failures">
              <p>Not sent to {plural(result.failures.length, 'guest')}:</p>
              <ul>
                {result.failures.map((failure) => (
                  <li key={failure.phone}>
                    {failure.name} ({formatPhone(failure.phone)}): {failure.error}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="add-rsvp-actions">
            <button type="button" className="add-rsvp-submit" onClick={onClose} autoFocus>
              Close
            </button>
          </div>
        </div>
      </Modal>
    )
  }

  return (
    <Modal title="Send Text" onClose={close}>
      <div className="add-rsvp-form">
        {configured === false && (
          <p className="form-status form-status-error">
            Texting isn’t set up yet. Add the Twilio settings to the server (see README) to send texts.
          </p>
        )}

        <div className="form-group">
          <label htmlFor="smsAudience">Send to</label>
          <select
            id="smsAudience"
            value={audience}
            onChange={(event) => setAudience(event.target.value as SmsAudience)}
            disabled={!!sending}
          >
            {SMS_AUDIENCES.map((option) => (
              <option key={option} value={option}>
                {SMS_AUDIENCE_LABELS[option]}
              </option>
            ))}
          </select>
          <p className="sms-meta">
            {plural(recipientCount, 'guest')}. Anyone who replied STOP won’t receive it.
          </p>
        </div>

        <div className="form-group">
          <label htmlFor="smsMessage">Message</label>
          <textarea
            id="smsMessage"
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            placeholder="e.g. Reminder: Pastor Oluwakemi Adebisi's 60th is tomorrow at 6:00 PM. Parking is available on-site."
            rows={5}
            maxLength={SMS_LIMITS.messageMax}
            disabled={!!sending}
          />
          <p className={`sms-meta${length > SMS_LIMITS.messageMax ? ' sms-meta-over' : ''}`}>
            {length}/{SMS_LIMITS.messageMax} characters
            {segments > 1 && ` · sent as ${segments} texts per guest`}
          </p>
        </div>

        <div className="form-group">
          <label htmlFor="smsTestPhone">Send a test first (optional)</label>
          <div className="sms-test-row">
            <input
              id="smsTestPhone"
              type="tel"
              value={testPhone}
              onChange={(event) => setTestPhone(event.target.value)}
              placeholder="Your phone number"
              inputMode="tel"
              disabled={!!sending}
            />
            <button
              type="button"
              className="add-rsvp-cancel"
              onClick={() => send('test')}
              disabled={!!sending || configured === false}
            >
              {sending === 'test' ? 'Sending...' : 'Send Test'}
            </button>
          </div>
        </div>

        {error && <p className="form-status form-status-error">{error}</p>}

        {testSent && (
          <div className="sms-result" role="status">
            <p>
              {testSent.result.sent
                ? `Test sent to ${formatPhone(normalizePhone(testSent.phone) ?? testSent.phone)}.`
                : `Test failed: ${testSent.result.failures[0]?.error ?? 'unknown error'}`}
            </p>
          </div>
        )}

        <div className="add-rsvp-actions">
          <button type="button" className="add-rsvp-cancel" onClick={close} disabled={!!sending}>
            Close
          </button>
          <button
            type="button"
            className="add-rsvp-submit"
            onClick={() => send('blast')}
            disabled={!!sending || recipientCount === 0 || configured === false}
          >
            {sending === 'blast' ? 'Sending...' : `Send to ${plural(recipientCount, 'guest')}`}
          </button>
        </div>
      </div>
    </Modal>
  )
}
