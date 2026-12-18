# Password reset with email codes

The sign-in page and checkout sign-in dialog offer Forgot password. Recovery requests an email code, then submits the latest code with a new password and confirmation. Password changes do not sign the customer in automatically. The customer returns to sign in and retains the intended booking route.

## API and lifecycle

- `POST /api/auth/forgot-password` accepts `{ email }`. A valid request receives the same 202 body for unknown accounts, cooldowns, the send cap and delivery failures. This is not a delivery receipt. Disabled configuration returns 503 for all addresses.
- `POST /api/auth/reset-password` accepts `{ email, code, password }`. Codes are six-character strings, including leading zeros. Passwords require at least eight characters and at most 72 UTF-8 bytes (bcrypt's limit).
- Codes expire after ten minutes. At most five incorrect attempts are permitted for the current generation. Attempts are committed even when the request returns 400.
- Resend cooldown is 60 seconds; the database enforces at most three send attempts per account in a one-hour window. All auth endpoints also share the existing 30 requests per IP per 15 minutes limit. This IP limiter is per process; account budgets live in PostgreSQL.
- Node crypto generates codes. The database stores a keyed SHA-256 digest bound to user, purpose and generation, never the raw code. Resending invalidates the previous generation. A resend does not reuse the previous numeric code. Gmail messages are not retried automatically after uncertain delivery.
- User-row locks serialize requesting, resending and resetting. A successful reset atomically changes the hash, increments `authVersion`, and invalidates the challenge while retaining its sending budget. Concurrent uses of one code produce one success. Every authenticated request checks the current database version; old JWTs stop working. Previously issued JWTs without a version count as version zero.
- Authentication now reads the current database role and email, not just the token claims. Account lookup adds a database query to authenticated endpoints.

Email delivery happens after the challenge commits. Provider errors invalidate that generation without exposing provider responses or addresses in logs. A crash between committing and sending can lose an email; users can retry after cooldown. There is no durable mail outbox. Response status/body do not disclose existence; provider latency can still create timing differences. This is not a claim of complete enumeration resistance.

## Gmail configuration and deployment

Use the Gmail HTTPS API, not SMTP. Render free services block ports 25, 465 and 587 ([Render documentation](https://render.com/docs/free)). Gmail's [send method](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.messages/send) accepts base64url MIME messages. The refresh grant follows Google's [server authorization flow](https://developers.google.com/workspace/gmail/api/auth/web-server).

Server-only configuration (see `backend/.env.example`):

```
PASSWORD_RESET_ENABLED=true
RESET_OTP_SECRET=<independent random secret, at least 32 characters>
GOOGLE_CLIENT_ID=<OAuth web client ID>
GOOGLE_CLIENT_SECRET=<matching client secret>
GOOGLE_REFRESH_TOKEN=<refresh token with gmail.send permission>
EMAIL_FROM_NAME=CineSpot
EMAIL_FROM_ADDRESS=<authorized Gmail account or verified sending alias>
```

Enable Gmail API in the Google Cloud project. The refresh token must belong to that client and authorized sender, with offline access and a scope allowing Gmail send. A Google OAuth app left in testing may issue short-lived refresh grants; configure its consent status appropriately. An existing refresh grant does not require an OAuth callback endpoint in CineSpot. The supplied healthcare application's redirect URI and setup secret are not used here. SMTP passwords are not used. Do not put any credentials in Vercel frontend variables, Git, screenshots or logs.

Before deployment:

1. Review the PR (stacked on the Phase N review branch). No production changes are authorized by opening the PR.
2. Take/verify a Neon backup and rehearse on a database copy using the existing deployment runbook.
3. Apply `0006_password_reset` using `prisma migrate deploy` before starting new code. This migration adds an auth version column and a reset table; it does not change booking data. The new generated Prisma client requires the column even with the feature disabled.
4. Set the server environment variables in Render. Leave `PASSWORD_RESET_ENABLED=false` until valid Gmail configuration is ready. Boot rejects incomplete enabled configuration.
5. Deploy only after approval. Verify health, normal login and existing booking authorization, then perform a bounded reset with a test account and actual test inbox.
6. Confirm receipt, leading-zero entry, reset, old-session rejection and fresh login. An HTTP acceptance from Gmail alone is not proof of inbox delivery.

Rollback: leave the additive schema in place. Reverting to code without version checks can revive old JWTs; rotate JWT_SECRET if rolling back those checks. Never reset the production database to run tests.

## Verification

`npm run build:frontend`, backend strict typechecks, and `npm exec -w backend -- vitest run tests/reset-email.test.ts` verify local code and mocked transport. PostgreSQL reset tests run in CI against `cinespot_test`, with actual migrations and mocked email delivery. They cover normalization, leading zeros, digest binding, wrong/expired/reused codes, resend/caps, account mismatch, simultaneous reset/send, password replacement, old-session rejection, provider failure and disabled configuration. The legacy-upgrade assertion now expects six migrations.

Browser fixtures exercise mobile OTP entry/autocomplete, resend cooldown, mismatch prevention, invalid-code retry, success and return to sign in. They do not send emails. Screenshot: `mobile-password-reset.png` in the CI auditorium artifact.

The initial [PR #7 CI run](https://github.com/Amresh-01/Movie-ticket/actions/runs/47640741874) passed 46 backend tests, 11 frontend tests, browser fixtures, migration upgrade and flash-sale checks. The checkout dialog also blocks Escape while a reset is pending and scrolls within a short viewport; the extended browser test verifies retained seat selection after dismissal.

Gmail accepted a configuration email from the dedicated CineSpot OAuth client. Inbox receipt and a production reset remain unverified. The 11 local reset and transport tests passed, as did the browser recovery fixtures. Migration 0006 ran on a PostgreSQL 18 copy of the production public schema with btree_gist installed. The copy contains no production rows and cannot restore customer data.
