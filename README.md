# Climb the Knot

I built Climb the Knot to decide whether to head to the gym now or wait for a quieter session. It tracks crowds at The Knot Climbing Gym in Gainesville, Florida, by saving the gym’s public count once a minute during opening hours. That history powers the crowd estimate, daily forecasts, and weekly heatmap.

[Open the live tracker](https://climbtheknot.live/) · [Install the iPhone widget](https://climbtheknot.live/widgets.html)

## Architecture

```mermaid
flowchart TD
    Feed["Gym’s public count"] --> Collector["Minute collector"]
    Collector --> Store["Firestore"]
    Store <--> Analysis["Nightly training and scoring"]
    Store --> Status["Status API"]
    Store --> History["History API"]
    Status --> Web["Web dashboard"]
    History --> Web
    Status --> Widget["Scriptable widget"]
```

| Layer | Implementation |
| --- | --- |
| Collection | A scheduled Node.js 22 function polls the [capacity feed](https://climbtheknot.com/api/capacity.json). Each successful poll updates the latest status, the day’s readings, and the weekly aggregates in one [Firestore transaction](functions/index.js). A minute ID guards against duplicate writes on retry. |
| Storage | `system/current` holds the latest reading and forecast, `days/YYYY-MM-DD` holds minute readings, and `system/weekly` holds weekday aggregates. Inferred recounts and saved forecasts have their own records for evaluation. |
| API | [Firebase Hosting](firebase.json) routes `GET /api/status` and `GET /api/history?date=YYYY-MM-DD` to Cloud Functions. The browser and widget use the status API. The dashboard uses the history API when you change dates. |
| Frontend | [HTML, CSS, and JavaScript](public/) render the dashboard and charts. The browser saves planner preferences locally. The [Scriptable widget](public/knot-widget.js) shows the latest available reported count. |

## Occupancy model

### Staff headcounts and the reported counter

The gym's public counter rises with check-ins and does not record departures. Downward corrections are staff headcounts. The tracker groups nearby downward steps into one recount and uses its final value as a training target. Upward staff corrections cannot be reliably distinguished from check-ins, so the model does not invent labels for them. Between recounts, the reported counter will generally overstate occupancy. [Recount detection](functions/recounts.js)

### Estimating the crowd now

The estimate anchors to each staff count and accounts for departures as time passes. A nightly fit learns how the fraction remaining changes with the time since a recount. It uses completed correction episodes, including corrections spread across small steps, and scales the adjustment to the current reported crowd. A quiet morning therefore does not inherit a fixed number of departures learned from a busy evening.

The rate minimizes historical absolute error using up to 60 completed days. It needs at least 20 correction intervals across three days. Training intervals span 10–240 minutes; live extrapolation is capped at 120 minutes. Without a same-day staff count or enough training evidence, the estimate uses the reported count. Interrupted feeds retain the separate historical/last-known fallback. The fitted rate is an aggregate correction model, not a measurement of individual visit duration. [Occupancy model](functions/occupancy-model.js)

### Forecasting later today

The forecast starts at estimated occupancy, separately from the reported-history line. Recent movement and a 15-minute historical profile describe the remaining day. The profile learns from staff headcounts, weights matching weekdays more strongly, and halves a day's weight every 28 days. Five- and ten-minute points make the near-term forecast easier to inspect. Zero at closing is a schedule assumption.

Today's chart defaults to the next two hours with 30 minutes of recent history. Full day remains available. Future-date charts use historical profiles; their ranges are separate from the calibrated live forecast. [Seasonal shape](functions/seasonal.js) · [Live forecast](functions/occupancy-model.js)

### Checking accuracy and calibrating ranges

The training backtest walks forward by completed day. At each later staff count it reconstructs what the model would have predicted 5, 10, 15, 30, 60, 120, 240 and 480 minutes earlier using only data available then. It compares the curve at the actual recount timestamp, not at an assumed evenly spaced recount time.

The live range uses the 80th percentile of absolute errors from the last 14 calendar days, requiring at least 25 comparisons across four days. Fresh recounts (within 15 minutes) and older recounts use separate error groups when supported; otherwise they share a pooled range. Unsupported horizons remain provisional or extrapolated. Lower observed error narrows a range; a higher sample count alone does not. Coverage is a target, not a guarantee.

Every quarter-hour, the backend also freezes the forecast curve and its range. Nightly scoring measures error and range coverage at later staff headcounts, separately by model version. Reported-count errors remain secondary diagnostics. The private dashboard shows staff-count errors and coverage. [Frozen scoring](functions/analytics.js) · [Validation results](docs/model-validation-2026-12-01.md)

## Local development

Use Node.js 22 and run these commands from the repository root.

```bash
npm ci --prefix functions
npm test --prefix functions
```

With the Firebase CLI installed, run the integration tests in the local emulators.

```bash
firebase emulators:exec --project demo-knot-launch --only auth,firestore,functions,hosting 'npm run test:emulator --prefix functions'
```

Climb the Knot is an independent project. The gym publishes the underlying count on its [official website](https://climbtheknot.com/).

### Holiday hours

The date-specific calendar in `functions/schedule.js` covers November 2026 through January 2027 in America/New_York. Its identical browser copy, `public/schedule.js`, drives the red closure notice and planning windows. Normal hours resume January 11, 2027. Only closed periods are excluded; observations during the shortened opening hours remain eligible.

Collection, historical averages, recount training, calibration, forecasts and recommendations use this calendar. Deployment runs an idempotent rebuild of saved weekly aggregates, daily summaries and the seasonal model from eligible raw observations. Raw history is preserved. Update both calendar copies together; the holiday regression tests enforce that they match.

### Usage measurement

Usage analytics start automatically on the live tracker and widget guide. They count browser visits, return visits, sessions and feature use through the private dashboard and GA4. Privacy & settings provides an opt-out; existing opt-outs remain in effect, including after clearing local planner settings. Previews do not send analytics.

Each page load has a separate view ID, so loading another page or refreshing can add a page view without adding another visitor or session. The backend rejects repeated events with the last recorded view ID in that session and retains its legacy per-session deduplication for older clients. Counts describe browsers, not identified people; disabled JavaScript, blockers, opt-outs and cleared storage affect coverage. No occupancy API requests are counted as website visits.
