# The Knot Capacity

[Open the tracker](https://climbtheknot.live/) · [Set up a widget](https://climbtheknot.live/widgets.html) · [Check the gym’s hours](https://climbtheknot.com/closures/) · [Read the forecast evaluation](docs/launch-review.md)

**The Knot Capacity helps climbers in Gainesville, Florida decide when to visit The Knot Climbing Gym.** It shows the latest count, compares it with a typical day, and estimates how crowded the gym will be during a whole climbing session. The site is an independent project. The gym manages its own counter, opening hours, and admissions.

The problem is that the counter rises with check-ins while departures can go unrecorded until staff walk the floor. If the feed rises from 30 to 52 and staff correct it to 34, the best evidence for occupancy at that moment is **34**. The 18-person drop says how much the counter changed. It cannot tell us when those people left. That distinction drives collection, forecasting, and the way the site labels its numbers.

[How to use it](#using-the-tracker) · [Architecture](#architecture) · [Forecasting](#forecasting-occupancy) · [API](#http-interface) · [Data model](#firestore-data-model) · [Privacy](#privacy-and-access) · [Development](#development) · [Operations](#preview-release-and-operations)

## Using the tracker

| Question | Where to look | How to read it |
| --- | --- | --- |
| How busy is it right now? | **Now** | Reported count comes from the gym. Last recount shows the latest qualifying correction in the feed. Predicted actual count estimates the number still inside. |
| Is it getting busier? | **Crowd outlook** | Compare the reported change over 30 minutes, the usual count at this hour, the one-hour forecast, and a possible quieter hour later today. A recount can change the 30-minute difference. |
| What happened on another date? | **Trends** | Pick a past day for reports, today for the transition from reports to forecasts, or a future day for an estimated profile. The line stops at significant reporting gaps. Select a point or use the keyboard to read it. |
| When can I fit in a climb? | **Plan** | Choose a maximum crowd, a 60-, 90-, or 120-minute session, and a time of day. Select a suggestion to highlight it on the timeline. Changing the date also changes the plan. |
| What does a normal week look like? | **Typical week** | Explore historical **reported** averages by weekday and hour. Click a cell or use arrow keys. Closed hours and missing data have separate markings. |
| Can I check from my home screen? | **Widget** | The [Scriptable widget](public/knot-widget.js) requests a refresh after five minutes. The OS controls actual refresh timing. The guide also covers home-screen and Dock shortcuts. |

Counts are people. The meter uses 100 as a reference and stops filling at 100%. A valid report above 100 keeps its original value. The labels are Quiet (0–25), Moderate (26–50), Busy (51–75), Very busy (76–99), and At capacity (100+). The tracker cannot reserve a spot, verify an individual’s presence, or guarantee admission.

## Architecture

The site uses static HTML, CSS, and JavaScript with an SVG timeline. Firebase Hosting serves [public/](public/) and routes same-origin API requests to second-generation Cloud Functions in `us-east1`. Functions run on Node.js 22 and use the Firebase Admin SDK to access Firestore. A visitor opening the site reads a shared result. The number of open browser tabs does not determine how often the gym is polled.

```mermaid
flowchart LR
  Gym[Gym capacity feed] --> Collector[Minute collector]
  Collector --> DB[(Firestore)]
  DB --> Training[Training and scoring]
  Training --> DB
  DB --> Reads[Occupancy APIs]
  Reads --> Clients[Website and widget]
  Clients --> Writes[Feedback and event APIs]
  Writes --> DB
  Admin[Authenticated dashboard] <--> Private[Admin API]
  Private <--> DB
```

### From check-in to chart

1. **Collect.** [collectOccupancy](functions/index.js) runs each minute in Eastern time. It checks the schedule before contacting the [gym feed](https://climbtheknot.com/api/capacity.json). While open, it uses an eight-second timeout, checks the response flag, and rounds a finite nonnegative capacity. A failed fetch records a failure without advancing the last successful timestamp.
2. **Record.** One Firestore transaction reads the current state, today’s points, weekly buckets, trained model, and any staff entries. A local date-and-minute key guards against duplicate or late collections. The transaction appends a time-stamped observation, updates hourly and quarter-hour summaries, and saves any recount event.
3. **Estimate.** The same transaction calculates the post-recount movement, current occupancy estimate, and projection through closing. Every quarter hour it also saves a compact daily summary and freezes forecasts for later scoring. Closed hours produce a closed status without polling the feed or inserting synthetic zeroes into training history.
4. **Serve.** [Hosting rewrites](firebase.json) direct each request to its handler. The tracker checks the small live response every 30 seconds while visible and refreshes on return. It fetches today’s chart when near the viewport and refreshes it when the reading revision changes. The weekly view refreshes every five minutes. The widget uses the combined status response.
5. **Learn.** At 2:15 AM Eastern, `scoreOccupancyForecasts` compares yesterday’s saved forecasts with subsequent observations. At 4:20 AM, `trainSeasonalForecast` fits a replacement model from completed local dates. The next collection can use the new model without a website build.

### Code map

| Area | Responsibilities |
| --- | --- |
| [index.html](public/index.html), [styles.css](public/styles.css), [launch.css](public/launch.css) | Document structure, responsive layout, focus states, chart styling, search metadata, and structured data |
| [app.js](public/app.js), [history.js](public/history.js), [chart-controls.js](public/chart-controls.js) | Fetch lifecycles, freshness checks, heatmap, date selection, SVG drawing, keyboard and pointer interaction |
| [experience-model.js](public/experience-model.js), [member.js](public/member.js), [launch.js](public/launch.js) | Session ranking, preferences, feedback, navigation, sharing, and motion controls |
| [logic.js](functions/logic.js), [schedule.js](functions/schedule.js), [health.js](functions/health.js) | Eastern dates, operating hours, trend, baseline, fallback forecast, and cache boundaries |
| [recounts.js](functions/recounts.js), [seasonal.js](functions/seasonal.js), [academic.js](functions/academic.js) | Recount detection, training, live correction, calendar profiles, and uncertainty |
| [history.js](functions/history.js), [analytics.js](functions/analytics.js), [public-data.js](functions/public-data.js) | Date responses, saved predictions, error measurement, and public field selection |
| [feedback.js](functions/feedback.js), [product.js](functions/product.js), [analytics-client.js](public/analytics-client.js), [admin.js](public/admin.js) | Submission validation, usage measurement, authenticated reporting, and headcount entry |

## Forecasting occupancy

### What counts as evidence

The model learns from the **ending counts of corrections**. The project treats each decrease between consecutive valid readings in the same open local day as a staff recount. It rejects flagged synthetic, closing, gap, reset, estimated, and forecast points. A decrease needs no minimum size. An interruption in collection can still leave uncertainty about the precise correction time.

The public feed does not identify who performed a correction. A feed-derived recount follows the project’s operating assumption. An authenticated staff entry has separate provenance. Both count as training targets. At an identical timestamp the direct observation replaces the feed value, and a direct observation can capture an upward correction. The training record’s `directStaff` field distinguishes these entries from the combined `recounts` total. Member feedback never enters the training set.

For a live estimate, a direct count can anchor the current counter for up to 90 minutes, until a newer correction supersedes it. The model adds subsequent reported changes to the anchor. It checks the time staff actually entered the count so a backdated observation cannot inform an earlier simulated prediction. The main number on the site stays tied to the reported feed.

### How the model works

- **Historical shape.** The fit uses up to 90 completed Eastern dates. Each eligible date contributes at most one interpolated value per quarter hour. Weight favors nearby recounts, the same weekday, similar academic periods, and recent days with a 35-day half-life. The live “typical count” comparison is a separate average of earlier days’ reported counts for the same weekday and hour. It excludes today’s incomplete bucket.
- **Seasonality.** [The UF calendar](https://catalog.ufl.edu/UGRD/dates-deadlines/2026-2027/2026-2027.pdf) informs term, exam, and break profiles. Thanksgiving and winter break can behave differently from regular weeks. From January 4 through 10, 2027, the model gradually increases the term profile’s weight. January 11 uses the regular term profile. The size and direction of any change come from observed patterns. Dates outside the configured exceptions use the term profile.
- **Live adjustment.** Recent increases over 30 and 90 minutes, time since the latest correction, the counter, the last headcount, the time of day, and time to closing inform a regularized regression. Separate fits cover the current estimate and 15, 30, 60, 120, 240, and 480 minutes ahead. Long horizons rely more on history. The chart interpolates between horizons, tapers near closing, and marks the last zero as a schedule assumption.
- **Future dates.** A future day has no live counter yet. It uses the relevant historical profile with a bounded correction for systematic errors on earlier dates. This correction requires at least 25 outcomes across four days. Empty slots can use reported historical averages. A fully closed date has no forecast or suggested session.
- **Sparse data.** The collector requires a matching schedule and model version, three days containing recounts, and at least six recounts. Until then it uses the weekly profile and recent movement. Future-date fallback reads up to 60 completed dates of summaries, using raw days if there are fewer than three summaries. It favors matching weekdays when available.

The [operating schedule](functions/schedule.js) is separate from the academic calendar. Regular hours are 7 AM–11 PM Monday through Friday and 7 AM–10 PM Saturday and Sunday, Eastern time. Specific [gym notices](https://climbtheknot.com/closures/) override those hours. A student break can affect the expected crowd while the gym remains open. Both calendars are maintained in source.

### Reading the range and evaluating accuracy

A range shows how large errors have been at a similar horizon. Training replays days in order, fitting each day from earlier dates and using information available by the forecast time. When there are at least 25 usable errors on four or more days, the model uses the 80th percentile of absolute errors. It interpolates between supported horizons and uses provisional widths when history is sparse. A nominal 80% range can miss that target when attendance changes.

The scoring job keeps model versions separate and checks frozen predictions against two outcomes. It finds the nearest source report within five minutes and the nearest qualifying recount within 7½ minutes. The dashboard shows sample count, mean absolute error (MAE) in people, signed bias, and coverage. Positive bias means the forecast ran high. A secondary check fits residual offsets on older dates and evaluates them on the latest seven eligible dates, subject to sample thresholds. These offsets are diagnostic.

The [dated evaluation](docs/launch-review.md) explains the comparison data, time periods, limitations, and reproduction steps. Forecast quality at recount times can differ from quality during the rest of a visit.

### Choosing a session

The planner tests half-hour start times and interpolates the beginning and end of each session. It integrates the forecast over the full session, checks the highest projected count, and avoids gaps longer than 30 minutes. It reserves at least the last hour before closing so a forced closing zero cannot win a recommendation.

Up to three non-overlapping matches are returned. A session whose estimated range stays under the chosen limit gets priority. If every peak is too high, the closest alternative is labeled above the limit. “Quieter later” looks for a full hour averaging at least three fewer people than the current estimate. Delayed or offline readings disable today’s live planning.

## HTTP interface

All paths below use the same origin. Read operations return JSON and an `ok` flag. Calendar dates are `YYYY-MM-DD` in `America/New_York`. Observations carry ISO timestamps. The APIs expose occupancy summaries without giving the browser a Firestore client connection.

| Request | Response and intended consumer |
| --- | --- |
| `GET /api/live` | Lightweight current state, count, source time, trend, typical count, estimate, last feed recount, schedule, and projection |
| `GET /api/status` | Combined response for widgets and compatibility clients, including today’s series, heatmap, suggestions, and matching model accuracy where available |
| `GET /api/chart` | Today’s reports, recounts, date, and revision timestamp |
| `GET /api/weekly` | 112 weekday/hour cells with reported averages, sample support, and closure flags |
| `GET /api/history?date=YYYY-MM-DD` | A historical series and summary for today or the previous 120 days, or a forecast up to 30 days ahead. Invalid dates return 400. |
| `POST /api/feedback` | Write-only crowd report or suggestion from the production tracker |
| `POST /api/event` | Allowlisted first-party product event and channel with browser and session identifiers |
| `GET /api/admin` | Administrator view of up to 30 days of product totals, 14 days of forecast scores, 50 recent feedback entries, and model health |
| `POST /api/admin` | Administrator entry of an integer headcount from 0 to 1,000 during today’s scheduled opening hours. An optional UTC timestamp indicates when it was counted. An entry in the same minute replaces the earlier one. |

`dataState` governs how clients should display a reading. `live` requires an open schedule, an open collector state, a successful reading no more than three minutes old, and no current source error. `delayed` can show a last-known count through 30 minutes. `offline` suppresses the count. `closed` comes from the local schedule. Only live responses include a current forecast.

Live and combined responses permit up to 15 seconds of shared caching, bounded by the next minute and relevant age cutoff. Today’s chart permits 15 seconds. Weekly and completed historical responses can use 60 seconds in the browser and five minutes at the edge. Private and write responses use `no-store`.

## Firestore data model

| Document or collection | Purpose |
| --- | --- |
| `system/current` | Latest successful reading, collector state, recent observations, recount state, current projection, and error markers |
| `system/weekly` | Weekday/hour and quarter-hour aggregates, day-level totals, and schedule version |
| `system/seasonalModel`, `system/forecastAccuracy` | Fitted profiles, regression parameters and calibration, plus the latest scoring summary |
| `days/{date}`, `dailySummaries/{date}` | Raw minute observations and compact quarter-hour averages |
| `staffHeadcounts/{date}`, `recountEvents` | Direct observations with recording times and separate feed corrections |
| `forecastSnapshots`, `forecastScores/{date}`, `forecastResiduals/{date}` | Frozen forecasts, daily model metrics, and errors for checking intervals |
| `memberFeedback`, `feedbackContacts`, `feedbackLimits` | Reports, separately stored reply details, and daily submission limits |
| `productDaily`, `productVisitors`, `productSessions`, `productEventLimits` | Aggregate usage, pseudonymous browser and session records, and submission limits |

## Privacy and access

The public pages work without a login. Preferences and motion settings stay in the browser. Usage analytics start by default on the production tracker and widget guide. **Privacy & settings** can disable first-party events and GA4. A browser identifier represents a browser profile, and a session renews after 30 minutes of inactivity. Adding daily visitor counts gives visitor-days. Clearing local data or using multiple devices affects these counts.

First-party analytics use hashed visitor and session identifiers. The event handler accepts predefined actions and broad acquisition channels. Its documents omit IP addresses, free-form URLs, and feedback text. GA4 and platform logs have their own configurations. Sessions, visitors, and rate-limit documents carry `expiresAt` timestamps. Actual deletion requires a [Firestore TTL policy](https://firebase.google.com/docs/firestore/ttl) for each collection group. Feedback and contact records require a separate retention decision.

Feedback contact information requires consent and lives in a separate document excluded from the dashboard response. Browsers must use the production origin and JSON for submissions. The handlers enforce size, validation, and transaction-based quotas. Browser IDs are replaceable, and origin checks alone cannot authenticate a caller.

The [Firestore rules](firestore.rules) deny all direct client reads and writes. The server uses IAM. The [administrator dashboard](public/admin.html) uses Firebase email/password authentication and in-memory sessions. Its API verifies the token, checks revocation, and requires a Boolean `admin` custom claim. The [sign-in client](public/firebase-web.js) loads the public Firebase configuration from Hosting, verifies the project and authentication domain, and keeps it in memory. Never place service-account material or administrative credentials in `public/`.

## Development

Use Node.js 22, npm, and Java 21 for the Firebase emulators. Run commands at the repository root. There is no frontend build or root package installation for production.

```sh
npm ci --prefix functions --ignore-scripts
npm test --prefix functions
npm audit --prefix functions --omit=dev
```

Run the full integration suite with a disposable demo project. It creates local test identities and records, checks Hosting rewrites and rule denials, and runs training and collection with a simulated gym response.

```sh
npx --yes firebase-tools@15.40.0 emulators:exec \
  --project demo-knot-launch --only auth,firestore,functions,hosting \
  'npm run test:emulator --prefix functions'
```

For interactive development, run `npx --yes firebase-tools@15.40.0 emulators:start --project demo-knot-launch --only auth,firestore,functions,hosting` and open [local Hosting](http://127.0.0.1:5000/). An empty emulator starts without observations. Scheduled jobs do not populate historical days automatically. Public feedback, analytics, and admin login are disabled in the browser outside the production origin. The integration suite exercises their server routes directly.

### Making changes safely

- For gym hours, edit [functions/schedule.js](functions/schedule.js), update the schedule version as needed, and copy it to [public/schedule.js](public/schedule.js). Test closure days, late openings, midnight, and daylight saving transitions. Review [academic.js](functions/academic.js) separately when UF publishes another calendar.
- For model changes, bump the model version when a saved fit or forecast is no longer comparable. Run a chronological replay and compare errors by horizon. Check the current estimate, range coverage, sparse days, and the fallback used before the next fit.
- For public fields, update the [response selectors](functions/public-data.js) and widget compatibility tests. For layout changes, exercise both narrow touch screens and keyboard navigation, including a closed date and a failed request.

## Preview, release, and operations

[GitHub Actions](.github/workflows/) runs the regression suite, dependency audit, syntax checks, and Firebase integration tests for pull requests to `main`. Eligible non-draft, same-repository owner pull requests also receive a temporary Firebase Hosting link. The preview is accessible to anyone with the URL and asks crawlers to skip it. It expires after seven days unless refreshed.

[The preview builder](scripts/build-preview.js) trains on completed **public** date responses and packages the fitted model with pure JavaScript modules. The browser combines that fit with the public status feed. A separate job publishes static files and exposes only the status and history rewrites. No private staff collection is copied into the preview. There are no admin, feedback, event, or scheduler deployments in this path. Run the builder only in a disposable checkout because it rewrites the local HTML and Hosting configuration.

**A push to `main` triggers production deployment.** Review the preview and checks before merging. The release job deploys Hosting and Functions to `theknotcapacity`, initializes a model when the stored version or schedule differs, then checks the public schedule and API. It does not deploy Firestore rules or configure IAM, TTL, authentication, or GitHub repository settings. See the [security and release checklist](SECURITY.md) for these separate controls.

The dashboard helps distinguish a failing collector from a stale model. Check the latest logged time, last source failure, model age, label count, and last scored day. If the release fit is unavailable, a new model version uses the weekly fallback until the next successful training run. If a release regresses, review a revert through the same workflow. Reverting application code leaves stored data in place.

The optional [schedule rebuild](functions/rebuild-holiday-data.js) recomputes derived data when the schedule version differs. It writes to the configured project and has a 450-day transaction guard. The manual [export workflow](.github/workflows/export-firestore.yml) encrypts the readings, current and weekly state, and summary before uploading a one-day artifact. This export covers occupancy history only. It cannot restore every collection. The separate backup-branch cleanup workflow runs on manual dispatch from `main`.
