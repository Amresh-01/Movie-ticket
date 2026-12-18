# Phase N: interactive auditorium and motion

Scope: frontend motion and existing auditorium behavior. No API, database, auth-provider or payment-provider changes. The broader A–M audit in the supplied brief has not been performed as part of this phase.

## Implementation

Motion for React was absent; this branch adds `motion`. The existing React Three Fiber, Drei and Three.js dependencies are reused. Interface motion uses 180 ms easing `[.2,.7,.3,1]`, with 140 ms colour/press feedback. Page/artwork appearance, showtime changes, seat-summary changes, dialog entry/exit, auth submission and confirmation reuse this vocabulary. No navigation, request or error waits for an animation callback. No automatic video or audio.

Reduced-motion users get instant camera movement and no translated page appearance or showtime height animation. Dialog opacity feedback remains brief. Camera previews remain separate from selection and can be interrupted with Back to overview. Instanced seat colours ease to their target while labels and selection update immediately. The static screen image is generated locally, without an external asset request. Camera animation and availability polling pause while hidden; visibility restores rendering and refreshes inventory.

## Verification checklist

| Area | Evidence / status |
| --- | --- |
| Real IDs, layout, prices, maximum selection | Existing API mapping; 11 Node tests and browser fixtures |
| Mouse/touch selection and unavailable seats | Browser suite, desktop and 390x844 touch emulation |
| Selection leaves camera unchanged | Actual WebGL view-matrix assertion |
| Interrupted preview/overview | Three interrupted cycles in browser suite |
| State update during preview | Competing hold updates label, clears stale selection, preserves view matrix |
| Orbit, zoom, accidental drag | Bound assertions and selection text unchanged after orbit |
| Repeated 2D/3D switches | Three mount/unmount cycles, canvas removed each time |
| Reduced motion | Mobile context configured to reduce; preview/return exercised |
| Slow/failed scene download | 800 ms delayed chunk failure; 2D remains operable |
| WebGL unavailable/context loss | Existing browser fallback assertions |
| Hold expiry, conflict, payment/release failure | Existing browser fixtures and retries |
| Auth submission in small viewport | 390x460 compressed viewport, busy/error/value-preservation assertions |
| OTP feedback | Unverified: current product has no OTP UI or API |
| Native mobile keyboard, real mobile GPU | Unverified: touch/short viewport emulation only |
| Background tab behavior | Implemented visibility listeners; actual OS tab suspension not automated |
| Repeated route navigation, long-session/GPU memory | Unverified: mount/unmount test is narrower than route/long-session testing |
| Movie-artwork download failure and real network throttling | Existing image fallback retained; not newly browser-tested |

## Build comparison

Measured production builds in this workspace, December 6, 2026. Sizes are minified decimal kB; these are not network timings.

| JavaScript | Before (`b502490`) | This branch |
| --- | ---: | ---: |
| Entry chunk | 342.97 | 386.26 |
| Entry plus HTML-preloaded JS | 342.97 | 442.47 |
| Lazy auditorium | 937.60 | 938.87 |
| Lazy auditorium gzip | 249.66 | 250.04 |

Motion adds code; this phase does not claim a bundle reduction. The auditorium still triggers Vite's 500 kB warning. Additional dynamic Motion chunks are listed in the build log.

## Performance method and limits

Windows host, Intel Core i5-13500H, installed headless Chrome 158, SwiftShader software WebGL, desktop 1440x1000 and emulated mobile 390x844. DPR is capped at 1.5; render mode is demand; no shadow/postprocessing passes. Screenshots use labelled fixture movie Afterlight, Screen Two, 80 seats at INR 150 each, not live inventory.

The prior local run recorded 60 orbit animation-frame intervals: p50 76.40 ms, p95 97.20 ms. This branch's completed local run recorded p50 180.50 ms and p95 312.50 ms: a slower sample. Viewer-ready time was 2,107 ms including a fixed 700 ms settle and an unthrottled local static server, not a real mobile network. Software rendering and host load vary substantially; these short samples do not establish a speed improvement or hardware FPS. The run details are in `verification.txt`.

The browser test recorded JS heap after three viewer mount/unmount cycles: 15,350,797; 13,849,700; 18,144,888 bytes, without forcing GC. This excludes GPU allocations and cannot prove absence of leaks. No comparable baseline heap sample was recorded. Geometry, texture and listener disposal are retained in the implementation. Real-device GPU memory, thermal behavior and long-session stability require separate testing.

## Reproduce

Run `npm ci`, `npm run build:frontend`, `node --test frontend/tests/*.test.mjs`, `npm exec -w frontend -- playwright install chromium`, then `npm run test:ui -w frontend`. Set `CHROME_PATH` for installed Chrome. CI runs the same browser fixtures and uploads screenshots and `verification.txt`. Lint still reports existing React warnings; a passing exit code is not a warning-free audit.

The branch is for PR review. Do not merge or deploy production until approved. No live booking writes were made for these checks.
