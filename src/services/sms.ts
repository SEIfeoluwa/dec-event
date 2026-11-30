import { apiRequest } from './api'
import type { SmsBlastInput, SmsBlastResult } from '../../shared/sms'

// ---------- Admin: text messages ----------

/** Whether the Twilio settings are in place on the server. */
export const getSmsStatus = () => apiRequest<{ configured: boolean }>('/sms/status')

/** Texts guests (or just testPhone, when set). Resolves once every text is handed to Twilio. */
export const sendTextBlast = (input: SmsBlastInput) =>
  apiRequest<SmsBlastResult>('/sms/blast', { method: 'POST', body: JSON.stringify(input) })
