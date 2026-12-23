#!/usr/bin/env python3
"""Keep K30 fingerprint templates in sync with Gym Desk membership access.

Windows only: template backups are encrypted to the current Windows user with DPAPI.
"""
import argparse
import base64
import json
import msvcrt
import os
from pathlib import Path
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid

import win32crypt
from zk import ZK
from zk.finger import Finger


STORE = Path(__file__).resolve().parents[2] / ".k30-private" / "fingerprints.dpapi"
LOCK = STORE.with_name("fingerprint-bridge.lock")
DPAPI_NO_UI = 0x1
LAST_STATUS = {}
LAST_REPORTED = {}
LAST_ACKNOWLEDGED = {}


def acquire_single_instance():
    """Keep only one process connected to this K30 from this installation."""
    LOCK.parent.mkdir(parents=True, exist_ok=True)
    handle = LOCK.open("a+b")
    try:
        handle.seek(0)
        if not handle.read(1):
            handle.write(b"0")
            handle.flush()
        handle.seek(0)
        msvcrt.locking(handle.fileno(), msvcrt.LK_NBLCK, 1)
    except OSError as error:
        handle.close()
        raise RuntimeError("Another K30 fingerprint bridge is already running from this installation.") from error
    return handle


def call_api(url, serial, token, site_token, body):
    headers = {
        "Content-Type": "application/json",
        "Authorization": "Bearer " + token,
        "X-K30-Serial": serial,
    }
    if site_token:
        headers["OAI-Sites-Authorization"] = "Bearer " + site_token
    request = urllib.request.Request(url, json.dumps(body).encode(), headers, method="POST")
    try:
        with urllib.request.urlopen(request, timeout=15) as response:
            return json.load(response)
    except urllib.error.HTTPError as error:
        raise RuntimeError(f"Gym Desk returned HTTP {error.code}") from error


def load_store(serial):
    if not STORE.exists():
        return {"serial": serial, "users": {}}
    try:
        _, clear = win32crypt.CryptUnprotectData(STORE.read_bytes(), None, None, None, DPAPI_NO_UI)
        data = json.loads(clear)
    except Exception as error:
        raise RuntimeError("Cannot decrypt the fingerprint backup; no device changes made.") from error
    if data.get("serial") != serial or not isinstance(data.get("users"), dict):
        raise RuntimeError("Fingerprint backup belongs to a different device.")
    return data


def save_store(data):
    STORE.parent.mkdir(parents=True, exist_ok=True)
    clear = json.dumps(data, separators=(",", ":")).encode()
    sealed = win32crypt.CryptProtectData(clear, "Gym Desk K30 fingerprints", None, None, None, DPAPI_NO_UI)
    pending = STORE.with_suffix(".pending")
    with pending.open("wb") as file:
        file.write(sealed)
        file.flush()
        os.fsync(file.fileno())
    # Confirm this Windows account can recover the exact data before touching the K30.
    _, checked = win32crypt.CryptUnprotectData(pending.read_bytes(), None, None, None, DPAPI_NO_UI)
    if checked != clear:
        raise RuntimeError("Fingerprint backup verification failed; no device changes made.")
    os.replace(pending, STORE)


def snapshot(fingers):
    return [{
        "fid": finger.fid,
        "valid": finger.valid,
        "template": base64.b64encode(finger.template).decode("ascii"),
    } for finger in sorted(fingers, key=lambda item: item.fid)]


def restore_fingers(uid, records):
    return [Finger(uid, item["fid"], item["valid"], base64.b64decode(item["template"], validate=True))
            for item in records]


def user_fingers(connection, uid):
    return [finger for finger in connection.get_templates() if finger.uid == uid]


def sync_name(connection, user, name, apply):
    if name is None:
        return ""
    if not isinstance(name, str) or not name.strip():
        raise RuntimeError(f"Gym Desk returned an invalid name for ID {user.user_id}.")
    # K30 user records store 24 name bytes. Keep a whole UTF-8 prefix.
    device_name = name.strip().encode(connection.encoding)[:24].decode(
        connection.encoding, errors="ignore"
    ).strip()
    if not device_name:
        raise RuntimeError(f"ID {user.user_id} has no name the K30 can store.")
    if user.name == device_name:
        return ""
    if not apply:
        return f"would set K30 name to {device_name}"
    if user.privilege not in (0, 14):
        raise RuntimeError(f"ID {user.user_id} has an unsupported device role; name unchanged.")
    before = snapshot(user_fingers(connection, user.uid))
    connection.set_user(
        uid=user.uid, name=device_name, privilege=user.privilege,
        password=user.password, group_id=user.group_id,
        user_id=user.user_id, card=user.card,
    )
    matches = [item for item in connection.get_users() if item.user_id == user.user_id]
    if len(matches) != 1 or matches[0].name != device_name:
        raise RuntimeError(f"K30 name readback failed for ID {user.user_id}.")
    current = matches[0]
    if (
        current.uid != user.uid or current.privilege != user.privilege
        or current.password != user.password or current.group_id != user.group_id
        or current.card != user.card
        or snapshot(user_fingers(connection, user.uid)) != before
    ):
        raise RuntimeError(f"K30 changed another user field for ID {user.user_id}.")
    return f"K30 name set to {device_name}"


def create_pending_users(connection, users, candidates, apply):
    """Create empty device users so staff can enroll directly under the app's ID."""
    known = {user.user_id for user in users}
    next_uid = max((user.uid for user in users), default=0) + 1
    for member in candidates:
        key = str(member["readerId"])
        if key in known:
            continue
        name = member["name"]
        if not isinstance(name, str) or not name.strip():
            raise RuntimeError(f"Gym Desk returned an invalid name for ID {key}.")
        device_name = name.strip().encode(connection.encoding)[:24].decode(
            connection.encoding, errors="ignore"
        ).strip()
        if not device_name or next_uid > 65535:
            raise RuntimeError(f"Cannot create K30 user for ID {key}.")
        if not apply:
            print(f"ID {key}: would create K30 user for fingerprint enrollment", flush=True)
            continue
        connection.set_user(uid=next_uid, user_id=key, name=device_name)
        matches = [user for user in connection.get_users() if user.user_id == key]
        if len(matches) != 1 or matches[0].uid != next_uid or matches[0].name != device_name:
            raise RuntimeError(f"K30 user creation readback failed for ID {key}.")
        users.append(matches[0])
        known.add(key)
        print(f"ID {key}: created K30 user for fingerprint enrollment", flush=True)
        next_uid += 1
    return users


def reconcile_user(connection, user, allowed, store, apply):
    key = user.user_id
    current = user_fingers(connection, user.uid)
    saved = store["users"].get(key)
    if saved and saved.get("uid") != user.uid:
        raise RuntimeError(f"ID {key} has a different device UID than its saved fingerprints.")
    if not allowed:
        if not current:
            return "blocked: no fingerprint on K30"
        if not apply:
            return f"would back up and remove {len(current)} fingerprint(s)"
        if len({finger.fid for finger in current}) != len(current):
            raise RuntimeError(f"ID {key} has duplicate finger slots; no changes made.")
        current_records = snapshot(current)
        if saved:
            previous = {item["fid"]: item for item in saved["fingers"]}
            if any(previous.get(item["fid"]) != item for item in current_records):
                raise RuntimeError(f"ID {key} has a new fingerprint while blocked; encrypted backup preserved.")
        else:
            store["users"][key] = {"uid": user.uid, "fingers": current_records}
            save_store(store)
        for finger in current:
            if not connection.delete_user_template(uid=user.uid, temp_id=finger.fid):
                raise RuntimeError(f"K30 rejected fingerprint removal for ID {key}.")
        if user_fingers(connection, user.uid):
            raise RuntimeError(f"ID {key} still has a fingerprint on the K30.")
        return f"blocked: removed {len(current)} fingerprint(s); encrypted backup retained"
    if not saved:
        if current:
            return "allowed: enrolled fingerprint present"
        return "waiting for fingerprint enrollment on K30"
    expected = saved["fingers"]
    if current:
        if snapshot(current) == expected:
            return "allowed: saved fingerprint already present"
        if len({finger.fid for finger in current}) != len(current):
            raise RuntimeError(f"ID {key} has duplicate finger slots; backup unchanged.")
        if not apply:
            return f"would back up {len(current)} newly enrolled fingerprint(s)"
        store["users"][key] = {"uid": user.uid, "fingers": snapshot(current)}
        save_store(store)
        return f"allowed: backed up {len(current)} newly enrolled fingerprint(s)"
    if not apply:
        return f"would restore {len(expected)} fingerprint(s)"
    connection.save_user_template(user, restore_fingers(user.uid, expected))
    if snapshot(user_fingers(connection, user.uid)) != expected:
        raise RuntimeError(f"Fingerprint restore readback failed for ID {key}.")
    return f"allowed: restored {len(expected)} fingerprint(s)"


def apply_deletions(connection, users, store, args, serial, token, site_token):
    result = call_api(args.url, serial, token, site_token, {"action": "pendingDeletions"})
    for reader_id in result["readerIds"]:
        if args.reader_id and reader_id != args.reader_id:
            continue
        key = str(reader_id)
        matches = [user for user in users if user.user_id == key]
        if len(matches) > 1:
            raise RuntimeError(f"ID {key} has duplicate K30 users; deletion paused.")
        if not args.apply:
            print(f"ID {key}: would delete K30 user and encrypted fingerprint backup", flush=True)
            continue
        if matches:
            user = matches[0]
            for finger in user_fingers(connection, user.uid):
                if not connection.delete_user_template(uid=user.uid, temp_id=finger.fid):
                    raise RuntimeError(f"K30 rejected fingerprint removal for ID {key}.")
            if user_fingers(connection, user.uid):
                raise RuntimeError(f"ID {key} still has fingerprints on the K30.")
            if not connection.delete_user(uid=user.uid):
                raise RuntimeError(f"K30 rejected user deletion for ID {key}.")
            if any(item.user_id == key for item in connection.get_users()):
                raise RuntimeError(f"ID {key} still exists on the K30.")
        if key in store["users"]:
            del store["users"][key]
            save_store(store)
        call_api(args.url, serial, token, site_token, {
            "action": "deletionApplied", "readerId": reader_id,
        })
        print(f"ID {key}: deleted from K30 and encrypted fingerprint backup", flush=True)
    return [user for user in connection.get_users() if user.user_id.isdecimal()]


def sync_once(args, serial, token, site_token):
    store = load_store(serial)
    connection = ZK(args.host, port=args.port, timeout=10, ommit_ping=True).connect()
    try:
        if connection.get_serialnumber().strip() != serial:
            raise RuntimeError("K30 serial mismatch; no changes made.")
        users = apply_deletions(
            connection, connection.get_users(), store, args, serial, token, site_token
        )
        candidates = call_api(args.url, serial, token, site_token, {
            "action": "pendingEnrollments"
        })["members"]
        if args.reader_id:
            candidates = [member for member in candidates if member["readerId"] == args.reader_id]
        users = create_pending_users(connection, users, candidates, args.apply)
        if args.reader_id:
            users = [user for user in users if user.user_id == str(args.reader_id)]
        else:
            users = [user for user in users if user.user_id.isdecimal()]
        pending_ids = {str(member["readerId"]) for member in candidates}
        users.sort(key=lambda user: (user.user_id not in pending_ids, int(user.user_id)))
        for offset in range(0, len(users), 90):
            batch = users[offset:offset + 90]
            result = call_api(args.url, serial, token, site_token, {
                "action": "permissions", "readerIds": [int(user.user_id) for user in batch]
            })
            permissions = {row["readerId"]: row for row in result["permissions"]}
            if len(permissions) != len(batch):
                raise RuntimeError("Incomplete permission response; no changes made.")
            for user in batch:
                permission = permissions[int(user.user_id)]
                try:
                    outcome = reconcile_user(connection, user, permission["allowed"], store, args.apply)
                    name_outcome = sync_name(connection, user, permission.get("name"), args.apply)
                    if name_outcome:
                        outcome += "; " + name_outcome
                    if not args.watch or LAST_STATUS.get(user.user_id) != outcome:
                        print(f"ID {user.user_id}: {outcome}", flush=True)
                    LAST_STATUS[user.user_id] = outcome
                    if args.apply and permission.get("name") is not None:
                        enrolled = bool(user_fingers(connection, user.uid)) or bool(
                            store["users"].get(user.user_id, {}).get("fingers")
                        )
                        if LAST_REPORTED.get(user.user_id) != enrolled:
                            call_api(args.url, serial, token, site_token, {
                                "action": "fingerprintStatus", "readerId": int(user.user_id),
                                "enrolled": enrolled,
                            })
                            LAST_REPORTED[user.user_id] = enrolled
                    if args.apply and not outcome.startswith("waiting for fingerprint enrollment on K30"):
                        if LAST_ACKNOWLEDGED.get(user.user_id) != permission["revision"]:
                            call_api(args.url, serial, token, site_token, {
                                "action": "acknowledge", "readerId": int(user.user_id),
                                "revision": permission["revision"],
                                "receiptId": str(uuid.uuid5(
                                    uuid.NAMESPACE_URL,
                                    f"gym-desk/k30/{serial}/{user.user_id}/{permission['revision']}/applied",
                                )), "outcome": "applied",
                            })
                            LAST_ACKNOWLEDGED[user.user_id] = permission["revision"]
                except Exception as error:
                    print(f"ID {user.user_id}: FAILED: {error}", file=sys.stderr, flush=True)
                    if args.apply:
                        try:
                            call_api(args.url, serial, token, site_token, {
                                "action": "acknowledge", "readerId": int(user.user_id),
                                "revision": permission["revision"],
                                "receiptId": str(uuid.uuid5(
                                    uuid.NAMESPACE_URL,
                                    f"gym-desk/k30/{serial}/{user.user_id}/{permission['revision']}/failed",
                                )), "outcome": "failed",
                            })
                        except Exception as report_error:
                            print(f"ID {user.user_id}: could not report sync failure: {report_error}", file=sys.stderr, flush=True)
                    raise
    finally:
        connection.disconnect()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--host", required=True)
    parser.add_argument("--port", type=int, default=4370)
    parser.add_argument("--url", default="http://127.0.0.1:5173/api/k30")
    parser.add_argument("--reader-id", type=int)
    parser.add_argument("--apply", action="store_true", help="Make changes; default previews only")
    parser.add_argument("--watch", action="store_true")
    parser.add_argument("--interval", type=int, default=2)
    args = parser.parse_args()
    url = urllib.parse.urlsplit(args.url)
    local = url.scheme == "http" and url.hostname in ("127.0.0.1", "localhost", "::1")
    if url.path != "/api/k30" or url.username or url.password or url.query or url.fragment or (not local and url.scheme != "https"):
        parser.error("Use a loopback HTTP or HTTPS Gym Desk /api/k30 URL.")
    if args.reader_id is not None and not 1 <= args.reader_id <= 2147483647:
        parser.error("--reader-id must be a positive numeric ID.")
    if args.watch and (not args.apply or args.interval < 2):
        parser.error("--watch requires --apply and --interval of at least 2 seconds.")
    serial = os.environ.get("K30_DEVICE_SERIAL", "")
    token = os.environ.get("K30_BRIDGE_TOKEN", "")
    site_token = os.environ.get("K30_SITES_TOKEN", "")
    if not serial or len(token) < 32:
        parser.error("Set K30_DEVICE_SERIAL and K30_BRIDGE_TOKEN.")
    try:
        single_instance = acquire_single_instance()
    except RuntimeError as error:
        parser.error(str(error))
    while True:
        try:
            sync_once(args, serial, token, site_token)
        except Exception as error:
            print(f"K30 fingerprint sync failed: {error}", file=sys.stderr, flush=True)
            if not args.watch:
                sys.exit(1)
        if not args.watch:
            return
        time.sleep(args.interval)


if __name__ == "__main__":
    main()
