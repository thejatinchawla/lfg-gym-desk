# LFG Gym Desk

An internal front desk for Lucky’s Fitness Gym in Boisar. The private Site requires sign-in and stores members, subscription periods and attendance in D1. The local preview has a separate SQLite-backed D1 database.

## Front desk

1. Add a member, then open their profile and assign a subscription. The profile shows the numeric reader ID.
2. Use the start date to schedule an activation or enter an existing subscription. Membership covers the displayed last day in Asia/Kolkata. Renewals default to the day after the latest term or today if it has expired. A pause takes effect immediately and does not extend a term.
3. Use **Door simulator** to scan the numeric ID. An active, unpaused subscription produces a simulated unlock and a simulated check-in. Other attempts stay in scan history with a reason.
4. Use **Attendance → Check in** for an actual visit observed by staff. Overview totals use these successful check-ins. Choose **Simulated check-ins** in Attendance to review successful test scans.

The listed plans use the gym website’s prices. Assigning a plan records access dates. The app does not collect a payment. Fingerprint enrollment and physical door actuation require a later device integration. The app stores no biometric templates.

## Local development

Use Node 22.13 or newer and run the following in this directory.

~~~sh
npm run install:ci
npm run build
~~~

On a fresh preview database, apply the tracked migrations once in order.

~~~sh
for migration in drizzle/*.sql; do
  node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file "$migration" || break
done
npm run dev -- --hostname 127.0.0.1
~~~

The loopback preview uses a development identity. The private hosted Site uses Sites authentication. Keep private access when publishing updates. Type-check with `npx tsc --noEmit` and build with `npm run build`.

## When the terminal arrives

Confirm SDK access, firmware, offline expiry enforcement, and denial before the relay opens with the installer. Enroll a test member on the terminal with their reader ID. Test grant, expiry, pause, renewal, network loss, and replayed attendance records before enabling member entry. The simulator represents an immediately available membership decision. Hardware permissions and delayed updates will need their own acknowledgement and reconciliation.
