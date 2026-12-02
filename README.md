# LFG Gym Desk

An internal front desk for Lucky’s Fitness Gym in Boisar. The private Site requires sign-in and stores members, subscription periods and attendance in D1. The local preview has a separate SQLite-backed D1 database.

## Front desk

1. Add a member, then open their profile and assign a subscription. The profile shows the numeric reader ID.
2. Use the start date to schedule an activation or enter an existing subscription. Membership covers the displayed last day in Asia/Kolkata. Renewals default to the day after the latest term or today if it has expired. A pause takes effect immediately and does not extend a term.
3. Use **Door simulator** to scan the numeric ID. An active, unpaused subscription produces a simulated unlock and a simulated check-in. Other attempts stay in scan history with a reason.
4. Use **Attendance → Check in** for an actual visit observed by staff. Overview totals use these successful check-ins. Choose **Simulated check-ins** in Attendance to review successful test scans.

The listed plans use the gym website’s prices. Assigning a plan records access dates. Record fees already received from the member’s subscription history. The Finance tab shows recorded receipts. Payment records and access dates are independent. Fingerprint enrollment and physical door actuation require a later device integration. The app stores no biometric templates.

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

## eSSL K30 Pro integration

The planned terminal is the [eSSL K30 Pro](https://esslsecurity.com/fingerprint/k30). The manufacturer lists TCP/IP, attendance push, and a 12 V door relay.

1. Record the unit's firmware version and obtain the vendor's integration documentation for that version. Confirm how to read attendance and whether software can set expiry or disable and restore door access per user.
2. Enroll a test member on the terminal using their Gym Desk reader ID. Keep fingerprint templates on the terminal.
3. Verify with the installer that active and renewed memberships open the door while expired and paused memberships leave it locked. Test expiry during a network outage and confirm that buffered attendance arrives once after reconnecting.

The simulator evaluates the current membership immediately. The hardware integration needs to track which access changes the terminal has applied and reconcile pending changes after reconnecting.

### Rehearse the bridge before connecting a terminal

The bridge endpoint stays disabled until both `K30_BRIDGE_TOKEN` and
`K30_DEVICE_SERIAL` are set. For local development, put a randomly generated
token of at least 32 characters and a test serial in the ignored `.dev.vars`.
Apply the pending D1 migration and restart the local dev server. Create three
local test members with active, expired, and paused subscriptions, then run:

~~~sh
node --env-file=.dev.vars scripts/k30-rehearsal.mjs http://127.0.0.1:5178 ACTIVE_ID EXPIRED_ID PAUSED_ID
~~~

The rehearsal writes one fixture punch to the local database. Find it under
**Attendance → K30 Pro punches**. Gym Desk records known-member punches as
attendance. A punch reflects the terminal's log and does not establish the
membership decision or prove that the door opened. Unknown IDs remain visible
under K30 Pro punches and are excluded from the Overview totals.

The gym-side bridge will send JSON to `POST /api/k30`, with a bearer token in
`Authorization` and the expected device serial in `X-K30-Serial`. For a private
hosted Site it also needs the Sites service credential in
`OAI-Sites-Authorization`. Keep all credentials on the bridge.

- `permissions` takes up to 90 numeric `readerIds` assigned to enrolled gym
  members. It returns the desired allow/block state, the active term's
  expiry instant, and a revision. Unknown IDs are blocked. Fetch fresh state
  before applying a grant. Reconcile managed IDs after downtime.
- `acknowledge` takes a `readerId`, `revision`, UUID `receiptId`, and `outcome`
  of `applied` or `failed`. Retry with the same receipt ID. A new receipt for
  a stale revision is rejected. Use `applied` only after verifying the device
  state. The local rehearsal emulates this result.
- `attendance` accepts up to 50 `punches` with a stable `eventId` per device,
  numeric `readerId`, and `at` as an ISO timestamp with explicit offset.
  Preserve event IDs on retries and advance the vendor log cursor only
  after an acknowledged batch.

The physical adapter still needs the exact terminal firmware and a verified
eSSL interface. The [eTimeTrackLite Web integration documentation](https://esslsecurity.com/etimetracklite-web-integration)
lists `GetTransactionsLog`, `BlockUnblockUser`, and `GetCommandStatus` as
candidate operations. Before relying on them, check the installed software and
test that the firmware enforces expiry while offline. A cloud reconciliation
loop alone cannot enforce a new revocation on a disconnected terminal.

## Staff access and recovery

Set `GYM_OWNER_EMAIL` to the owner's ChatGPT sign-in email in the Sites runtime
configuration. Keep the Site on an email allowlist. The owner's role comes
from that setting and cannot be assigned through the app. Each staff member
needs both a Sites viewer invitation and an enabled role under **Staff & backup**.

- **Front desk** manages member profiles and subscriptions, records attendance,
  and can use the door simulator.
- **Finance** sees member names and plans, and records and views membership
  payments. Member phone numbers and attendance are hidden from this role.
- **Owner** has both sets of permissions and manages staff access and backups.

For loopback development, add `GYM_OWNER_EMAIL=seedy@sites.test` to the ignored
`.dev.vars` file. The hosted owner email belongs in Sites runtime settings.

Use **Staff & backup → Download backup** to export a dated JSON snapshot.
The export contains private records. Keep it in restricted storage. Restore
drills create a new local SQLite database and verify integrity and foreign
keys. Use a new destination path for each drill.

~~~sh
node scripts/restore-backup.mjs lfg-gym-desk-YYYY-MM-DD.json recovered.sqlite
~~~

Runtime secrets and Sites viewer invitations live outside the database.
Production recovery into hosted D1 is a separate operator task. The restore
script only creates a standalone local SQLite database.

### Read attendance from the K30 Pro

The local adapter uses the terminal's TCP port. Install its pinned dependency
in a Python virtual environment with `pip install -r integrations/k30/requirements.txt`.
Set `K30_DEVICE_SERIAL` to the serial read from the terminal. For uploads, set
`K30_BRIDGE_TOKEN` to the same value as the Gym Desk server's bridge token.
For a private hosted Site, set `K30_SITES_TOKEN` to its service credential.

```sh
python integrations/k30/sync_attendance.py --host DEVICE_IP
python integrations/k30/sync_attendance.py --host DEVICE_IP --send
```

The default target is the local Gym Desk. Set `--url` to the HTTPS bridge endpoint
for a hosted instance. The device's clock must be set to India time. Punches
are imported as attendance records regardless of the terminal's in/out label.
The adapter reads the full log and replays safely; identical records for the same
user and second with the same status collapse because this device interface has
no unique transaction ID. It never deletes device records. A computer on the
same network needs to run it again to pick up later punches.

This adapter does not change door permissions. The machine's blocking, renewal,
and offline expiry behavior still need verification before door control is enabled.

For automatic sync, run the same `--send` command from a scheduler on a
computer on the terminal's network. On macOS, a user LaunchAgent can run
it at login and every 15 seconds. Keep the bridge credentials in a private
file and load them when the job runs. Gym Desk must be reachable from
that computer. The terminal retains the punches while the app is offline,
so the next successful run can import them. The open Attendance view
refreshes about once per minute while it is visible.
