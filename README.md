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
| API | [Firebase Hosting](firebase.json) routes `GET /api/status` and `GET /api/history?date=YYYY-MM-DD` to Cloud Functions. Widgets keep using the status API. The site polls `/api/live`, loads `/api/chart` when today’s timeline is in view and refreshes `/api/weekly` independently. The planner uses the same date response as the chart. |
| Frontend | [HTML, CSS, and JavaScript](public/) render the dashboard and charts. The browser saves planner preferences locally. The [Scriptable widget](public/knot-widget.js) shows the latest available reported count. |

## Occupancy model

The latest **reported count** comes directly from the gym. Check-ins raise the total, and the feed provides no individual checkout records. **Estimated inside** accounts for likely departures. A correction in the feed can change both numbers.

- [Recount detection](functions/recounts.js) groups nearby downward steps. The final count is the likely headcount. A rise could be an arrival or an upward correction.
- [Training](functions/seasonal.js) joins up to 90 completed Eastern dates from `days` and `staffHeadcounts`. A staff entry replaces inferred labels within 7½ minutes, including upward corrections. Verified observations receive four times the weight of comparable inferred counts in the daily profiles and regression. A day contributes at most one value per quarter-hour slot. Member feedback stays separate.
- [UF seasonality](functions/academic.js) separates class days, reading days and exams, and breaks. It progressively mixes term and break profiles on January 4–10. Regular classes resume January 11. The size of the January increase comes from the difference in the two learned profiles and will change as new counts arrive. Revisit the dates each academic year using the [UF calendar](https://catalog.ufl.edu/UGRD/dates-deadlines/2026-2027/).
- Live estimates combine the time since a correction, increases over the last 30 and 90 minutes, the most recent headcount, the current counter and the expected crowd for that time. A recent signed-in staff entry can correct the estimate in either direction. Backdated entries never become live inputs before the time they were entered.
- For each horizon, ridge regression learns adjustments to the historical curve with a decaying live offset. The chart begins at the observed count and reaches zero at scheduled closing. The planner excludes the last hour to avoid suggesting an artificial dip. A future date uses its own weekday, academic period and gym schedule.
- Forecast ranges use the 80th percentile of absolute errors in day-by-day replay when there are at least 25 outcomes on four dates at a horizon. They use only staff labels once those meet the same threshold. Before then, they use pooled recounts or a provisional fallback. Ranges between measured horizons are interpolated. Beyond eight hours the width is extrapolated.
- [Daily scoring](functions/analytics.js) compares saved forecasts with later source readings, inferred recounts and staff headcounts in separate columns. The private dashboard shows the numbers of labels, errors, coverage and model health.

### Launch review, December 14, 2026

The [review notes](docs/launch-review.md) include the replay, evidence limits, preview workflow and suggested campaign links.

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

Collection, historical averages, recount training, calibration, forecasts and recommendations use this calendar. For a future hours change, update both calendar copies together and keep the aggregate version. The holiday tests enforce parity. For a retroactive correction, use the deployment workflow’s explicit historical rebuild option. The rebuild preserves raw observations.

### Usage measurement

Usage analytics start automatically on the live tracker and widget guide. They count browser visits, return visits, sessions and feature use through the private dashboard and GA4. Privacy & settings provides an opt-out; existing opt-outs remain in effect, including after clearing local planner settings. Previews do not send analytics.

Each page load has a separate view ID, so loading another page or refreshing can add a page view without adding another visitor or session. The backend rejects repeated events with the last recorded view ID in that session and retains its legacy per-session deduplication for older clients. Counts describe browsers, not identified people; disabled JavaScript, blockers, opt-outs and cleared storage affect coverage. No occupancy API requests are counted as website visits.
