#!/usr/bin/env python3
"""
Disposable PostgreSQL + Redis 20-way contention verification suite.
SAFETY GUARD: Refuses to run unless BMS_DISPOSABLE_DATABASE=yes and BMS_TEST_DSN are set explicitly.
"""
import concurrent.futures
import json
import os
import sys
import threading
import uuid
import requests

if os.environ.get("BMS_DISPOSABLE_DATABASE") != "yes" or not os.environ.get("BMS_TEST_DSN"):
    print("BLOCKED: Set BMS_DISPOSABLE_DATABASE=yes and BMS_TEST_DSN=<disposable postgres url> before running tests/postgres.py.")
    sys.exit(2)

BASE_URL = os.environ.get("BASE_URL", "http://127.0.0.1:8080").rstrip("/")
WS_URL = os.environ.get("WS_URL", "ws://127.0.0.1:8080/ws/live")
TEST_PASSWORD = os.environ.get("TEST_USER_PASSWORD", "PostgresTest!2026")
ADMIN_TOKEN = os.environ.get("ADMIN_TOKEN", "")


def register(name_prefix: str) -> dict:
    email = f"{name_prefix}_{uuid.uuid4().hex[:8]}@pgtest.local"
    r = requests.post(
        f"{BASE_URL}/api/v1/auth/register",
        json={"name": name_prefix, "email": email, "password": TEST_PASSWORD, "city": "Pune"},
        timeout=10,
    )
    assert r.status_code == 201, f"Register failed: {r.status_code} {r.text}"
    return r.json()


def main():
    import websocket  # imported only when guard passes

    ws_events = []
    ws_connected = threading.Event()

    def on_open(_ws):
        ws_connected.set()

    def on_message(_ws, msg):
        try:
            ws_events.append(json.loads(msg))
        except Exception:
            pass

    ws_app = websocket.WebSocketApp(WS_URL, on_open=on_open, on_message=on_message)
    t = threading.Thread(target=ws_app.run_forever, daemon=True)
    t.start()
    ws_connected.wait(timeout=5)

    # Identify a future showtime with available seats
    ev_resp = requests.get(f"{BASE_URL}/api/v1/events", timeout=10)
    assert ev_resp.status_code == 200
    events = ev_resp.json()["events"]
    assert events, "No events available in disposable database."
    ev_detail = requests.get(f"{BASE_URL}/api/v1/events/{events[0]['slug']}", timeout=10).json()
    show = ev_detail["showtimes"][0]
    seats = requests.get(f"{BASE_URL}/api/v1/events/{events[0]['id']}/seats?showtimeId={show['id']}", timeout=10).json()["seats"]
    target = next(s for s in seats if s["status"] == "AVAILABLE")

    users = [register(f"pguser{i}") for i in range(20)]
    tokens = [(u["token"], f"pgtok_{uuid.uuid4().hex[:12]}") for u in users]

    def attempt(idx: int):
        jwt_tok, lock_tok = tokens[idx]
        r = requests.post(
            f"{BASE_URL}/api/v1/seats/lock",
            headers={"Authorization": f"Bearer {jwt_tok}"},
            json={"showtimeId": show["id"], "seatIds": [target["id"]], "lockToken": lock_tok},
            timeout=15,
        )
        return idx, r.status_code, r.json()

    with concurrent.futures.ThreadPoolExecutor(max_workers=20) as pool:
        results = list(pool.map(attempt, range(20)))

    winners = [res for res in results if res[1] == 200 and res[2].get("ok")]
    conflicts = [res for res in results if res[1] == 409]
    print(f"20-way hold race on {target['seatLabel']}: winners={len(winners)} conflicts={len(conflicts)}")
    assert len(winners) == 1, f"Expected exactly 1 winner, got {len(winners)}: {results}"
    assert len(conflicts) == 19, f"Expected 19 conflicts, got {len(conflicts)}"

    win_idx = winners[0][0]
    win_jwt, win_lock_tok = tokens[win_idx]
    other_idx = (win_idx + 1) % 20
    other_jwt, other_lock_tok = tokens[other_idx]

    # Cross-account release MUST fail
    bad_rel = requests.delete(
        f"{BASE_URL}/api/v1/seats/lock",
        headers={"Authorization": f"Bearer {other_jwt}"},
        json={"showtimeId": show["id"], "seatIds": [target["id"]], "lockToken": other_lock_tok},
        timeout=10,
    )
    assert bad_rel.status_code == 403, f"Expected 403 on cross-account release, got {bad_rel.status_code}"

    # Owner release MUST succeed
    ok_rel = requests.delete(
        f"{BASE_URL}/api/v1/seats/lock",
        headers={"Authorization": f"Bearer {win_jwt}"},
        json={"showtimeId": show["id"], "seatIds": [target["id"]], "lockToken": win_lock_tok},
        timeout=10,
    )
    assert ok_rel.status_code == 200, f"Expected 200 on owner release, got {ok_rel.status_code}"

    ws_app.close()
    assert any(e.get("type") in ("seats_locked", "seats_released") for e in ws_events), (
        f"Expected WebSocket invalidation events, received: {ws_events}"
    )
    print("PASS: postgres.py 20-way hold race, cross-account release block, owner release & WS invalidation.")


if __name__ == "__main__":
    main()
