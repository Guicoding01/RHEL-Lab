# Firebase Spark configuration

The page keeps Firebase Email/Password authentication and writes shared
sessions directly to Firestore. The current browser flow does not call Cloud
Functions, so the Firebase Spark plan is sufficient and function preflight/CORS
requests are no longer made.

## Authentication

Enable **Email/Password** in Firebase Authentication and create the accounts
that should be able to use the lab. The page does not expose account signup.
Any account authenticated with Email/Password in this Firebase project can
access the lab; a separate Firestore allowlist is not required.

## Firestore rules

Publish the rules in `firestore.rules` in Firebase Console > Firestore Database
> Rules, or with the Firebase CLI:

```text
firebase deploy --project linux-lab-eb1d8 --only firestore:rules
```

The `Deploy Firestore rules (Firebase Spark)` GitHub Actions workflow also
publishes only these rules when `firestore.rules` changes. Configure the
repository Actions secret `FIREBASE_SERVICE_ACCOUNT` with a Google Cloud
service-account JSON key that has permission to deploy Firestore rules.
Deploying rules does not deploy Cloud Functions or require enabling Cloud
Build. The GitHub Pages workflow only deploys the static page. The page also
provides a **Copiar regras** button with the matching rules snippet.

Authenticated Email/Password accounts can create their own session records.
The client marks these records as not server-validated, and the rules prevent
clients from claiming server validation or changing/deleting existing records.
Since the browser submits the answers and scores, a determined user can still
forge ranking data. Server-side score validation would require hosting a
backend; Firebase Cloud Functions require the Blaze plan.

The `functions/` directory contains the earlier server-validation
implementation. It is not used by the current Spark-compatible page.
