# Demo schedules

Only explicitly enrolled movies receive synthetic shows. Enrollment creates an independent screen named "Demo screen · <title>" with the same ID as its movie, an Asia/Kolkata time zone and rows A–H with ten seats each. The existing cinema screens are not used. Demo bookings use the normal hold and simulated payment APIs and appear in booking history.

The server refreshes the current local date plus six days on startup and every six hours. Each day has 14:00 and 19:00 slots at ₹150. Elapsed starts, inactive movies and durations exceeding 285 minutes are skipped. The 15-minute cleaning buffer is included. A failed refresh logs an error and does not prevent startup. Database exclusion constraints, a transaction lock and an existing-slot check protect against duplicate runs.

Run the integration test with a migrated, disposable cinespot_test database using npm run test -w backend -- tests/demo-shows.test.ts. It checks concurrent enrollment, the day boundary, screen metadata and seat counts.

To stop renewal for one enrolled movie, rename its dedicated screen outside the reserved "Demo screen · " prefix. Existing shows and bookings remain. Deleting only a future show can cause it to be recreated at the next refresh. This job does not purge historical data. Monitor storage. Do not count simulated payments as real revenue.

## Catalogue and availability

The catalogue lists up to two upcoming screenings per film with API prices and skips shows reporting zero free seats. On the movie page, use Refresh availability to check for released seats. The seat map and hold request still check availability independently.

After building the frontend, run the browser fixture with Playwright Chromium installed from the repository root in PowerShell.

```powershell
$env:CATALOG_ONLY = '1'
npm.cmd run test:ui -w frontend
Remove-Item Env:CATALOG_ONLY
```
