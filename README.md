# Servon Manager (mobile app for office staff)

Expo SDK 57 / Expo Router app for **admins, coordinators and accountants**. It talks to the same Laravel API as the web app and the technician app (`service-crm-backend`, `/api/v1`), with a Sanctum token from `POST /auth/token` (`app: "manager"`).

Servon Manager is a **plan add-on**: a company can use it only when its subscription plan has the `manager_app` feature (Super admin → Plans → Manager App). If the plan loses it, open sessions are signed out with a message. Technicians are sent to the Servon Technician app.

## What it does

| Tab | Features |
| --- | --- |
| **Home** | **Punch in / out** (on duty since, the company’s geofence rule and shift), needs-attention list (overdue, unassigned, approvals waiting, low stock), job status tiles, last 14 days logged vs completed, collections this month by method, outstanding and credit, technician leaderboard |
| **Jobs** | Active / Today / Overdue / Unassigned / by status (including part pending and cancel requests), search, filter by technician, infinite scroll, **New job** button |
| **Job** | **Decide a technician’s cancel request or request to go back to a pending job**, customer call / WhatsApp / map, ask the customer to share their location, complaint and product, **assign / reassign / auto-assign**, **reschedule**, **cancel**, **follow-up call**, visits with parts, **photos** (full screen), **voice notes** (play), **signature**, invoice, feedback, history |
| **New job** | Find a customer (or add one), product, complaint type and summary, priority, visit time (quick chips or date + time picker), service location from PIN code, technician or auto-assign |
| **Approvals** | **Job requests** (technicians asking to cancel a job or go back to one left pending: approve or reject with a reason), **expense claims** with the receipt photo (approve – choose how own-money claims were paid back – or reject with a reason), **leave** requests, **cash close** verification and deposits. Each role sees only the queues it can act on; the tab shows how many are waiting |
| **Money** | Invoices due / all / paid / on credit / walk-in with totals, search; invoice detail with **record payment**, share pay link, send reminder, PDF |
| **More** | **My attendance & leave** (punch, month calendar, leave balances, apply / cancel leave, payslip PDFs), customers (search, history, start a job), stock (low stock), team today (attendance, on duty, last punch location, call), notifications, push test, sign out |

What a role sees follows the same abilities as the API (`abilities` in the profile): e.g. an accountant has no Assign button and no leave queue; a coordinator has no cash or expense approvals.

### Push notifications to office staff

- New service request raised by a customer on the portal (admin, coordinator)
- Cash close submitted by a technician, with the shortfall if any (admin, accountant)
- Expense claim submitted (admin, accountant)
- Leave request (admin, coordinator)
- Low stock (admin, accountant)
- 9:30 am summary of overdue and unassigned jobs (admin, coordinator) – needs the scheduler (`php artisan schedule:run` every minute from cron)

Tapping a notification opens the job, cash close or approval queue it is about.

## Run it in development

```bash
npm install
cp .env.example .env.local    # EXPO_PUBLIC_API_URL = your computer's LAN IP
npx expo start
```

Demo login (after the backend's `DemoSeeder`, with `manager_app` switched on for the demo plan): `admin@demo.test` / `Demo@12345`.

## Push (Firebase)

Servon Manager has its own Firebase project (`test-9a9ed`, Android app `com.servon.manager`). Put its **google-services.json** in this folder (gitignored) and rebuild. On the API server, upload that project's service-account key and set `FCM_MANAGER_CREDENTIALS=/path/to/fcm-manager.json` (the backend records which app registered each phone and sends Manager notifications with that key; without it, it falls back to the technician key `FCM_CREDENTIALS`, which only works if both apps share one project). Without google-services.json the app works; push just isn't available.

## Checks

```bash
npm run typecheck
npx expo export --platform android   # bundles the JS, catches Metro errors
```

## Build the APK on this PC

Same tools and steps as the technician app (see its README): JDK 17 `D:\tools\jdk17`, Android SDK `D:\tools\android-sdk`, local Gradle zip, `subst S: D:\service-crm` for Windows' path limit, release keystore `credentials/servon-release.jks` with passwords from `%USERPROFILE%\.gradle\gradle.properties`.

```bash
export JAVA_HOME=/d/tools/jdk17 ANDROID_HOME=D:/tools/android-sdk NODE_ENV=production
export EXPO_PUBLIC_API_URL=https://service-crm.peoplenex.online
npx expo prebuild --platform android --clean
echo "sdk.dir=D:/tools/android-sdk" > android/local.properties
# android/gradle/wrapper/gradle-wrapper.properties → distributionUrl=file\:///D\:/tools/gradle-9.3.1-bin.zip
subst S: 'D:\service-crm'
cd /s/service-crm-manager/android && ./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a,armeabi-v7a
```

## Versioning

`1.2.0` (versionCode 4). The API can ask for an update by returning `min_manager_version` from `GET /api/v1/version`. Bump `version` and `versionCode` for every new APK.

## Build on expo.dev (EAS) and over-the-air updates (since 1.1.1)

EAS project: [@sysnac/servon-manager](https://expo.dev/accounts/sysnac/projects/servon-manager). Build the APK in the cloud with:

```bash
npx eas-cli@latest build -p android --profile preview
```

EAS builds are signed with the **same local keystore** as the APKs built on this PC (`credentialsSource: "local"` in `eas.json`), so the two install over each other. That needs `credentials.json` (gitignored, keystore path and passwords) in this folder.

APKs built on EAS include `expo-updates`. They check the channel for their build profile (`preview` for the APK) at launch, download the update in the background and run it on the next launch. JS-only changes (screens, logic, text) go out without a new APK:

```bash
npx eas-cli@latest update --channel preview --environment preview --platform android --input-dir .expo/eas-update --message "What changed"
```

Publish from an up-to-date `main`. Two things this command guards against:

- **The server address.** `eas update` builds the bundle on this PC, so without `--environment preview` it would take `EXPO_PUBLIC_API_URL` from `.env.local` (a LAN address) and every phone would stop reaching the server. The `preview` environment on expo.dev sets the live address (`https://service-crm.peoplenex.online`) and wins over `.env.local`.
- **`dist/`.** `eas update` empties its output folder before bundling, and the default is `dist/`, where the APKs are kept. `--input-dir .expo/eas-update` bundles into the (gitignored) `.expo/` cache instead.

`runtimeVersion` uses the `appVersion` policy: an update reaches only APKs with the same `version`. So **don't bump `version` for an OTA update**. Bump it (and `versionCode`) and build a new APK for native changes: a new native library, permissions or other native settings in `app.json`, or an Expo SDK upgrade.

## Layout

```
src/app/            screens (Expo Router)
  (app)/(tabs)/     Home, Jobs, Approvals, Money, More
  (app)/job/        job detail, new job
  (app)/invoice/    invoice detail
  (app)/cash/       cash close detail (verify, deposit)
  (app)/customers, customer/[id], stock, team, notifications
src/components/     UI kit (shared with the technician app), pickers, photo viewer, voice note player, job card
src/lib/            API client, auth (plan-aware), push, approvals counts, formatting, types
```

Shared code (`components/ui.tsx`, `Text.tsx`, `theme.ts`, `toast.tsx`, `lib/api.ts`, `format.ts`, `push.ts`, `queryCache.ts`) is copied from `service-crm-mobile`; fix bugs in both.
