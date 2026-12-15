# Security and release checklist

The public tracker serves aggregate gym occupancy. Its administration, contact details, analytics records, and Firebase service identities are private. A preview link can be shared publicly. Keep credentials, exports, member feedback, and private headcount records out of preview artifacts, issues, and pull requests.

## Reporting a problem

Use **Report a vulnerability** on the [repository security page](https://github.com/NolanHasting/the-knot-capacity/security) when available. If the option is missing, contact the maintainer privately. Include the affected page or component, time, expected behavior, and a redacted example. Please avoid publishing account details or testing against live member data.

## GitHub

- Review [Dependabot](https://github.com/NolanHasting/the-knot-capacity/security/dependabot), [code scanning](https://github.com/NolanHasting/the-knot-capacity/security/code-scanning), and [secret scanning](https://github.com/NolanHasting/the-knot-capacity/security/secret-scanning) with an authorized account. Verify the dependency graph, security updates, secret scanning, push protection, and code scanning settings. An empty npm audit alone cannot establish the state of those dashboards.
- Protect [`main`](https://github.com/NolanHasting/the-knot-capacity/settings/rules) with a pull request requirement, the model workflow’s `test` check, and restrictions on force pushes and deletion. Choose reviewer requirements that the maintainer team can satisfy. Review who can bypass them. Merging to `main` starts a production deploy.
- [Dependabot configuration](.github/dependabot.yml) requests weekly npm and GitHub Actions updates once present on the default branch. Review and test updates before merging. Actions are pinned to commit hashes. Check their upstream release tags when updating pins.
- Inspect any changes to [workflows](.github/workflows/) and [preview generation](scripts/build-preview.js) before trusting them with deployment permissions. The preview build runs separately from the publishing job. That separation cannot protect against an authorized contributor changing the workflow itself. Limit repository write access and protect workflow changes.
- Keep `FIREBASE_SERVICE_ACCOUNT_THEKNOTCAPACITY` and `EXPORT_ENCRYPTION_PASSWORD` in Actions secrets. The configured workflows reference the same Firebase identity for Hosting, deployment, and export. Prefer separate least-privilege identities for these jobs when infrastructure access allows. Keep the export password independent of the service credential. Only the encrypted archive should be uploaded.

## Firebase and Google Cloud

1. Compare the active Firestore rules with [firestore.rules](firestore.rules). The repository denies direct client reads and writes, including those of authenticated browser users. Rules require a separate reviewed deployment. The [Admin SDK uses IAM](https://firebase.google.com/docs/firestore/security/rules-conditions) and bypasses client rules. Check runtime permissions, service-account impersonation, and who may assign custom claims.
2. Verify the web app’s authorized domains, API restrictions, and email/password sign-in configuration. Grant the Boolean `admin` claim only from trusted administrative tooling. Revoke sessions when removing privileged access. Use the local Auth emulator for permission tests.
3. Inspect retention for `productVisitors` (90 days), `productSessions` (7 days), `productEventLimits` and `feedbackLimits` (2 days). The application writes expiry timestamps. Verify an active TTL policy on `expiresAt` for each collection group. Review feedback, reply contacts, aggregates, logs, and backups separately.
4. Review Function invokers and scheduled jobs. The public APIs require public invocation. Admin data still requires a verified, unrevoked token with the administrator claim. Keep scheduled collection, scoring, and training restricted to their scheduler identities.
5. Monitor rejected writes, unusual traffic, read volume, and billing alerts. The feedback handler permits up to 200 accepted submissions per Eastern day with a ten-minute per-token cooldown within each day. Product events are capped at 100 per visitor per day and 20,000 per day globally. These caps limit accepted writes. They cannot prevent all requests, reads, abuse, or costs.

## Before and after release

Use the [local tests](README.md#development), review the Firebase channel, and confirm the required GitHub checks against the exact candidate commit. Verify the dashboard and widget separately. The channel shares public source data while the local emulators test backend permissions. A successful preview says nothing about whether production IAM and rules match the repository.

After an approved release, check Hosting headers, scheduled jobs, live freshness, model version, and the first complete scoring run. If a credential is exposed, revoke or rotate it immediately, review its access logs, replace the secret in affected services, and verify the replacement. Deleting a file or reverting a commit does not invalidate a credential.
