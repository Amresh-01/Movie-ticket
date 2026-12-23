# Theatres and city selection

Apply 0007_theatres through the existing migration deployment process before deploying the new API and frontend. It adds a Theatre table and an optional Screen.theatreId. Existing screens and bookings are unchanged. Unassigned and demo screens remain visible under All cities. An assigned venue only appears in city choices after a film there has an upcoming show.

## Add screens

Sign in as an administrator and open Admin → Theatres. Enter the city, venue name, time zone and screen name. The form creates a rectangular layout with 1–12 rows and 2–16 columns. Screen creation and seat creation share a database transaction. Add another screen with the same city, theatre name and time zone. Names are matched after trimming, whitespace normalization and case folding. Use distinct venue names for different locations in one city.

Return to Admin to schedule a film. This version does not move existing screens or assign prices by seat. Each show retains one price.

## Browse

Select a city on Movies. The choice is kept in session storage in this tab. Use Show all cities on the film page to remove the filter. Direct links to a specific show open that show regardless of the catalogue filter.

## Verification

Run npm test -w backend -- tests/theatres.test.ts tests/demo-shows.test.ts with a disposable migrated cinespot_test database. Build the frontend and run npm run test:ui -w frontend with Playwright Chromium installed. Browser tests use fixture data.
