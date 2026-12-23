# Checking account and booking pages

Build the frontend and run the fixture suite from the repository root.

```sh
npm run build:frontend
npm exec -w frontend -- playwright install chromium
npm run test:ui -w frontend
```

Set `ROUTES_ONLY=1` for only the account and route checks. The suite starts a local server on port 4179, intercepts API calls and uses disposable browser contexts. The 360px and 1440px screenshots are written to the same auditorium artifact folder as the seat tests.

- Open My bookings while signed out. Sign in and verify the original page opens without a second navigation.
- Compare a valid ticket link after reload with a cancelled or missing ticket. Only a matching confirmed record from the current account can display a ticket. The current implementation fetches the account booking list on each ticket load.
- A session check returning 503 must keep the saved token and offer Retry. A 401 from a protected endpoint must return to sign-in. Sign out in another tab and verify the ticket disappears.
- Check that a confirmed booking with canCancel set to false has no cancel action. The server still decides whether a cancellation is allowed.
- Verify the simulated payment notice and the disabled schedule action when there are no movies or screens.

These tests use fixtures. A live booking check requires a future show approved by the venue. Payment is simulated. The mobile viewport uses Chromium and does not exercise an actual phone keyboard or GPU.
