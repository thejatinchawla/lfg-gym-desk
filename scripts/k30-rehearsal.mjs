// Exercise Gym Desk with fake device punches. The physical adapter is separate.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const [base, activeArg, expiredArg, pausedArg] = process.argv.slice(2);
const ids = [activeArg, expiredArg, pausedArg].map(Number);
if (
  !base ||
  ids.some((id) => !Number.isSafeInteger(id) || id < 1) ||
  new Set(ids).size !== 3
) {
  throw new Error(
    "Usage: node --env-file=.dev.vars scripts/k30-rehearsal.mjs http://127.0.0.1:5178 ACTIVE_ID EXPIRED_ID PAUSED_ID",
  );
}
const target = new URL("/api/k30", base);
if (target.protocol !== "http:" || target.hostname !== "127.0.0.1") {
  throw new Error("Use a loopback development instance for fixture punches.");
}
const { K30_BRIDGE_TOKEN: token, K30_DEVICE_SERIAL: serial } = process.env;
if (!token || !serial)
  throw new Error("Set K30_BRIDGE_TOKEN and K30_DEVICE_SERIAL in .dev.vars.");

async function call(payload, expectedStatus = 200, bridgeToken = token) {
  const response = await fetch(target, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: "Bearer " + bridgeToken,
      "x-k30-serial": serial,
    },
    body: JSON.stringify(payload),
  });
  const body = await response.json();
  assert.equal(response.status, expectedStatus, JSON.stringify(body));
  return body;
}

const [active, expired, paused] = ids;
const query = { action: "permissions", readerIds: ids };
await call(query, 401, "incorrect");
const { permissions } = await call(query);
assert.deepEqual(
  permissions.map((entry) => [entry.readerId, entry.allowed]),
  [
    [active, true],
    [expired, false],
    [paused, false],
  ],
);
assert.ok(Date.parse(permissions[0].expiresAt) > Date.now());
assert.equal(permissions[1].expiresAt, null);
assert.equal(permissions[2].expiresAt, null);

for (const { readerId, revision } of permissions) {
  const ack = {
    action: "acknowledge",
    readerId,
    revision,
    outcome: "applied",
    receiptId: randomUUID(),
  };
  assert.deepEqual(await call(ack), { recorded: true });
  assert.deepEqual(await call(ack), { recorded: true });
  await call(
    { ...ack, receiptId: randomUUID(), revision: "0".repeat(64) },
    409,
  );
}

const punch = {
  eventId: randomUUID(),
  readerId: active,
  at: new Date().toISOString(),
};
const upload = { action: "attendance", punches: [punch] };
assert.deepEqual(await call(upload), { inserted: 1, duplicates: 0 });
assert.deepEqual(await call(upload), { inserted: 0, duplicates: 1 });
console.log(
  "Verified authentication, active/expired/paused permissions, expiry, receipt replay, stale revision rejection, and punch deduplication.",
);
