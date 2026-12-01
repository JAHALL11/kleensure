KLEENSURE SERVICE DOCUMENTS + FIRESTORE PERMISSION FIX
=====================================================

WHAT THIS UPDATE DOES
---------------------
STAFF SYSTEM
- Fixes the Admin / Office Client Requests integration to read serviceRequests/{requestId}.
- Keeps the private conversations in conversations/{conversationId}/messages.
- Allows Admin / Office to update request status and quotation fields when the supplied Firestore rules are published.
- Adds a formal Cleaning Service Report editor.
- Allows report issue only after the service request is marked Completed.
- Report includes KLEENSURE header, report number, client/company attention, site/address, service date, composition, measurement/quantity table, cleaning activities, completion notes, Assisted By, Supervised By and Acknowledged By.
- Adds Print / Save PDF for the service report and a printable Customer Feedback Form.
- Admin / Office can view submitted digital feedback.

CLIENT PORTAL
- Adds a Service Documents navigation item.
- Clients can view and Print / Save PDF for issued reports.
- After a report is issued, clients can submit a digital Customer Satisfaction and Feedback Form.
- The client can only read their own service requests, reports, feedback and conversations.

FIRESTORE SECURITY
- Includes complete rules based on the KLEENSURE project rules supplied for this task.
- Admin / Office can read and update serviceRequests and issue serviceDocuments.
- The owning client can read their own serviceRequests and issued serviceDocuments.
- Clients can submit feedback only under their own issued report.
- Leadman and Crew are explicitly denied access to client service requests, client documents, feedback and client conversations.
- Existing inventory, assignments, leadman reports, duty records, borrow/return, notifications, activity logs and service history rules are retained.

FILES
-----
staff/assets/js/client-system.js  -> D:\KLEENSURE\assets\js\client-system.js
staff/assets/css/app.css          -> D:\KLEENSURE\assets\css\app.css
portal/assets/js/portal.js        -> [CLIENT PORTAL ROOT]\assets\js\portal.js
portal/assets/css/portal.css      -> [CLIENT PORTAL ROOT]\assets\css\portal.css
firestore.rules                   -> D:\KLEENSURE\firestore.rules AND Firebase Console
portal/firestore.rules            -> copy of same rules for reference

INSTALL
-------
1. Back up the existing files before replacing them.
2. Replace the staff files at the paths above.
3. Replace portal/assets/js/portal.js and portal/assets/css/portal.css in the folder that contains the separate Client Portal index.html.
4. Open Firebase Console > Firestore Database > Rules for project kleensure-e25f.
5. Back up the currently published rules, then replace them with this package's firestore.rules and click Publish.
6. Reload the staff and client websites. Sign out/in to refresh the staff auth session if needed.

IMPORTANT PERMISSION CHECK
--------------------------
The staff user must have a Firestore document at users/{its Firebase Auth UID} with role exactly "admin" or "office" and a status other than "disabled".
The rules use that user profile for authorization. The UI page title alone does not grant permissions.

SERVICE REPORT FLOW
-------------------
1. Admin / Office opens a client request.
2. Set Request status to Completed and click Save request update.
3. Complete the Cleaning Service Report editor. Confirm the actual measurements and work performed onsite. The sample procedure text is only a starting template; edit it so it records the work actually completed.
4. Click Save and issue report.
5. The client sees the report under Service documents and in the request detail. The client can Print / Save PDF.
6. The client submits feedback. Admin / Office can review it in the same request.

PRINT / PDF
-----------
The Print / Save PDF buttons open the browser print dialog. Choose "Save as PDF" as the printer/destination to produce a PDF file.

NOTES
-----
- No npm install is required.
- This update does not upload files to Firebase Storage.
- Firestore Rules have to be published manually in Firebase Console; copying the local file alone does not change live permissions.
- The current task environment cannot access your live Firebase account, so verify the flow in your browser after publishing.
