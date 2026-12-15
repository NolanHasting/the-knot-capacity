# Occupancy forecast evaluation

**December 15, 2026** · [Project architecture](../README.md#architecture) · [Security and release checks](../SECURITY.md)

## What the data supports

The candidate improved short-term estimates of occupancy at recount times. In the December 8–14 replay, the one-hour mean absolute error fell from 15.80 to 9.55 people over 83 comparisons. The eight-hour forecast was less accurate than the earlier model in that week. Treat the far end of the curve as a rough guide.

The input consisted of 31,165 reported counts on 34 dates containing observations between November 10 and December 14. The public data yielded 504 qualifying counter decreases. No administrator-entered headcounts were in this dataset. The project interprets a valid drop as a staff correction and scores against its ending count. The public endpoint does not independently verify that assumption.

## Method

[The replay](../scripts/replay.js) compares the production implementation at [c3325c8](https://github.com/NolanHasting/the-knot-capacity/commit/c3325c8f56970e653acdb9e69da305f5f086cde2) (`recount-seasonal-v4`) with `recount-seasonal-v7`. It refits from prior dates for each evaluation day. For each target it selects the latest report available at the requested lead time, rejecting a report more than two minutes too old. Both models see the same origin count. “Carry forward” simply keeps that count unchanged.

The final seven dates are a recent comparison window. They were inspected during development, so they are not an untouched test set. Minute readings are correlated, the same recount may be evaluated at several horizons, and a correction is more likely when the counter has drifted. Results apply to this replay. January behavior still needs observation.

## December 8–14

Errors and bias are in people. MAE is mean absolute error. Positive bias indicates overprediction. Coverage is the share of recounts inside the candidate’s estimated range using the calibration available before each day.

| Lead time | Pairs | Carry forward MAE | v4 MAE | v7 MAE | v7 bias | v7 coverage |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 15 minutes | 84 | 20.02 | 17.46 | 7.70 | −0.20 | 88.1% |
| 30 minutes | 84 | 19.88 | 17.01 | 8.56 | +0.96 | 88.1% |
| 1 hour | 83 | 19.95 | 15.80 | 9.55 | +0.57 | 89.2% |
| 2 hours | 82 | 17.59 | 15.23 | 12.66 | +0.05 | 89.0% |
| 4 hours | 75 | 19.24 | 17.25 | 14.77 | +0.40 | 80.0% |
| 8 hours | 52 | 21.73 | 15.08 | 16.42 | 0.00 | 80.8% |

The current estimate immediately before a recount had an MAE of 9.04 people. The calendar profile with no same-day observations had an MAE of 13.14 people. Both were scored at 84 recounts. The latter simulates the next day. It does not validate the full 30-day date picker.

## Earlier eligible dates through December 7

| Lead time | Pairs | v4 MAE | v7 MAE | v7 coverage |
| --- | ---: | ---: | ---: | ---: |
| 15 minutes | 374 | 15.12 | 9.21 | 78.3% |
| 30 minutes | 374 | 14.65 | 10.33 | 81.3% |
| 1 hour | 373 | 15.76 | 11.65 | 82.0% |
| 2 hours | 364 | 18.09 | 14.71 | 84.3% |
| 4 hours | 334 | 19.85 | 15.40 | 84.1% |
| 8 hours | 247 | 20.53 | 16.16 | 84.2% |

The direction of the eight-hour result changed between windows. Review the next complete weeks of saved forecasts before making long-range accuracy claims. Also compare coverage before and after students return. A target of about 80% means repeated coverage near 89% may indicate conservative short-term ranges.

## Reproducing the comparison

Use a trusted checkout of the earlier version. The replay loads the earlier implementation as code. From the repository root, create a temporary directory and save one public history response per date outside the repository.

```sh
work="$(mktemp -d)"
mkdir -p "$work/history"
git archive c3325c8f56970e653acdb9e69da305f5f086cde2 functions | tar -x -C "$work"
node --input-type=module - "$work/history" <<'JS'
import {writeFile} from 'node:fs/promises';
const out = process.argv[2];
for (let t=Date.parse('2026-11-10T12:00Z'); t<Date.parse('2026-12-15T12:00Z'); t+=86400000) {
  const date = new Date(t).toISOString().slice(0,10);
  const response = await fetch('https://climbtheknot.live/api/history?date='+date);
  if (!response.ok) throw Error(date+' HTTP '+response.status);
  const day = await response.json();
  if (day.date !== date || !Array.isArray(day.points)) throw Error('Invalid day '+date);
  await writeFile(out+'/'+date+'.json',JSON.stringify({date,points:day.points}));
}
JS
node scripts/replay.js "$work/history" "$work/functions" 2026-12-15
```

The final date is exclusive. The public endpoint serves only the previous 120 days. After that, use archived daily observations with the same structure. A shallow Git checkout may lack the baseline commit. Historical corrections and changes to schedule filtering can affect reproducibility.

## Campaign review

Use the PR’s temporary Hosting link to try a normal day, a shortened day, a holiday closure, and the return to normal January hours. Check that the reported count remains distinct from the estimate and that the planner honors session length. The preview turns off member submissions and usage tracking.

For production campaign attribution the tracker recognizes `utm_source=instagram`, `facebook`, `reddit`, `email`, `qr`, `print`, `share`, `installed`, and `social`. A session records its incoming channel when it starts. The timestamped share image represents a snapshot. Link back to the tracker for the current value.
