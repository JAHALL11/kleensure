# KLEENSURE — No-NPM Frontend Package

This variant is prepared for direct browser module loading through Google's Firebase CDN. It does not require `npm install`, Vite, or `node_modules` for local frontend testing.

## Run locally on Windows

The easiest option is to double-click `START-KLEENSURE.bat`. It starts Python's built-in HTTP server on port 5500 and opens the login page. Python is already available in many developer environments; if it is not installed, use the VS Code Live Server extension instead.

Login URL: `http://localhost:5500/auth/auth-login.html`

Do not open HTML pages using `file://`. Use an HTTP server so the browser can load ES modules.

## Firebase configuration

The supplied Firebase Web App configuration is already in `assets/js/app-firebase.js`. The application loads Firebase JS SDK 12.6.0 modules from `https://www.gstatic.com/firebasejs/12.6.0/`.

Enable Email/Password Authentication, create Firestore, publish `firestore.rules`, and create the first Admin Auth user and matching `users/{uid}` profile as described in the account setup instructions.

## Hosting

For the frontend, deploy as a static site with no build step. In Cloudflare Pages, use a no-build deployment and the project root as the asset directory (or upload the static files directly). The Firebase SDK requires internet access in the browser.

The Cloudflare Worker is separate in `worker/src/index.js`; it uses Web Crypto for Firebase ID-token verification and has no third-party runtime dependency. Deploy it through the Cloudflare dashboard or Wrangler. Firebase Firestore remains the app's primary data service.

## Notes

- Firebase client configuration is not a secret. Never put service-account private keys in browser code.
- Keep Firestore Security Rules published and test each role's access.
- The Worker is optional for the current browser-to-Firebase frontend routes; use it when calling the Worker API.


## KLEENSURE visual identity

- Brand emblem: `assets/images/kleensure-logo.png`
- The logo is used on the sign-in page, role portal sidebar, and browser favicon.
- The sign-in screen includes a CSS cleaning scene, floating soap bubbles, a glass-wipe animation, and an animated cleaning progress overlay during Firebase sign-in.
- This is the no-npm frontend build: use the included `START-KLEENSURE.bat` or VS Code Live Server. Firebase SDK modules are loaded from Google's CDN, so internet access is required.


## Official logo and login animation

The saved KLEENSURE Cleaning Services wordmark is used at `assets/images/kleensure-logo.png`. It includes the vacuum cleaner integrated into the K, blue wordmark, cyan swoosh, sparkle accents and CLEANING SERVICES subtitle. The login screen includes the cleaning/squeegee animation and animated sign-in progress overlay.

## Official branding

The original KLEENSURE Cleaning Services wordmark (with the vacuum cleaner integrated into the K) is installed at `assets/images/kleensure-logo.png` and optimized for in-app display at `assets/images/kleensure-logo.webp`. It is used on the login screen, cleaning-progress overlay, shared Admin/Office/Leadman/Client sidebars, and browser favicon. The login page retains the animated window-cleaning scene, squeegee, soap bubbles, sparkles, and sign-in cleaning progress overlay.


## Field team update (Crew + streamlined equipment)

- Admin can create Office, Leadman and Crew accounts.
- Office/Admin can schedule a Leadman with one or more Crew members for a site. The assignment contains date/time, client contact, site description, scope, access/safety notes and checklist.
- Leadman and Crew see clickable site briefing cards. Crew can submit field reports and use messages/notifications but cannot borrow or return inventory.
- Leadmen select equipment/material cards, set quantities, and send requests without entering a site. Office/Admin approves requests.
- Return requests are limited to the approved items currently outstanding on the Leadman's account; only quantities are entered.
- Admin/Office can upload inventory photos to Firebase Storage (5 MB max). `storage.rules` allows inventory image writes only to Admin/Office.
- `firestore.rules` now includes Crew access and role restrictions. Deploy both Firestore and Storage rules before testing the new workflows.
- Location consent is remembered in the user's profile, but browser geolocation permission remains controlled by the browser/user. Location sharing only runs while on duty and this app page remains open.

Deploy Firebase rules with the Firebase CLI from the project root: `firebase deploy --only firestore:rules,storage`.


## Team operations update (December 2026)

- Admin can provision Office, Leadman, and Crew accounts. Office can schedule Leadmen and Crew together.
- Crew receives a separate portal for schedules/site briefs, duty check-in/out, messages, notifications, and field reports. Crew cannot create borrowing or return requests.
- Leadmen can request multiple equipment/material items by selecting inventory cards and entering quantities only. Return requests are limited to their own approved outstanding loans.
- Admin and Office can add/edit inventory item photos (JPG/PNG/WebP, up to 5 MB) using Firebase Storage. Inventory no longer asks for category or unit.
- Site assignments expand on click to reveal site, client, schedule, team, work scope, access instructions, and checklist.
- Remembered location consent is used only during active duty. Browser geolocation requires the KLEENSURE page to remain open; closing the browser or revoking site permission stops updates. A user can remove their saved KLEENSURE consent from Duty & Location.

### Deploy Firebase rules and indexes

The repository includes `.firebaserc` for Firebase project `kleensure-e25f0`, Firestore rules/indexes, and Storage rules. If Firebase CLI is installed and authenticated, run:

```powershell
firebase deploy --only firestore:rules,firestore:indexes,storage
```

Firebase Storage must be enabled for the project before inventory photo uploads can work. The Storage rules read the signed-in user's role from Firestore; on first deployment, Firebase may ask to enable cross-service access from Storage rules to Firestore.
