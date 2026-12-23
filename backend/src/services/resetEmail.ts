import { randomUUID } from 'node:crypto';
import { config } from '../config/env';

let cached: { token: string; expires: number } | undefined;
let refreshing: Promise<string> | undefined;
async function accessToken(): Promise<string> {
  if (cached && cached.expires > Date.now() + 60000) return cached.token;
  if (refreshing) return refreshing;
  refreshing = (async () => {
    const response = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST', signal: AbortSignal.timeout(8000),
      body: new URLSearchParams({ client_id: config.googleClientId, client_secret: config.googleClientSecret,
        refresh_token: config.googleRefreshToken, grant_type: 'refresh_token' }),
    });
    if (!response.ok) {
      const failure = await response.json().catch(() => ({})) as { error?: unknown };
      const reason = ['invalid_grant', 'invalid_client', 'unauthorized_client', 'access_denied'].includes(String(failure.error)) ? String(failure.error) : 'authorization_error';
      throw new Error(`Email authorization failed (${response.status}, ${reason})`);
    }
    const data = await response.json() as { access_token?: unknown; expires_in?: unknown };
    if (typeof data.access_token !== 'string' || typeof data.expires_in !== 'number') throw new Error('Invalid email authorization response');
    cached = { token: data.access_token, expires: Date.now() + data.expires_in * 1000 };
    return cached.token;
  })();
  try { return await refreshing; } finally { refreshing = undefined; }
}

/** HTTPS only: Render free services block SMTP ports. Never log raw provider responses. */
async function sendEmail(email: string, subject: string, text: string, generation: string, attachment?: Buffer): Promise<void> {
  if (/[\r\n]/.test(email + config.emailFromAddress)) throw new Error('Invalid email address');
  const token = await accessToken();
  const name = Buffer.from(config.emailFromName).toString('base64');
  const boundary = randomUUID();
  const wrap = (data: Buffer) => data.toString('base64').match(/.{1,76}/g)?.join('\r\n') ?? '';
  const raw = Buffer.from([
    `From: =?UTF-8?B?${name}?= <${config.emailFromAddress}>`, `To: ${email}`, `Subject: ${subject}`,
    'Message-ID: <' + (attachment ? 'ticket-' : 'reset-') + generation + '@cinespot.local>', 'MIME-Version: 1.0',
    ...(attachment ? ['Content-Type: multipart/mixed; boundary="' + boundary + '"', '', '--' + boundary] : []),
    'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', wrap(Buffer.from(text)),
    ...(attachment ? ['--' + boundary, 'Content-Type: application/pdf',
      'Content-Disposition: attachment; filename="CineSpot.pdf"', 'Content-Transfer-Encoding: base64', '',
      wrap(attachment), '--' + boundary + '--', ''] : []),
  ].join('\r\n')).toString('base64url');
  const response = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST', signal: AbortSignal.timeout(8000),
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ raw }),
  });
  if (response.status === 401) cached = undefined;
  if (!response.ok) throw new Error('Email provider rejected the request');
}

export async function sendResetEmail(email: string, code: string, generation: string): Promise<void> {
  await sendEmail(email, 'Reset your CineSpot password',
    `Your CineSpot password reset code is ${code}. It expires in 10 minutes and can be used once. If you did not request this, ignore this email.`, generation);
}

export async function sendEmailConfigurationCheck(): Promise<void> {
  await sendEmail(config.emailFromAddress, 'CineSpot email configuration test',
    'This is the CineSpot email configuration check you requested. This message contains no reset code and does not change any account or password.', randomUUID());
}

export function sendTicketEmail(email: string, id: string, pdf: Buffer, text: string) {
  return sendEmail(email, 'Your CineSpot ticket', text, id, pdf);
}
