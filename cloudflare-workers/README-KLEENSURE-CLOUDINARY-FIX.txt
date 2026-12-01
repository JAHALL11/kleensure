KLEENSURE CLOUDINARY IMAGE UPLOAD FIX
====================================

FILES
-----
1. app-pages.cloudinary.js
   Full replacement for the uploaded app-pages.js module. It keeps the rest of
   the supplied page logic and changes inventory image upload to use the
   Cloudflare Worker endpoint instead of Firebase Storage.

2. kleensure-image-upload.worker.js
   Complete Cloudflare Worker endpoint. It handles CORS preflight, verifies
   Firebase Authentication, checks the user's Firestore role/profile, validates
   image type/size/signature, and uploads to Cloudinary using server-side
   credentials.

FRONTEND INSTALL
----------------
Replace the existing app-pages.js module with app-pages.cloudinary.js.
Keep the same project location and import path used by your page entry files.
If you prefer, rename app-pages.cloudinary.js to app-pages.js after backing up
 the original file.

CLOUDFLARE WORKER
-----------------
Deploy kleensure-image-upload.worker.js as the Worker named:
  kleensure-image-upload

The frontend contains this placeholder endpoint:
  https://REPLACE-WITH-YOUR-WORKER-HOSTNAME.workers.dev/api/inventory-image-upload

After deploying the Worker, replace REPLACE-WITH-YOUR-WORKER-HOSTNAME with
the exact workers.dev hostname Cloudflare displays for your Worker. Do not
leave the placeholder in the frontend.

WORKER VARIABLES / SECRETS
--------------------------
Add these under Worker > Settings > Variables and Secrets:

Text variable:
  CLOUDINARY_CLOUD_NAME = lz0j32ai

Text variable:
  CLOUDINARY_API_KEY = your Cloudinary API Key

Secret variable (not Text):
  CLOUDINARY_API_SECRET = your Cloudinary API Secret

Text variable:
  FIREBASE_WEB_API_KEY = your Firebase Web API Key

Text variable:
  FIREBASE_PROJECT_ID = kleensure-e25f0

Text variable:
  ALLOWED_ORIGINS = http://127.0.0.1:5500,http://localhost:5500

When the production site is ready, append its exact origin to ALLOWED_ORIGINS,
comma-separated. Include scheme and port if applicable, but no page path.
Example format:
  http://127.0.0.1:5500,http://localhost:5500,https://your-real-domain.example

Do not put the Cloudinary API Secret in frontend code, Firestore, GitHub, or
this README. Keep it only as a Cloudflare Worker Secret.

AUTHORIZATION
-------------
The Worker allows inventory uploads only when:
- The Firebase ID token is valid.
- The Firebase user is not disabled.
- A Firestore users/{uid} profile exists and can be read by that user.
- The profile role is admin or office.
- The profile status is not disabled.

The existing Firestore rules must allow a signed-in user to read their own
users/{uid} document. The provided rules do allow this.

UPLOAD LIMITS
-------------
- JPG/JPEG, PNG, and WEBP only.
- Maximum 5 MB per image.
- The Worker checks the file's binary signature as well as its MIME type.

TEST
----
1. Deploy the Worker and add all variables/secrets.
2. Confirm ALLOWED_ORIGINS includes the exact local development origin.
3. Replace the existing app-pages.js with the supplied frontend file.
4. Reload KLEENSURE and sign in as Admin or Office.
5. Upload a JPG, PNG, or WEBP image smaller than 5 MB.
6. In browser DevTools > Network, the Worker OPTIONS request should return 204,
   followed by a POST request returning 200 on success.

Common diagnostics:
- OPTIONS 403: the page origin is missing/mismatched in ALLOWED_ORIGINS.
- POST 401: Firebase ID token is invalid or expired.
- POST 403: profile missing/unreadable, disabled user, or role is not admin/office.
- POST 500: missing Worker variable/secret or Worker configuration problem.
- POST 502: Cloudinary credentials, account, or upload request problem.

NOTE
----
This changes inventory image upload and keeps the returned Cloudinary URL in
inventory.imageUrl, so existing inventory display components continue to use
the same field. It does not implement Cloudinary asset deletion when an
inventory document is deleted; old Cloudinary files may remain until a separate
secure deletion endpoint is added.
