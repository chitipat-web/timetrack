# RUDY tests

GitHub runs these on every push that touches the app (`🧪 Tests` in the Actions tab). To run them yourself:

```bash
cd scripts && node run-tests.js            # everything
cd scripts && node run-tests.js salary     # only files whose name contains "salary"
cd scripts && node run-tests.js --jobs=2   # everything, two files at a time
```

The UI tests need [Playwright](https://playwright.dev) (`npm install playwright@1.63.0` somewhere on `NODE_PATH`, then
`npx playwright install chromium`), or `PW_CHROMIUM=/path/to/chromium` to use a Chromium you already have.
`RUDY_INDEX=/path/to/copy.html` runs them against another copy of index.html. GitHub also runs the UI tests on the built
site — `_site/index.html`, the smaller copy the web hosts serve (`NODE_PATH=…/node_modules node scripts/build-site.js`
with esbuild@0.24.2, then `RUDY_INDEX=$PWD/_site/index.html node scripts/run-tests.js tests/ui`); the unit tests read the
pay code from the readable index.html.

`RUDY_BROWSER=webkit` runs the UI tests in WebKit — Safari's engine (`npx playwright install webkit` first). GitHub runs
the whole suite twice on every push, once in Chromium and once in WebKit (on 8 machines at once, and only once per
commit): WebKit is the closest a Linux machine gets to
the team's iPhones, though it is still not iOS itself (no home-screen app, no iOS cache).

| File | What it checks |
|---|---|
| `unit/pay.test.js` | the pay formula by hand-worked examples: next full hour, −3:00 a normal day, Friday / short days, merged sessions, OT after 8.6 h, ₪35 + ₪44 OT from Nov 2026, ₪35.40 with ×125% / ×150% before, saved formulas, where a day's OT is stored |
| `unit/deductions.test.js` | income tax, National Insurance, health insurance, housing (648.73 until Aug 2026, 999 from Sep), the 25% cap, net pay, saved figures |
| `ui/salary.test.js` | the salary page's deductions card and settings, dark 375 pt and light 320 pt |
| `ui/report.test.js` | the work-time report: the admin's "whose report?" list, a teammate's report, the month the AI asked for |
| `ui/exports.test.js` | Excel and CSV (from ตัวเลข, where xlsx loads): one row per day, hours as numbers, totals = the salary page, the CSV byte-order mark |
| `ui/calm.test.js` | less work while nobody touches the app (v478): the weather sky draws 10 times a second after its first 7 s (rain keeps 25), the invisible fog does not move, after 20 s the decorative animations finish their round and stop until the next touch, the clock changes only its digits; names, departments and notes always show as text |
| `ui/swipe.test.js` | swiping between the bottom tabs (v479): no card in a page asks for a live blur (it could not be seen, yet was worked out on every frame) but Team's sticky filter bar and, in Liquid Glass, the check-in slider's track; no CSS rule that restyles whole pages when the tab changes; decorative animations hold still during a swipe and never run on the pages kept ready off screen; a page in motion takes no taps; a short swipe springs back, a second finger lets go; charts grow only once the page stands still. Since v480: every tab is kept ready off screen, also the page just left, and never shown with old data (a check-in, a goal or anything else stored on the phone changed meanwhile, or something on it was pressed: built again); a tap moves the pages themselves; swipes and taps that come during a slide count; endless animations use transform / opacity only; "วัดความลื่น" lists the version, the moment and why a page was not ready, and measures again with the sky and the decorations held. Since v486: with the analog clock, and somebody at work, the waiting Home is one picture too (WebKit's own list of layers), and its hands stand still while it comes in; whatever the app does every so often (timers of a second or more) waits while a page slides and runs once after it, and a finger that is never reported lifted holds nothing up for more than 5 s. Since v485: while one page slides nothing on the pages starts, ends or counts, what grows does so once it stands, and numbers on hidden pages do not roll. Since v484: no page is measured while one slides, and the circle on the tab bar only moves. Since v483: the page on screen and the ready ones have a transform all the time and none is see-through, Home waits as one picture, and WebKit's own timeline shows next to nothing painted while the finger drags (WebKit only); the home clock rests while Home is not on the screen and is right as it stands. Since v482: a hair of each ready page lies over the screen's edge, and a swipe that starts there works; the page is changed once the slide has ended (the tab lights up at once), with whatever data came in meanwhile; a press on a page still sliding in makes it stand and goes through; decorations taken off hidden pages come back once each; "ทดสอบละเอียด" takes the app apart step by step and puts it back, also when a touch stops it. Speed itself is not checked: test machines differ too much |
| `ui/sync.test.js` | values kept with the account (goal, notes, pay formula, clock face) and the team's settings (holidays, work / OT start), with a stand-in cloud inside the page (v481): a change made on the phone reaches it, in Safari too; an open never puts an old value over a newer one; a change made offline or just before closing is remembered and sent later, and not overwritten meanwhile; the first open with v481; a phone whose cache was just cleared keeps the cloud's entries; an employee's phone does not send team settings, nor another person's values; a full phone |
| `ui/checkin.test.js` | the check-in/out buttons and slider: Israel time on a phone in another time zone, double taps, late at 06:05, a tap while loading, yesterday left open |
| `ui/pages.test.js` | every page for admin and employee in two looks: no page error, sideways scroll, cut-off element or "undefined / NaN" text |
| `ui/team-look.test.js` | the classic sky on a fresh device and every role with older settings, rendering after the loading screen, battery saver, the admin picker at 320 px, and assigning and restoring one override with a mock database |
| `ui/home-header.test.js` | the top of home: the date line says IST in winter and IDT in summer (also on the days the clocks change, and on a phone set to another zone); the live weather sky (iPhone look, dark) — drawn from the weather and the sun, stops on other pages / in the background / when switched off, survives a lost WebGL context, a still frame in battery saver; the still gradient where there is no WebGL |
| `ui/boot-log.test.js` | the open-time log (v451): each page load keeps when the page arrived, was ready, sign-in answered, the app came on screen and the data arrived; newest first, last 10; kept if the app is left early; listed under Settings → สถานะระบบ → "เวลาเปิดแอพ" in Israel time |
| `ui/lazy-libs.test.js` | the Excel and chart libraries load when first needed (v452): none at startup; opening ตัวเลข loads xlsx (the Excel button saves at the first tap) and draws its charts; Excel tapped before xlsx is ready asks for one more tap; the team's month dashboard draws its charts |
| `ui/clock-card.test.js` | the home clock card (v454–v456): in the glass + sky look the date under the clock is 14px (on one line, also 320 wide), the place line 14px bold, the slider label 16px; in dark mode the card is glass, the sky showing through — read from the pixels (glass + sky and the glass look; v456); the clock face is kept with the account and comes back from it on its own (v458); hidden date in the iPhone look; a pull-to-refresh shows one "รีเฟรชแล้ว ✓" at the top, never over the check-in slider, and it goes about 1.8 s later (a real finger pull in Chromium; the note is recorded inside the page as it happens, so a slow test machine cannot make the check miss it) |
| `ui/icons3d.test.js` | the 3D icons (v457) — three.js let through for this test only: a good bake puts the 3D pictures on the สวน / โรงแพ็ค buttons; an empty one (WebGL read back blank, as on the owner's iPhone) leaves the flat icons, is noted under Settings → สถานะระบบ → เวลาเปิดแอพ and not tried again in that version; a new version tries once more |
| `ui/ai-chat.test.js` | the AI chat (v463) — what the app sends the AI and does with the reply, through a stand-in that streams a fixed answer (not how good a real answer is): the numbers are the app's own (a split day is one day; this week = the home week card's total, with today's open session; last week; each day with its weekday and time); any topic may be asked, an employee's data is only their own; the conversation goes along as real turns — 12 answered turns, whole, never a failed one or an action tag, kept 6 hours; questions that need working out think more; (v464) the wait is counted and a switch to Flash-Lite said, an answer cut off halfway stays with a note, a dropped connection is said in Thai |
| `ui/update.test.js` | the app never reloads itself after a deploy: opened after one it just runs the new version; open while one lands it shows the "มีเวอร์ชันใหม่" banner, and tapping it loads the new version; with a weak signal (the page 12 s slow, in a fresh profile) the saved page opens after the worker's 3 s wait and the slow answer refreshes it for the next open (v453) (a local web server with the real service worker) |

Rules for new tests:

- **Made-up data only** — never a real name, email or record (this repository is public, and so are its Actions logs).
  `tests/lib/harness.js` has a made-up team (`ADMIN`, `WORKER`, `WORKER2`).
- The three sample accounts have `teamLook: 'self'` to cover personal themes. Omit that field for the team sky. Use `openApp(b, { fresh: true, ... })` to start without saved device preferences.
- **Firebase is never reached**: open the app with `openApp()` from the harness, which blocks Firebase, the AI and the
  weather service and calls `db.goOffline()`. three.js (the 3D robot and icons) is blocked too, unless a test asks for it
  (`openApp(b, { three: true })`); `init` adds a script of the test's own that runs before the app's. A test that opens a browser context of its own calls
  `guardNetwork(ctx)` first: the same blocking, and the app's CDN files (Firebase's SDK, chart.js, xlsx, fonts)
  downloaded once per test file and served from memory, a hung download retried — one slow CDN answer used to stall a
  page load past the test's limit.
- The pay code is tested from the `// @ts-region-start …` parts of index.html (`loadRegions()`), the same parts the type
  check covers.
- Print `✓` / `✗` lines with `ok()` and call `finish()`: a file fails when any check fails.
- Collect page errors with `watchErrors(page)` (`openApp()` already does): it leaves out only WebKit's notice about the
  app fetching its own version.json from a file:// page, which the real (https) site never hits, and the same notice
  for a request the tests block on purpose (Firebase, the AI, the weather service).
