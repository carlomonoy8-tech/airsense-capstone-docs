================================================================================
AIRSENSE WEB DASHBOARD & CLOUD MONITORING APPLICATION (v2.0)
Item 1 of CEIT-UR-F2 Prototype / System Turn-Over Certificate
================================================================================

1. LIVE CLOUD WEB APPLICATION (Recommended for Daily Staff Use)
   Open Google Chrome or Microsoft Edge on any desktop, laptop, or smartphone
   and go to the hosted Firebase URL:
     - Primary URL : https://airsense-ba372.web.app
     - Alternate   : https://airsense-ba372.firebaseapp.com
   * No username or password login is required (uses automatic Firebase
     Anonymous Authentication in the background).

2. RUNNING THIS SOURCE BACKUP LOCALLY (Backup / Offline LAN Method)
   Because modern browsers require HTTP/HTTPS for ES6 JavaScript modules:
   - Option A (Easiest): Double-click "START_AIRSENSE_LOCAL.bat" inside this
     folder. It starts a local server on port 8080 and opens index.html.
   - Option B (VS Code): Open this folder in VS Code and click "Go Live"
     using the Five Server or Live Server extension.
   - Option C (XAMPP / WAMP): Copy this folder into C:\xampp\htdocs\airsense
     and visit http://localhost/airsense/index.html (this also enables the
     optional PHP fallback endpoint in api/send_sms.php).

3. REDEPLOYING TO FIREBASE HOSTING (For IT Administrator)
   1. Install Node.js (https://nodejs.org) and Firebase CLI:
        npm install -g firebase-tools
   2. Sign in with the Firebase project owner Google account:
        firebase login
   3. Open a terminal inside this folder (AirSense_WebApp_v2.0) and run:
        firebase deploy --only hosting

4. INCLUDED PAGES & MODULES
   - index.html / dashboard.html : Dashboard Overview & KPI Summary
   - room.html                   : Individual AC Room Telemetry & Live Charts
   - analytics.html              : Historic Fail Trends & PM1.0/PM2.5/PM10 Charts
   - alerts.html                 : Alert Records & TextBee SMS Notification Settings
   - maintenance.html            : Maintenance Logs & Filter Cleaning Cycle Reset
   - ac-units.html               : AC Unit Registry, Room Renaming & Split/Window Type
   - assets/js/config.js         : Default room names & alert latch logic
   - assets/js/sms-notifier.js   : TextBee SMS Cloud Gateway & anti-spam cooldown
================================================================================
