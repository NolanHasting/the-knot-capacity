# Staff occupancy model validation

Model: `staff-occupancy-v5`. Data: 18,354 public observations on 20 days, November 10–30, 2026; 226 grouped staff recounts. Thanksgiving is excluded. November 10 is partial.

The evaluation below covers the latest six open days, November 24–30. Each day's model and range use only earlier completed days. For each staff count and horizon, the forecast origin is the latest recorded observation at or before the requested origin, within two minutes. Features use only observations through that origin, and both the prediction and range are interpolated to the actual staff-count timestamp. The old-model comparator is v4 starting at the reported count, using the same seasonal profile and trend.

| Horizon | Outcomes | v4 mean absolute error | v5 mean absolute error | v5 range coverage |
| --- | ---: | ---: | ---: | ---: |
| 5 minutes | 68 | 14.86 | 7.12 | 83.82% |
| 10 minutes | 68 | 13.87 | 6.90 | 86.76% |
| 15 minutes | 68 | 13.98 | 6.83 | 88.24% |
| 30 minutes | 68 | 13.70 | 7.26 | 86.76% |
| 60 minutes | 68 | 12.63 | 8.41 | 86.76% |
| 120 minutes | 67 | 13.91 | 11.75 | 89.55% |
| 240 minutes | 59 | 18.34 | 15.86 | 84.75% |
| 480 minutes | 39 | 22.48 | 19.32 | 79.49% |

Errors are in people. Ranges target 80% coverage; clipping at zero and conservative quantiles can produce higher realized coverage. At long horizons the sample is smaller. The same staff counts appear across horizons, so these are not independent experiments.

A separate current-estimate replay checked the point immediately before each correction episode against the final staff count. Across 56 eligible recent correction intervals (10–240 minutes after a prior count), mean absolute error fell from 10.14 people for the old fixed-rate estimate to 6.75 for the crowd-scaled estimate. Across all 157 eligible evaluation intervals it fell from 11.69 to 8.08.

These are retrospective evaluations used during development, not untouched prospective trial results. The model was selected after inspecting this dataset. Staff recounts provide endpoint truth; accuracy at every minute between recounts remains unobserved. Upward staff corrections cannot be separated from check-ins. The new frozen prediction and coverage scores provide the prospective check after deployment.

Future tuning should use additional completed days and rolling day-based comparisons. Do not narrow ranges solely for presentation, count forced closing zeros as successful headcount predictions, or optimize against the inflated check-in counter at the expense of staff-headcount accuracy.
