# Penny — expenses from your bank & wallet SMS

Penny is a mobile-friendly expense tracker. Its Android app reads the transaction
alerts that **MBL (Machhapuchchhre Bank)**, **eSewa** and **Khalti** send by SMS,
turns them into transactions, and shows spending reports and savings goals.
It also runs as a web app (PWA), where you can paste alerts or add entries by hand.

---

## Features

### SMS import
- **Choose your sources in Settings:** switch MBL, eSewa and Khalti on or off, and add
  other sender IDs (for example another bank) if you need them.
- **Filtered on the phone:** only messages from enabled senders are uploaded. Personal
  texts and other senders never leave the device.
- **Scan or automatic:** scan the latest 300 messages at any time, or let Penny import new
  alerts automatically while the app is open.
- **Auto-forward (no Penny app needed):** in Settings, create a private forwarding link and
  paste it into an SMS-forwarder app from the Play Store (for example *SMS Forwarder* by
  Zerogic) with a rule for your bank and wallet senders. Each new alert is sent to
  `POST /api/sms/inbound/<key>` and imported automatically. JSON, form and plain-text bodies
  are accepted; add `?from=MBL` to the link if the app doesn't send the sender. Only a hash
  of the key is stored; create a new link at any time to revoke the old one.
- **Paste in the browser:** paste one or more alerts (blank line between them) to import them.
- **No duplicates:** each alert is imported once, whether it arrives live or turns up in a later scan.

### Parsing rules
- Reads amounts in NPR / Rs / Rs. / रु (and USD, AUD etc. when stated), never the balance.
- Works out the type: expense, income (credits, money received, cashback, salary),
  refund, or transfer. Wallet loads such as *MBL → eSewa* are transfers on both sides,
  so they don't count as spending twice.
- Picks the merchant or person ("for Bhatbhateni", "to Sita Sharma", "from Ram"),
  keeps remarks in the notes, and reads Txn IDs / Ref numbers.
- Uses the date the SMS arrived (bank texts sometimes carry Bikram Sambat dates).
- Skips OTPs and verification codes, failed or declined transactions, pending holds,
  promotions and balance-only messages. Alerts that merely *mention* "never share your OTP"
  are still imported.
- Anything uncertain goes to the **Review** queue instead of straight into reports.

### Reports & goals
- Spending by category and month, kept separate per currency.
- Savings goal calculator with monthly target and affordability warning.
- CSV export.

### Privacy & security
- Accounts with bcrypt-hashed passwords and signed session tokens.
- Every request is checked against the logged-in user; data is isolated per account.
- Penny stores the amount, date, merchant, reference and a short excerpt of each alert.

---

## Project layout

```
Penny/
├── api/index.js                 # Vercel Function entry point (all /api/* routes)
├── vercel.json                  # Vercel build, API routing and SPA fallback
├── src/                         # React app (Vite + Tailwind)
│   ├── pages/SettingsPage.jsx   # SMS sources, demo data, data deletion
│   ├── components/SmsSyncModal.jsx
│   └── services/smsService.js   # Reads the inbox on Android, filters on-device
├── android/                     # Capacitor Android app (SmsPlugin.java reads SMS)
└── netlify/functions/           # Backend (folder name kept from earlier; runs on Vercel)
    ├── api.js                   # Request handler
    └── utils/
        ├── smsSources.js        # MBL / eSewa / Khalti sender matching (shared with the app)
        ├── smsParser.js         # SMS → transaction rules
        ├── db.js / storage.js   # Upstash Redis in production, JSON file locally
        ├── auth.js / secrets.js
        └── budgetCalculations.js
```

---

## Run locally

```bash
npm install
npm run dev          # http://localhost:5173 — data is stored in .data/penny_db.json
npm test             # tests against the local file store
npm run test:redis   # same tests against an in-memory Redis stand-in
```

Click **One-Click Demo Account**, then **Settings → Load demo** to see sample MBL, eSewa
and Khalti alerts imported.

---

## Deploy to Vercel

1. Import the GitHub repository in Vercel (it detects Vite).
2. **Storage → Upstash for Redis**, connected to the project (adds `KV_REST_API_URL` and `KV_REST_API_TOKEN`).
3. **Settings → Environment Variables:** `JWT_SECRET` — a long random string (see `.env.example`).
4. Deploy. The API refuses to run without `JWT_SECRET` or the database rather than losing data.

## Build the Android app

The APK has no server of its own, so build it pointing at your Vercel site:

```bash
# PowerShell
$env:VITE_API_BASE_URL="https://<your-project>.vercel.app"; npm run build
# macOS / Linux
VITE_API_BASE_URL=https://<your-project>.vercel.app npm run build

npx cap sync android
```

GitHub Actions also builds it on every push (see `.github/workflows/android-apk.yml`) and
publishes `penny.apk` on the *Latest Android app* release.

The app reads SMS directly (scan the inbox, plus new alerts while it is open), so it needs
SMS permission. Google Play Protect blocks apps with that permission when they are
installed from a browser or file manager, so **install it over USB**: connect the phone
with USB debugging on and run `install-penny-usb.bat` (it fetches Google's platform-tools
once, downloads the latest APK from the release, and installs it with adb).

Alerts can also reach Penny without the app, through the forwarding link (Settings →
Auto-forward) and an SMS-forwarder app from the Play Store.
