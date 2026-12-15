# Climb the Knot launch review

December 14, 2026 · [Review on GitHub](https://github.com/NolanHasting/the-knot-capacity/pull/35)

## What the comparison shows

We replayed 30,268 public readings from November 10 through December 13, 2026. There were 33 dates with readings, including a partial first day, and 373 grouped targets under the previous labeling method. The public API did not supply independent staff-entered counts. The following measurements describe errors at inferred corrections. A busy hour with several corrections contributes more observations than a quiet hour with none.

Each day’s fit and interval widths use only earlier dates. The evaluation starts at the last scan available at or before the issue time, with a two-minute tolerance. It compares with the ending count of a later recount. The most recent seven dates, December 7–13, include finals and the first weekend of winter break. These figures come from a chronological replay with daily retraining. Live performance will be scored separately after deployment.

| Lead time | Matches | Hold reported count | Prior model v4 | Proposed v5 | Bias v5 | Range coverage |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 15 min | 61 | 19.46 | 17.54 | 6.21 | −1.33 | 90% |
| 30 min | 62 | 18.92 | 16.55 | 6.98 | −0.92 | 90% |
| 1 hour | 61 | 20.21 | 16.26 | 7.90 | −0.23 | 85% |
| 2 hours | 61 | 18.11 | 15.89 | 11.48 | −0.30 | 89% |
| 4 hours | 55 | 19.82 | 19.05 | 13.29 | +0.13 | 76% |
| 8 hours | 38 | 21.71 | 14.47 | 14.71 | −1.50 | 68% |

The three model columns give mean absolute error in people. Bias is prediction minus the previous replay target. The one-hour error was 51% lower. In the earlier replay period v5 also improved one-hour error from 15.68 to 9.34. Eight-hour error improved in the earlier period but worsened on the last seven days. Eight-hour ranges missed more often than the 80% target. Avoid a guaranteed accuracy or coverage claim. Staff entries are the strongest test of true occupancy, especially on quiet mornings and days with missing upward corrections.

The partial December 14 readings were excluded. No January 2027 outcomes exist in this sample. The student return is modeled from term-time history, with a transition from January 4 to 10. Review the first two teaching weeks, especially the weekday evening peak. Compare staff-only bias, sample counts, error and coverage by lead time. Reassess long-range width from those results before narrowing the band.

### Reproduce the replay

Use Node.js 22. Save the public JSON returned by `/api/history?date=YYYY-MM-DD` for each date as `YYYY-MM-DD.json` in a directory outside the repository. The API makes 120 days available. The following commands use a local copy of the previous code for comparison.

```sh
previous=$(mktemp -d)
git archive c3325c8f56970e653acdb9e69da305f5f086cde2 functions | tar -x -C "$previous"
node scripts/replay.js /path/to/history "$previous/functions" 2026-12-14
```

## Product review

The earlier interface repeated the same heavy outline on the count, four summary boxes and the timeline. On a phone a visitor had to scroll through all five boxes to find the graph. The largest usability risk was the ambiguity between reported, inferred and predicted counts.

- The reported count now stays beside the estimate and latest staff recount, with a short explanation. The chart uses the full scheduled day. Its live line, dashed forecast and shaded range share an axis. Keyboard, touch and mouse users can inspect individual times.
- The planner shares the selected date with the chart. Selecting a session highlights its full span. An above-limit fallback is labeled. Weekly averages show numeric values, sample support on selection and different markings for closed and missing cells.
- The display keeps the original climbing mark, dark background and green status cue. A contour pattern, simpler borders, stronger type hierarchy and a shared widget guide give the tracker a more consistent identity.
- The page title, visible answers, canonical URL, social card and structured data describe an independent Gainesville tracker. A static link preview avoids advertising a stale number. Search visibility and user comprehension still need real post-launch measurement.

## Preview and rollout

The PR workflow uses a temporary Firebase Hosting channel. Its build fits the candidate from the public history once per preview build. It uses the existing read-only status API and runs v5 in the browser on each fresh count. It cannot read private staff entries. Analytics, administrator access and feedback submission stay off on the preview. The preview response requests no indexing. A fresh GitHub build updates the test link and its training cutoff.

The production workflow is separate and runs on a merge to main. No production merge is part of this review. After approval, a deployment will use fallback forecasts until the first successful 4:20 AM Eastern training run. The private dashboard shows the training timestamp, model version and headcount support. Confirm a fresh count, a v5 forecast, the next scheduled close and the next morning’s scores before promoting forecast accuracy in campaign copy.

## Campaign links

These example URLs are for the approved release. The dashboard groups new sessions by an allowlisted source. A later page view in the same session does not create another session. Usage analytics retain existing opt-outs.

| Placement | URL |
| --- | --- |
| Instagram | [Story or bio](https://climbtheknot.live/?utm_source=instagram&utm_medium=social&utm_campaign=launch) |
| Printed QR | [Gym flyer](https://climbtheknot.live/?utm_source=qr&utm_medium=print&utm_campaign=launch) |
| Email | [Launch email](https://climbtheknot.live/?utm_source=email&utm_medium=email&utm_campaign=launch) |
| Group post | [Facebook](https://climbtheknot.live/?utm_source=facebook&utm_medium=social&utm_campaign=launch) |

Suggested copy

> Heading to The Knot? Check the latest count, see how the evening looks and find a quieter time to climb. Built for Gainesville climbers. Independent of the gym.

[Official gym schedule](https://climbtheknot.com/closures/) · [UF academic calendar](https://catalog.ufl.edu/UGRD/dates-deadlines/2026-2027/)

The prior backtest figures above are historical only. The updated review branch treats each valid within-session raw feed decrease as a confirmed staff recount and gives direct observations the same weight. See the latest replay output before quoting new accuracy.
