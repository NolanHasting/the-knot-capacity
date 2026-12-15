'use strict';
// UF Gainesville 2026–27 calendar. Unknown dates receive the regular profile.
// https://catalog.ufl.edu/UGRD/dates-deadlines/2026-2027/
function period(day) {
  if (day === '2026-11-11' || (day >= '2026-11-23' && day <= '2026-11-28')) return 'break';
  if (day >= '2026-12-03' && day <= '2026-12-11') return 'exams';
  if (day >= '2026-12-12' && day <= '2027-01-10') return 'break';
  if (day === '2027-01-18' || (day >= '2027-03-13' && day <= '2027-03-20')) return 'break';
  return 'term';
}

// Use both pools when students are moving back. This interpolates between
// observed profiles, without assuming a percentage gain in January.
function termShare(day) {
  if (day >= '2027-01-04' && day <= '2027-01-10') return (Number(day.slice(-2)) - 3) / 8;
  return period(day) === 'term' ? 1 : 0;
}
module.exports = {period, termShare};
