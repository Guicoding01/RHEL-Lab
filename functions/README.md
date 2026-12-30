# Firebase Functions setup

The static page cannot protect ranking writes by itself. The callable functions
recalculate every answer against a generated server-side copy of the validated
question bank and are the only allowed writers to the public ranking.
Each account also has server-side question history, so a question cannot be
submitted again for ranking under another topic or in a later round.

## Provisioning accounts

1. Enable **Email/Password** in Firebase Authentication and create user accounts
   in the Firebase Console. The page has login only; it does not expose signup.
2. In Firestore, add an enabled document for each permitted account:
   `artifacts/rhel9-lab-ranking-limpo-20261223/private/data/allowedUsers/{UID}`
   with the field `enabled: true`. Obtain the UID from Firebase Authentication.
3. Keep account provisioning and allowlist writes restricted to administrators.

## Deployment

Install the Firebase CLI and authenticate as a project administrator. Deploy
to the same Firebase project configured in `index.html` (`linux-lab-eb1d8`):

```text
npm --prefix functions install
npm --prefix functions test
firebase deploy --project linux-lab-eb1d8 --only firestore:rules,functions
```

For automatic deployment, the `Deploy Firebase backend` GitHub Actions workflow
runs on pushes to `main` that change the Functions, Firestore rules, Firebase
configuration, question bank source, or workflow itself. It can also be started
manually from the Actions tab. Before using it:

1. Upgrade project `linux-lab-eb1d8` to the Blaze plan and enable billing.
   Cloud Functions deployment requires Cloud Build; GitHub Actions does not
   bypass this Firebase requirement.
2. Create a Google Cloud service account with permission to deploy Firebase
   Functions and Firestore rules, and create a JSON key for it.
3. Add that JSON key as the repository Actions secret
   `FIREBASE_SERVICE_ACCOUNT` (Settings > Secrets and variables > Actions).
   Do not commit the key to the repository.

The workflow installs dependencies and runs the Functions tests before
deploying. The deploy pre-hook generates `functions/question-bank.generated.json`
directly from `index.html`; that generated file is not committed. Deploy the
updated `index.html` to GitHub Pages only after the functions and rules are
deployed. Until the new Firestore rules are active, old client versions may
still be able to write unvalidated ranking records.

The GitHub Pages workflow deploys only the static site. Both callable functions
already enable CORS. If the browser reports a CORS preflight error, check the
function URL directly: a `404` means the function is not deployed under that
name, project, and region, so changing CORS headers in the page will not fix it.
After the backend workflow succeeds, confirm `authorizeAccount` exists in
project `linux-lab-eb1d8` in region `us-central1` before retrying the page.

The client can still display locally imported records, but neither imports nor
local data can create or modify a public ranking entry. Public ranking records
are written only by `submitSession`, which ignores client-provided scores,
status, expected commands, and user names. Older public records are not marked
as server-validated and therefore remain visible in history but no longer
contribute to the ranking.
