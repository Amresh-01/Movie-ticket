import { afterEach, beforeEach, expect, it, vi } from 'vitest';

beforeEach(() => vi.resetModules());
afterEach(() => vi.unstubAllGlobals());

it('refreshes OAuth over HTTPS, reuses the access token, and sends a base64url MIME message', async () => {
  const fetcher = vi.fn()
    .mockResolvedValueOnce(new Response(JSON.stringify({ access_token: 'fixture-access-token', expires_in: 3600 })))
    .mockResolvedValueOnce(new Response('{}'))
    .mockResolvedValueOnce(new Response('{}'));
  vi.stubGlobal('fetch', fetcher);
  const { config } = await import('../src/config/env');
  config.googleClientId = 'fixture-client'; config.googleClientSecret = 'fixture-secret';
  config.googleRefreshToken = 'fixture-refresh'; config.emailFromAddress = 'sender@example.test';
  const { sendResetEmail } = await import('../src/services/resetEmail');
  await sendResetEmail('customer@example.test', '001234', 'fixture-generation');
  await sendResetEmail('customer@example.test', '009876', 'second-generation');
  expect(fetcher.mock.calls.map(call => call[0])).toEqual([
    'https://oauth2.googleapis.com/token', 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send', 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
  ]);
  const mime = Buffer.from(JSON.parse(fetcher.mock.calls[1][1].body).raw, 'base64url').toString();
  expect(mime).toContain('To: customer@example.test');
  expect(Buffer.from(mime.split('\r\n\r\n')[1], 'base64').toString()).toContain('001234');
  expect(mime).not.toContain('fixture-secret');
});

it('reports only a safe OAuth failure code and does not send after invalid_grant', async () => {
  const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: 'invalid_grant', error_description: 'private diagnostics' }), { status: 400 }));
  vi.stubGlobal('fetch', fetcher);
  const { sendResetEmail } = await import('../src/services/resetEmail');
  await expect(sendResetEmail('fixture@example.test', '000123', 'fixture')).rejects.toThrow('Email authorization failed (400, invalid_grant)');
  expect(fetcher).toHaveBeenCalledTimes(1);
});

it('rejects provider send failures and prevents header injection', async () => {
  const fetcher = vi.fn()
    .mockResolvedValueOnce(new Response(JSON.stringify({ access_token: 'fixture', expires_in: 3600 })))
    .mockResolvedValueOnce(new Response('{}', { status: 403 }));
  vi.stubGlobal('fetch', fetcher);
  const { sendResetEmail } = await import('../src/services/resetEmail');
  await expect(sendResetEmail('fixture@example.test', '123456', 'fixture')).rejects.toThrow('Email provider rejected');
  await expect(sendResetEmail('bad\r\nBcc: other@example.test', '123456', 'fixture')).rejects.toThrow('Invalid email address');
  expect(fetcher).toHaveBeenCalledTimes(2);
});
