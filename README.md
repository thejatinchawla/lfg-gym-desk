# LFG Fitness

An internal front desk for Lucky’s Fitness Gym in Boisar. The Vercel app uses Supabase Auth for staff sign-in and stores members, subscription periods, payments and attendance in Supabase PostgreSQL. The local app uses the same Supabase project when its server secrets are configured.

## Install LFG Fitness

Open the hosted LFG Fitness URL over HTTPS.

- **Android (Chrome)** — Open the browser menu and choose **Add to Home screen**, then **Install** if prompted.
- **iPhone (Safari)** — Tap **Share**, then **Add to Home Screen**. Turn on **Open as Web App** if shown, then tap **Add**.
- **Desktop (Chrome or Edge)** — Use the install icon in the address bar or the install option in the browser menu.

Launch LFG Fitness from its app icon and sign in with your staff account. Member enrollment and payments require an internet connection. Fingerprints are still scanned on the K30 terminal with the bridge running.

## Front desk

1. Choose **Add member**, enter their details and access role, optionally capture a client photo with the mobile camera, then save. Each member has a dedicated `/members/<reader-id>` page for their photo, profile, access, subscription history, payment, and management actions. The photo also appears beside their name in the Members list. On the member page, use **Take photo** or **Choose image** to add or replace it later. Photos are resized as JPEGs before saving and are available only to signed-in owner and front desk users. Ordinary members continue to the subscription step on that page; owners, trainers, and staff / employees skip fees and subscriptions.
   The next reader ID starts at the number of stored members plus one, including archived members (for example, five records → `LFG-006`). If that number belongs to an existing member, Gym Desk uses the next free number. An ID still pending K30 deletion cannot be reused until the bridge finishes removing the old device user.
2. Save the subscription details. Choose **Pay later** if the member has not paid yet; their record remains available with a **Payment pending** badge. The **Finance** tab lists outstanding balances and lets an owner or finance user record a payment when it arrives. Recording the full balance clears the badge; partial payments remain pending until the agreed price is reached. Use the start date to schedule an activation. Membership covers the displayed last day in Asia/Kolkata. Renewals default to the day after the latest term or today if it has expired. A pause takes effect immediately and does not extend a term.
   On a member page, an owner or finance user can choose **Fully paid** after recording an agreed discounted payment. Gym Desk sets the agreed subscription price to the amount already received; it does not add a payment. The pending badge clears and K30 access follows the discounted price on the next successful bridge sync. For example, a ₹4,500 plan with ₹4,200 received can be settled at ₹4,200 with a ₹300 discount. If a payment was recorded by mistake, an owner or finance user can remove its individual record after typing **DELETE**. Removing a Gym Desk payment record does not refund money and can change K30 access on the next successful bridge sync. Subscription deletion is unavailable.
3. On the K30 Pro, enroll the member's finger under the reader ID shown in Gym Desk. The fingerprint bridge creates the K30 user and listens for its completed fingerprint enrollment event. The setup screen shows an animated check when enrollment is confirmed. **Finish later** keeps the member and subscription; reopen their profile and choose **Set up fingerprint** to continue. If a fee is still due, Gym Desk warns before opening setup. Enrollment can proceed, but the bridge encrypts a local backup and removes the template from the K30 until the subscription is paid and active or fingerprint access is explicitly approved for that subscription. Door access remains blocked in the meantime. Gym Desk stores only the enrollment status, never the fingerprint template. The profile shows whether the current K30 access settings have been confirmed.
   The Members list shows the current member count, a fingerprint status column, and a **Fingerprint pending** filter. Sort the list by name or numeric reader ID to find a member quickly.
   To change a saved finger, open the member profile and choose **Replace fingerprint**. Confirm the action, wait for the bridge to remove the old template and encrypted backup from the K30, then enroll the new finger under the same reader ID. Door access remains paused until the new finger is confirmed.
   If a subscription has an unpaid balance, opening fingerprint setup shows a warning. **Confirm fingerprint access** records an approval for that subscription and lets the K30 fingerprint work during its active dates while the balance remains due. Pausing, archiving, or expiry still blocks access. Apply `supabase/migrations/20261223010000_fingerprint_access_approval.sql` before deploying this feature.
4. Use **Door simulator** to check the numeric ID against the app's access rules. The simulation checks payment, pause status, and recorded fingerprint enrollment; it does not scan the terminal or unlock a door. Successful simulations appear under simulated check-ins.
5. Use **Attendance → Check in** for an actual visit observed by staff. Overview totals use these successful check-ins. The dashboard's **Today's arrivals** section shows recent real check-ins with the member's photo, name, reader ID, phone, time, and a link to their profile. While the dashboard is open, live events briefly highlight a new check-in. Choose **Simulated check-ins** in Attendance to review successful test scans.
   On other Gym Desk pages, a new member check-in appears as a dismissible toast with a link to the member profile. The Overview keeps its existing arrival highlight.
6. To remove someone from current operations, open their profile and choose **Archive member**. They move to the **Archived** status filter, cannot check in or receive a new subscription or payment, and their K30 fingerprint is removed on the next successful sync. Their profile, attendance, subscriptions, and payment history remain available. Choose **Restore member** from the archived profile to return them; access then follows their existing role, agreed payment, fingerprint enrollment, and pause status.
7. The software owner can choose **Delete member** from a profile, including an archived profile. They must type the member's exact name. This permanently removes the member, subscriptions, payments, and attendance from Gym Desk. The bridge queues removal of the K30 user and its encrypted fingerprint backup; the terminal must be connected for that part to finish.

New subscriptions use these prices (weights / weights + cardio): 1 month ₹1,000 / ₹1,200; 3 months ₹2,800 / ₹3,200; 6 months ₹4,000 / ₹4,500; 12 months ₹6,000 / ₹6,500. The 12-month weights + cardio plan is ₹6,000 for subscriptions sold through 31 December 2026 as the Christmas–New Year offer. The price is saved when the subscription is created, so existing balances and discounts do not change when prices change. Assigning a plan records access dates; payment of the full listed or agreed discounted price is required before a paying member receives access unless fingerprint access is explicitly approved for that subscription. Record fees from the member’s subscription history. The Finance tab shows recorded receipts. Only the software owner can assign or change a free access role. These member roles do not grant software sign-in permissions. Free access roles cannot receive new subscriptions or fee records; any earlier history remains visible. Pausing access blocks their K30 fingerprint on the next successful sync. The app stores no biometric templates.

## Protein World supplements

Open **Supplements** from the owner sidebar. Add each product with an optional image, its usual selling price, and the amount owed to Protein World per unit, then record stock received. Record sales with the actual prices charged; each sale reduces remaining stock and increases the supplier payable balance. The difference between selling value and supplier amount is the gym's commission. Record payments only after paying Protein World; the payable card then falls by that amount. Incorrect sales and payments can be corrected with a reason, while their original entries remain visible in history.

In **Record a sale**, choose **Free item for me or family** when the owner or a family member takes stock without paying. Enter the recipient's name. The app removes the units from stock and counts them separately from paid sales. The product's supplier amount remains payable to Protein World; free items do not add sales revenue or commission. Apply `supabase/migrations/20261223000000_supplement_free_items.sql` before using this option.

The owner can edit products, record receipts, returns, counted stock adjustments, sales, and supplier payments. The supplier login `yadnesh@lfgfitness.com` can view its product stock, units supplied at the supplier amount, payments, and payable balance after signing in with its Supabase Auth account, but cannot change records. Gym selling prices, revenue, commission, free-item recipients, internal notes, and stock movement history stay in the owner view and are excluded from the supplier API response. Apply `supabase/migrations/20261223030000_protein_world_login_replacement.sql` to replace the former Protein World login. The catalog starts empty, so enter current products and opening stock through the page. Current payable is calculated from recorded sales and payments; it is not initialized to ₹10,000.

The server API enforces owner-only writes. Supplier records use the same private database gateway as the rest of Gym Desk and cannot be queried directly with a browser Supabase key.

## WhatsApp welcome

After applying `supabase/migrations/20261216030000_whatsapp_welcome.sql`, configure the private server variables `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_API_VERSION`, and `WHATSAPP_TEMPLATE_NAME`. Set `WHATSAPP_TEMPLATE_LANGUAGE` if the approved template does not use `en_US`. The template must have one body text parameter for the member's name. For example, submit this body for approval under the template name you configure: “Hi {{1}}, welcome to Lucky's Fitness Gym! Your membership is confirmed. We're excited to see you at the gym.”

The member form no longer changes WhatsApp consent. New members start without welcome consent; existing consent is preserved when their details are edited. Record a member's explicit consent separately before sending a welcome. Enter a 10-digit Indian mobile number (with optional `+91`). Gym Desk sends the approved template once when the first subscription reaches the full listed or agreed price, including when a partial payment is completed later or the agreed discounted amount is marked fully paid. Renewals do not send another welcome. A WhatsApp API failure does not undo a saved payment; the payment screen reports the failure and the `whatsapp_welcomes` table stores it for investigation. The send is skipped until all server variables are configured.

The owner can send a one-time test of that same template to Jatin Chawla (LFG-001) from **Staff & backup**. Apply the `20261219000000_whatsapp_birthdays.sql` migration before using this test; it creates `whatsapp_tests` so repeated requests cannot send duplicate test messages. The test does not affect the member's subscription or welcome record. Meta accepting the request is reported as a successful send attempt; delivery still depends on Meta and the recipient's WhatsApp account.

## WhatsApp birthday wishes

Apply `supabase/migrations/20261219000000_whatsapp_birthdays.sql` before deploying this version. Staff can record an optional date of birth on the member form. Birthday WhatsApp consent is recorded separately; new members start without it, and editing a member preserves any existing choice. Existing welcome consent does not enroll a member in birthday messages. Only current, unarchived members with birthday consent, a valid Indian mobile number, and a date of birth are eligible.

Set the private server variables `WHATSAPP_BIRTHDAY_TEMPLATE_NAME` and `CRON_SECRET` in Vercel, alongside the WhatsApp access token, phone number ID, and API version used for welcomes. The approved birthday template needs one body text parameter for the member name. For example: “Happy birthday, {{1}}! Wishing you a wonderful day from Lucky's Fitness Gym.” Set `WHATSAPP_BIRTHDAY_TEMPLATE_LANGUAGE` if it does not use `en_US`.

The Vercel job calls `/api/birthdays` daily at 09:00 India time (03:30 UTC) with `CRON_SECRET` as a bearer token. The app uses the India calendar date and records one attempt per member per birthday year in `whatsapp_birthdays`; repeat job calls do not send duplicates. Failed attempts stay in that table for investigation and are not automatically retried, because a WhatsApp timeout can leave the delivery outcome uncertain. Members born on 29 February receive wishes on 29 February in leap years.

### WhatsApp MCP control

The local [WhatsApp MCP server](mcp/whatsapp.ts) uses this app's existing Meta Cloud API and Supabase gateway. It offers tools to check configuration and send history, list members' WhatsApp consent, record a member's explicit consent choice, attempt an eligible first-payment welcome, run today's birthday wishes, and send the one-time owner test. The send tools use the same eligibility and duplicate-prevention records as the app. They do not provide a general chat inbox or arbitrary marketing sends.

Codex can load this checkout's local `.codex/config.toml` entry when the project is trusted. The file is ignored by Git and points to `node node_modules/tsx/dist/cli.mjs mcp/whatsapp.ts` with this repository as `cwd`. Restart Codex after adding or changing an MCP server. The configuration prompts before write tools. For another checkout, create a project-scoped `.codex/config.toml` with its own absolute paths. The MCP process loads the ignored `.env.local`; set the WhatsApp variables described above to enable actual sends. Keep `SUPABASE_GATEWAY_TOKEN` and Meta credentials out of MCP tool arguments and committed files.

## Local development

Use Node 22.13 or newer and run the following in this directory.

~~~sh
npm ci
npm run build
~~~

Link the intended Supabase account and project, then apply tracked migrations. This checkout's personal project is `rldfbrkbbkesmlxicxem`; use the `lfg-personal` CLI profile. Do not run the legacy `drizzle/` SQLite migrations against Supabase.

~~~sh
supabase link --project-ref rldfbrkbbkesmlxicxem --profile lfg-personal
supabase db push --profile lfg-personal
supabase functions deploy gym-db --profile lfg-personal --no-verify-jwt --use-api
npm run dev -- --hostname 127.0.0.1
~~~

Set a long random `GYM_DB_TOKEN` as a Supabase Edge Function secret. Set `SUPABASE_GATEWAY_URL=https://<project-ref>.supabase.co/functions/v1/gym-db` and `SUPABASE_GATEWAY_TOKEN` to the same token in the ignored local `.env.local` and as private Vercel project variables. Also set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` for Supabase Auth, `GYM_OWNER_EMAIL` for the owner role, and the K30 bridge token and serial when using the device. Never put private tokens in browser code or Git. The Edge Function accepts authenticated server requests, queries PostgreSQL inside Supabase and returns results over HTTPS. Supabase's `anon` and `authenticated` API roles have no policies on the gym tables. Type-check with `npx tsc --noEmit` and build with `npm run build`.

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
Apply the Supabase migration and restart the local dev server. Create three
local test members with active, expired, and paused subscriptions, then run:

~~~sh
node --env-file=.dev.vars scripts/k30-rehearsal.mjs http://127.0.0.1:5173 ACTIVE_ID EXPIRED_ID PAUSED_ID
~~~

The rehearsal writes one fixture punch to Supabase. Find it under
**Attendance → K30 Pro punches**. Gym Desk records known-member punches as
attendance. A punch reflects the terminal's log and does not establish the
membership decision or prove that the door opened. Unknown IDs remain visible
under K30 Pro punches and are excluded from the Overview totals.

The gym-side bridge will send JSON to `POST /api/k30`, with a bearer token in
`Authorization` and the expected device serial in `X-K30-Serial`. For a private
hosted Vercel app, point the bridge's `--url` to the HTTPS `/api/k30`
endpoint. Keep the bridge token on the gym-side computer.

- `permissions` takes up to 90 numeric `readerIds` assigned to enrolled gym
  members. It returns the desired allow/block state, member name, the active
  term's expiry instant for paying members, and a revision. Free access roles
  have no expiry instant. Unknown IDs are blocked. Fetch fresh state
  before applying a grant. Reconcile managed IDs after downtime.
- `acknowledge` takes a `readerId`, `revision`, UUID `receiptId`, and `outcome`
  of `applied` or `failed`. Retry with the same receipt ID. A new receipt for
  a stale revision is rejected. Use `applied` only after verifying the device
  state. The local rehearsal emulates this result.
- `fingerprintStatus` takes a numeric `readerId` and `enrolled` boolean from the
  authenticated local fingerprint bridge. It records only enrollment status and
  the last check time. The setup screen receives a live update when enrollment is recorded.
- `pendingDeletions` returns up to 90 reader IDs awaiting device cleanup.
  After deleting the matching K30 user and local encrypted fingerprint backup,
  the bridge calls `deletionApplied` with that `readerId`. Failed cleanup is
  retried on the next sync.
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

Set `GYM_OWNER_EMAIL` to the owner's Supabase Auth email in Vercel. The owner's
role comes from that setting and cannot be assigned through the app. Each staff
member needs a Supabase Auth account and an enabled role under **Staff & backup**.

- **Front desk** manages ordinary member names, phone numbers, photos, and subscriptions,
  records attendance, and can use the door simulator. Payment amounts, payment
  history, birth dates, WhatsApp consent, and staff backups are hidden from this
  role. Only the owner can approve unpaid fingerprint access, replace a saved
  fingerprint, pause or archive a member, or start a scheduled subscription early.
- **Finance** sees member names and plans, and records and views membership
  payments. Member phone numbers and attendance are hidden from this role.
- **Owner** has both sets of permissions and manages staff access and backups.

For local development, set the same owner email in the ignored `.env.local` file.
The owner can change their initial password under **Account settings** after
signing in.
The **Staff & backup** tab controls app roles; it does not create a Supabase
Auth password. Provision staff sign-in accounts separately in Supabase Auth.

Use **Staff & backup → Download backup** to export a dated JSON snapshot of
members, subscriptions, payments, attendance, staff permissions, K30 receipts,
and pending K30 deletions. This is a consistent database snapshot, but it does
not include Supabase Auth accounts, server secrets, or fingerprint templates.
The export contains private records. Keep it in restricted storage outside this
checkout. Restore drills create a new local SQLite database and verify integrity
and foreign keys. Use a new destination path for each drill.

~~~sh
node scripts/restore-backup.mjs lfg-gym-desk-YYYY-MM-DD.json recovered.sqlite
~~~

Runtime secrets live outside the database. Use Supabase's database backup and
recovery tools for production restore. The old `scripts/restore-backup.mjs`
utility creates a standalone SQLite database from exported JSON and does not
restore to Supabase. No automatic off-site backup or tested Supabase restore is
configured by this repository. Check the project's Supabase backup plan before
relying on provider backups. Keep a separate, recoverable copy of the local
DPAPI fingerprint file; it is tied to the Windows account that encrypted it.

### Read attendance from the K30 Pro

The local adapter uses the terminal's TCP port. Install its pinned dependency
in a Python virtual environment with `pip install -r integrations/k30/requirements.txt`.
Set `K30_DEVICE_SERIAL` to the serial read from the terminal. For uploads, set
`K30_BRIDGE_TOKEN` to the same value as the Gym Desk server's bridge token.
For a hosted Vercel app, set `--url` to its HTTPS `/api/k30` endpoint.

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

For continuous local sync, keep Gym Desk running and run the adapter with
`--send --watch`. It listens for live K30 attendance events and uploads them as
they arrive. It scans the device log after connecting or reconnecting to recover events
missed during a disconnect. A restart safely replays the terminal log;
duplicate event IDs remain deduplicated by the app. The adapter checks the terminal serial and refuses to
send when its clock differs from the computer by more than two minutes. Set
the computer to India time before correcting the terminal clock. On Windows,
installing the requirements also installs `tzdata`, which Python needs to
interpret India time.
On the Windows test computer, `scripts/run-k30-attendance-bridge.ps1` reads
the ignored `.dev.vars` file and runs the adapter through the sibling
`work/k30-venv` environment. The **LFG K30 Attendance Bridge** scheduled task
starts it at sign-in. The local Gym Desk server must be running for uploads;
the adapter retries when it is temporarily unavailable.
To send to Vercel, set `K30_APP_URL=https://<gym-desk-host>/api/k30` in
`.dev.vars` and restart the scheduled task. The same setting applies to the
fingerprint bridge.

### Synchronize fingerprint access on this K30 Pro

This terminal accepted a paused member's fingerprint even after its per-user
disabled flag was written and read back. The fingerprint bridge therefore
removes the enrolled fingerprint templates for blocked members and restores
them when access is allowed. It keeps an encrypted backup at
`K30_FINGERPRINT_STORE` (the Windows task uses `%LOCALAPPDATA%\LFG Gym Desk\k30\fingerprints.dpapi`),
protected by Windows DPAPI for the Windows
user running the bridge. Back up that encrypted file securely and run the
bridge under the same Windows account to enable restoration. It is ignored by
Git and must not be copied into a public repository.

Install `integrations/k30/requirements.txt` in the Python environment, then
run from the repository root with the same K30 bridge environment variables:

```sh
python integrations/k30/sync_fingerprints.py --host DEVICE_IP
python integrations/k30/sync_fingerprints.py --host DEVICE_IP --apply --watch
```

On the Windows test computer, `scripts/run-k30-fingerprint-bridge.ps1`
loads the ignored `.dev.vars` and `.env.local` files and runs the watcher with the K30 Python
environment in the sibling `work/k30-venv` directory. The **LFG K30 Fingerprint
Bridge** scheduled task runs that script at sign-in under the same Windows
account, which is required to read the DPAPI fingerprint backup. Keep the local
Gym Desk server running; the watcher retries if the server or device is briefly
unavailable. Update the task's device IP if the K30 address changes.

The first command previews changes. The watcher creates missing K30 users for
members awaiting fingerprint enrollment, listens for K30 enrollment events and
signed Gym Desk access changes, and reconciles on startup or reconnect.
A paused, expired, or unsubscribed member has their K30
fingerprint removed; an active member has their saved template restored. It
checks the device after each change before acknowledging the app. Enrollment
for an active member can be done on the K30 directly. For a blocked member,
enroll after making their subscription active and resuming access.
An active member who has not enrolled yet remains in a waiting state; the
watcher does not acknowledge access as applied until a
fingerprint appears. The bridge reports enrolled status to Gym Desk after each
successful device check.

The watcher also updates each known member's name on the K30 when their Gym
Desk name changes, including while fingerprint access is paused. The K30 stores
at most 24 UTF-8 bytes of a name, so longer names appear truncated on the
terminal. The bridge preserves the device user ID, role, card, and fingerprint
templates and checks them after a name update.

Keep the bridge running whenever the K30 is in use. Gym Desk sends signed live
access change signals; the bridge also wakes at India midnight for subscription
starts and expiries. A pause or expiry is not enforced during a network or bridge
outage until the next successful sync.
On the home K30 Pro, ID 1's fingerprint was rejected after its template was
removed while paused. The same template was restored and read back, then
removed again; physical recognition after a future resume is still to be
tested. The door unlocked in an earlier device test, but the full sequence
must be repeated with a new member after the fresh start.

For automatic sync, run the same `--send` command from a scheduler on a
computer on the terminal's network. On macOS, a user LaunchAgent can run
it at login and keep it running with `--watch`. Keep the bridge credentials in a private
file and load them when the job runs. Gym Desk must be reachable from
that computer. The terminal retains the punches while the app is offline,
so the next successful run can import them. The open Attendance view
updates when a check-in event arrives.
