# KLEENSURE Independent Client Portal — Setup

## Client account model
Clients are independent customers and self-register through `auth/client-register.html`. Admin and Office do not provision client accounts. The Admin / Office Client Directory is for viewing registered clients and enabling/disabling access. Staff account creation remains separate.

## Included
- Public client self-registration with company / individual details, contact person, email, phone, alternate phone, account type, address, password and consent.
- Firebase Authentication account creation followed by a `users/{uid}` profile with the fixed `role: client` and a matching `clients/{uid}` record.
- Successful registration opens the existing Client Portal dashboard.
- Sign-in page links to client registration; staff accounts remain Admin-created.
- Client service requests, quotations and private per-request messaging from the Client System update.
- Firestore rules allow a signed-in user to create only their own client profile and client record; they cannot choose a staff role. Leadman and Crew cannot read clientRequests or private messages.

## Install
Extract this update package and copy its files into the matching paths under your existing `D:\KLEENSURE` project. Back up existing matching files first. This package is an overlay update, not a full project replacement.

## Publish rules
1. Firebase Console → project `kleensure-e25f0` → Firestore Database → Rules.
2. Publish the complete `firestore.rules` included in the original Client System update, updated with this package's self-registration rules.
3. Do not paste only a partial rules block. The complete file retains existing application rules.

## Test
1. Open `https://kleensure.pages.dev/auth/client-register.html`.
2. Register using a test email not already in Firebase Authentication.
3. Confirm Authentication creates the user and Firestore creates `users/{uid}` and `clients/{uid}` with `role: client`.
4. Confirm the user is redirected to `client/client-dashboard.html`.
5. Sign in as Admin / Office and verify the new client appears in Client Directory and Client Requests.
6. Test Leadman and Crew accounts to confirm they cannot read client requests or messages.

No Firebase Storage is required for client registration or messaging. Do not expose passwords or API secrets.
