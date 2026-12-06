# Auditorium implementation and verification

The auditorium uses API seat IDs, rows and numbers. The same sorted rows and seat numbers determine the central aisle in both views. Seats missing from an API layout stay absent. The tier spacing, chair dimensions and seated eye height are illustrative defaults. They have not been calibrated against a surveyed physical theatre.

Chair backs, cushions and armrests use instanced meshes with reusable geometry. Labels use one texture atlas. The canvas renders on demand, caps device pixel ratio at 1.5, and releases its resources on unmount. Selecting a seat updates selection without changing the camera. Preview is a separate action, with reduced-motion support and a skip control.

The seat map remains available without WebGL. Renderer errors and context loss return to it. Both views use the same state legend. The keyboard seat chooser, visible labels, selected-seat announcements and persistent quote supplement the 3D pointer controls.

The hold response supplies the amount and expiry timestamp. The countdown recalculates from that deadline. Requests for availability are sequenced so old responses cannot overwrite newer ones, and polling avoids overlapping pending requests. Successful payment maps the existing server response into the confirmation ticket.

## Reproduce the checks

From the repository root, run npm run build:frontend, node --test frontend/tests/*.test.mjs, npm exec -w frontend -- playwright install chromium, and npm run test:ui -w frontend. Set CHROME_PATH to use an installed Chrome executable instead of Playwright Chromium. The browser script starts a local static server, intercepts API requests with labelled fixture data, and writes screenshots and verification.txt under the workspace artifacts/auditorium directory. CI uploads those files as auditorium-screenshots.

Browser checks cover desktop mouse and mobile touch selection, seat limits, unavailable seats, a separate preview and return, transition skipping, reduced-motion preview, extreme zoom bounds, camera stability across polls, no-WebGL fallback, context loss, conflicts, expiry, payment failure, release failure and retry, and successful confirmation with server-returned seat labels. Camera checks read the actual WebGL view matrix during the test.

## Measurements and limits

Before this change, the production build reported a 342.50 kB initial JavaScript chunk and a 1,064.63 kB lazy 3D chunk. The December 6 local build reports 342.97 kB initially (102.65 kB gzip) and 937.60 kB for 3D (249.66 kB gzip). The 3D chunk still produces Vite's large-chunk warning.

The browser test samples 60 animation-frame intervals while orbiting with headless Chrome and SwiftShader software WebGL. It reports p50 and p95 for that run. These intervals are a diagnostic of the test environment, not hardware GPU frame rates. Real phone GPU performance, extended thermal behavior and memory usage remain unmeasured.

The December 6 local browser run passed all fixture checks. Its software-WebGL orbit sample reported p50 76.40 ms and p95 97.20 ms. Eleven frontend Node tests passed. Lint completes with warnings, including existing React hook warnings; it is not warning-free.

The screen is a neutral curved projection surface. The view is illustrative. Live booking, real payment-provider processing and a physical venue's sightlines have not been verified by these fixtures. The only backend change adds screen name and venue zone to the existing seat-map response. Until Render deploys it, the frontend reads those fields from the existing show-detail endpoint.
