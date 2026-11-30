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
