#!/usr/bin/env python3
"""Read K30 punches and upload them to the Gym Desk bridge."""
import argparse
import hashlib
import json
import os
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from zoneinfo import ZoneInfo

from zk import ZK

INDIA = ZoneInfo("Asia/Kolkata")


def event_id(record):
    # The terminal exposes no unique event number. Identical records within the
    # same second are indistinguishable and intentionally collapse to one.
    identity = [
        str(record.user_id),
        record.timestamp.isoformat(timespec="seconds"),
        record.status,
        record.punch,
    ]
    encoded = json.dumps(identity, separators=(",", ":")).encode()
    return hashlib.sha256(encoded).hexdigest()


def punch_from_record(record):
    try:
        reader_id = int(record.user_id)
    except (TypeError, ValueError):
        raise RuntimeError("The terminal returned a non-numeric user ID; no record sent.") from None
    if not 1 <= reader_id <= 2147483647:
        raise RuntimeError("The terminal returned an unsupported user ID; no record sent.")
    return {
        "eventId": event_id(record),
        "readerId": reader_id,
        "at": record.timestamp.replace(tzinfo=INDIA).astimezone(timezone.utc).isoformat(),
    }


def upload(url, serial, token, site_token, punches):
    headers = {
        "Content-Type": "application/json",
        "Authorization": "Bearer " + token,
        "X-K30-Serial": serial,
    }
    if site_token:
        headers["OAI-Sites-Authorization"] = "Bearer " + site_token
    request = urllib.request.Request(
        url, data=json.dumps({"action": "attendance", "punches": punches}).encode(),
        headers=headers, method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=15) as response:
            return json.load(response)
    except urllib.error.HTTPError as error:
        raise RuntimeError(f"Gym Desk rejected the batch (HTTP {error.code})") from error


def watch_live(args, serial, token, site_token):
    """Send a terminal event immediately; the log scanner backfills missed events."""
    while True:
        connection = None
        try:
            connection = ZK(args.host, port=args.port, timeout=10, ommit_ping=True).connect()
            if connection.get_serialnumber().strip() != serial:
                raise RuntimeError("Device serial does not match K30_DEVICE_SERIAL.")
            clock_skew = abs((datetime.now() - connection.get_time()).total_seconds())
            if clock_skew > 120:
                raise RuntimeError(f"Device clock differs from this computer by {clock_skew:.0f} seconds.")
            print("K30 live check-in listener connected.", flush=True)
            for record in connection.live_capture(new_timeout=2):
                if record is None:
                    continue
                punch = punch_from_record(record)
                result = upload(args.url, serial, token, site_token, [punch])
                print(f"Live check-in for reader ID {punch['readerId']}: {result['inserted']} new.", flush=True)
            raise RuntimeError("K30 live check-in listener stopped.")
        except Exception as error:
            print(f"K30 live listener failed: {error}; retrying.", file=sys.stderr, flush=True)
        finally:
            if connection:
                connection.disconnect()
        time.sleep(2)


def sync_once(args, serial, token, site_token, last_event_id=None):
    device = ZK(args.host, port=args.port, timeout=10, ommit_ping=True)
    connection = None
    try:
        connection = device.connect()
        actual_serial = connection.get_serialnumber().strip()
        if actual_serial != serial:
            raise RuntimeError("Device serial does not match K30_DEVICE_SERIAL; no records sent.")
        clock_skew = abs((datetime.now() - connection.get_time()).total_seconds())
        if clock_skew > 120:
            raise RuntimeError(f"Device clock differs from this computer by {clock_skew:.0f} seconds; no records sent.")
        records = connection.get_attendance() or []
    finally:
        if connection:
            connection.disconnect()

    punches = [punch_from_record(record) for record in records]

    total = len(punches)
    if args.watch and last_event_id:
        matches = [index for index, punch in enumerate(punches) if punch["eventId"] == last_event_id]
        if matches:
            punches = punches[matches[-1] + 1:]
    if punches or not args.watch:
        print(f"Read {total} punches from the verified terminal; {len(punches)} new.")
    if not args.send:
        print("Read-only check complete. Add --send to import these punches.")
        return
    inserted = duplicates = 0
    for offset in range(0, len(punches), 50):
        result = upload(args.url, serial, token, site_token, punches[offset:offset + 50])
        inserted += result["inserted"]
        duplicates += result["duplicates"]
    if punches or not args.watch:
        print(f"Imported {inserted} punches; {duplicates} already existed.")
    return punches[-1]["eventId"] if punches else last_event_id


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--host", required=True, help="K30 IP address")
    parser.add_argument("--port", type=int, default=4370)
    parser.add_argument("--url", default="http://127.0.0.1:5173/api/k30")
    parser.add_argument("--send", action="store_true", help="Upload punches; default only reads the machine")
    parser.add_argument("--watch", action="store_true", help="Keep syncing until stopped")
    parser.add_argument("--interval", type=int, default=5, help="Seconds between syncs in watch mode (minimum 5)")
    args = parser.parse_args()

    serial = os.environ.get("K30_DEVICE_SERIAL", "")
    token = os.environ.get("K30_BRIDGE_TOKEN", "")
    site_token = os.environ.get("K30_SITES_TOKEN", "")
    url = urllib.parse.urlsplit(args.url)
    local = url.scheme == "http" and url.hostname in ("127.0.0.1", "localhost", "::1")
    if url.path != "/api/k30" or url.username or url.password or url.query or url.fragment or (not local and url.scheme != "https"):
        parser.error("Use a loopback HTTP or HTTPS Gym Desk /api/k30 URL.")
    if not serial or (args.send and len(token) < 32):
        parser.error("Set K30_DEVICE_SERIAL and, for --send, K30_BRIDGE_TOKEN in the environment.")
    if args.watch and (not args.send or args.interval < 5):
        parser.error("--watch requires --send and --interval of at least 5 seconds.")

    if not args.watch:
        sync_once(args, serial, token, site_token)
        return
    threading.Thread(target=watch_live, args=(args, serial, token, site_token), daemon=True).start()
    last_event_id = None
    while True:
        try:
            last_event_id = sync_once(args, serial, token, site_token, last_event_id)
        except Exception as error:
            print(f"K30 sync failed: {error}", file=sys.stderr)
        time.sleep(args.interval)


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        print(f"K30 sync failed: {error}", file=sys.stderr)
        sys.exit(1)
