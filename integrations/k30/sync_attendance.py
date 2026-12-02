#!/usr/bin/env python3
"""Read K30 punches and upload them to the Gym Desk bridge."""
import argparse
import hashlib
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from datetime import timezone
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


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--host", required=True, help="K30 IP address")
    parser.add_argument("--port", type=int, default=4370)
    parser.add_argument("--url", default="http://127.0.0.1:5178/api/k30")
    parser.add_argument("--send", action="store_true", help="Upload punches; default only reads the machine")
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

    device = ZK(args.host, port=args.port, timeout=10, ommit_ping=True)
    connection = None
    try:
        connection = device.connect()
        actual_serial = connection.get_serialnumber().strip()
        if actual_serial != serial:
            raise RuntimeError("Device serial does not match K30_DEVICE_SERIAL; no records sent.")
        records = connection.get_attendance()
    finally:
        if connection:
            connection.disconnect()

    punches = []
    for record in records:
        try:
            reader_id = int(record.user_id)
        except (TypeError, ValueError):
            raise RuntimeError("The terminal returned a non-numeric user ID; no records sent.") from None
        if not 1 <= reader_id <= 2147483647:
            raise RuntimeError("The terminal returned an unsupported user ID; no records sent.")
        punches.append({
            "eventId": event_id(record),
            "readerId": reader_id,
            "at": record.timestamp.replace(tzinfo=INDIA).astimezone(timezone.utc).isoformat(),
        })

    print(f"Read {len(punches)} punches from the verified terminal.")
    if not args.send:
        print("Read-only check complete. Add --send to import these punches.")
        return
    inserted = duplicates = 0
    for offset in range(0, len(punches), 50):
        result = upload(args.url, serial, token, site_token, punches[offset:offset + 50])
        inserted += result["inserted"]
        duplicates += result["duplicates"]
    print(f"Imported {inserted} punches; {duplicates} already existed.")


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        print(f"K30 sync failed: {error}", file=sys.stderr)
        sys.exit(1)
