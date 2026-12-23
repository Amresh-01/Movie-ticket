# Simulated booking passes

Open a confirmed booking in My bookings and choose View Ticket Pass. Download ticket PDF saves the pass with the venue time, amount in INR, seat labels and QR. The PDF uses built-in Latin fonts. Non-Latin titles may render incorrectly.

Sign in as an administrator in the browser that opens scanned links. Scan the QR and check the show and seats against the current record. The page reports simulated confirmations only. This does not redeem a ticket or prevent repeat scans. A saved PDF or screenshot alone is not proof of a current booking.

## Deployment

Deploy the frontend and API together. Set TICKET_ORIGIN to the public HTTPS frontend origin without a trailing slash, also listed in CORS_ALLOWED_ORIGINS. The default is the first allowed origin. The frontend host must serve the SPA at /verify-ticket. The QR uses a fragment and a booking ID signed with a ticket-specific prefix using JWT_SECRET. Rotating that secret invalidates saved passes. Reopen the booking for a new pass.

Ticket email is off by default. To opt in, set TICKET_EMAIL_ENABLED=true with GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN and EMAIL_FROM_ADDRESS for the Gmail send account. Use only controlled test recipients until account email ownership is verified. Sending runs after the first successful simulated confirmation. A restart or Gmail failure can lose the email. There is no durable retry queue. Use My bookings to recover the PDF.

## Tests

Run npm test -w backend -- tests/booking.test.ts -t ticket against the migrated cinespot_test database. The tests decode the QR, check access and cancellation and mock Gmail for payment replay. Run npm run test:ui -w frontend after building to check the download link with fixture data.
