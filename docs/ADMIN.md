# Box office

Sign in with an administrator account and open /admin. Deploy the API with GET /api/movies/admin before deploying this frontend. The route returns active and inactive films and upcoming screenings with screen time zones. It requires the administrator role.

## Reports

Select a screening to read its occupancy and seat map. The report shows provider payments net of refunds separately from simulated payments. Occupancy is confirmed seats divided by configured seats. Holds remain a separate segment. Refresh reloads the catalogue and selected report. These are separate requests and may reflect different instants.

## Schedule

Choose a film and screen, enter the price in rupees and add up to ten local date/time entries. Each POST /api/shows commits separately under the existing overlap constraint. Successful entries leave the form. Correct any rejected entries before resubmitting. If a network error interrupts a response, refresh Reports to check the saved schedule before retrying.

## Catalogue

Search titles to edit details, upload a poster or change visibility. Delete can deactivate a movie with scheduled shows or remove a movie without shows. Confirmed bookings can prevent deletion.

## Checks

Run npm run build:frontend then npm run test:ui -w frontend with Playwright Chromium installed. The admin fixture uses 390px and 1440px viewports, mocked reports, an overlapping show and a movie update. The booking integration suite checks the admin catalogue against migrated PostgreSQL.
