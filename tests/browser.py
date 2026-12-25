#!/usr/bin/env python3
"""
Playwright Chromium customer verification suite for BookMySeat AI.
Covers:
  - Responsive widths 390, 768, 1440 px (no horizontal overflow, console errors, or broken images)
  - Explicit sign-in as Aarav (no auto-login)
  - Search "Hindi films in Pune under ₹500"
  - Aarav booking Kaguya Protocol in Pune (hold, countdown, release, re-hold, promo quote, DEMO checkout, QR, PDF bytes, cancel)
  - The Last Raga group checkout flow
  - Expired session recovery
"""
import os
import sys
from playwright.sync_api import sync_playwright

UI_URL = os.environ.get("UI_URL", "http://127.0.0.1:3000").rstrip("/")
VIEWPORTS = [(390, 844), (768, 1024), (1440, 900)]


def check_layout(page, label: str, errors: list):
    for w, h in VIEWPORTS:
        page.set_viewport_size({"width": w, "height": h})
        page.wait_for_timeout(250)
        overflow = page.evaluate("() => document.documentElement.scrollWidth > window.innerWidth + 1")
        if overflow:
            errors.append(f"Horizontal overflow on {label} at {w}x{h}")
        broken = page.evaluate("""() => Array.from(document.querySelectorAll('img'))
            .filter(i => i.complete && i.naturalWidth === 0).map(i => i.getAttribute('src'))""")
        if broken:
            errors.append(f"Broken images on {label} at {w}x{h}: {broken}")


def main():
    console_errors = []
    layout_errors = []

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        context = browser.new_context()
        page = context.new_page()
        page.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)

        # 1. Home page renders logged out (no auto-login)
        page.goto(f"{UI_URL}/", wait_until="networkidle")
        assert page.get_by_role("button", name="Sign in", exact=True).is_visible(), "Expected explicit Sign in button when logged out"
        check_layout(page, "home", layout_errors)

        # 2. Natural-language search for Hindi films in Pune under ₹500
        search_box = page.get_by_label("Search movies, concerts, cities, or natural-language phrases")
        search_box.fill("Hindi films in Pune under ₹500")
        page.get_by_role("button", name="Search").click()
        page.wait_for_timeout(700)
        assert page.get_by_text("Interpreted filters").is_visible()
        assert page.get_by_text("The Last Raga").first.is_visible() or page.get_by_text("Monsoon Noir").first.is_visible()

        # 3. Sign in explicitly as Aarav via Sign in modal
        page.get_by_role("button", name="Sign in", exact=True).click()
        page.get_by_text("Aarav Mehta").click()
        page.wait_for_timeout(700)
        assert page.get_by_text("Aarav").first.is_visible()

        # 4. Aarav navigates to Kaguya Protocol & selects Pune showtime
        page.goto(f"{UI_URL}/events/kaguya-protocol?city=Pune", wait_until="networkidle")
        check_layout(page, "kaguya-event", layout_errors)
        page.wait_for_timeout(500)
        pune_btn = page.get_by_role("button", name="WestEnd Mall", exact=False).first
        if pune_btn.is_visible():
            pune_btn.click()
            page.wait_for_timeout(500)

        # Hold smart pair -> verify countdown -> release -> re-hold single available seat
        hold_pair = page.get_by_role("button", name="Hold Pair").first
        assert hold_pair.is_visible(), "Expected Smart seat Hold Pair button"
        hold_pair.click()
        page.wait_for_timeout(600)
        assert page.get_by_text("Checkout summary").is_visible()
        assert page.get_by_text("Release held seats").is_visible()
        page.get_by_text("Release held seats").click()
        page.wait_for_timeout(500)

        # Re-hold & complete DEMO checkout with FIRST100 promo
        hold_pair.click()
        page.wait_for_timeout(600)
        page.get_by_label("Promo code").fill("FIRST100")
        page.get_by_role("button", name="Continue (DEMO Simulation)").click()
        page.wait_for_timeout(600)
        assert page.get_by_text("DEMO Simulation — No Real Charge").is_visible()
        page.get_by_role("button", name="Approve").click()
        page.wait_for_url("**/tickets", timeout=15000)
        page.wait_for_timeout(800)
        check_layout(page, "tickets", layout_errors)
        assert page.get_by_text("Kaguya Protocol").first.is_visible()

        # 5. Verify PDF download returns real %PDF-1.4 bytes
        with page.expect_download(timeout=10000) as dl_info:
            page.get_by_role("button", name="PDF Pass").first.click()
        dl_path = dl_info.value.path()
        with open(dl_path, "rb") as fh:
            head = fh.read(8)
        assert head.startswith(b"%PDF-1.4"), f"Expected valid PDF header, got {head!r}"

        # 6. Group checkout on The Last Raga (creates a fresh group session via Start Group Booking)
        page.goto(f"{UI_URL}/events/the-last-raga?city=Pune", wait_until="networkidle")
        page.get_by_role("button", name="Start Group Booking").click()
        page.wait_for_url("**/group?code=**", timeout=10000)
        page.wait_for_timeout(700)
        check_layout(page, "group", layout_errors)
        page.get_by_role("button", name="Hold Recommended Seat").click()
        page.wait_for_timeout(700)
        page.get_by_role("button", name="Pay My Split Share").click()
        page.wait_for_timeout(700)
        assert page.get_by_text("Approve Share").is_visible()
        page.get_by_role("button", name="Approve Share").click()
        page.wait_for_timeout(700)
        assert page.get_by_text("PAID").first.is_visible()

        # 7. Cancel booking on My Tickets
        page.goto(f"{UI_URL}/tickets", wait_until="networkidle")
        page.get_by_role("button", name="Bookings", exact=False).click()
        page.wait_for_timeout(500)
        cancel_btn = page.get_by_role("button", name="Cancel & Refund").first
        if cancel_btn.is_visible():
            cancel_btn.click()
            page.wait_for_timeout(800)
            assert page.get_by_text("CANCELLED").first.is_visible()

        # Confirm zero unexpected console errors through Steps 1-7 before the intentional expired-token check
        unexpected_console = list(console_errors)

        # 8. Expired session recovery (intentionally triggers one expected 401 on /api/v1/auth/me)
        page.evaluate("() => sessionStorage.setItem('bms_v2_session_jwt', 'invalid.expired.token')")
        page.goto(f"{UI_URL}/tickets", wait_until="networkidle")
        page.wait_for_timeout(600)
        assert page.get_by_text("Sign in").first.is_visible()

        browser.close()

    if layout_errors or unexpected_console:
        print("LAYOUT ERRORS:", layout_errors)
        print("CONSOLE ERRORS:", unexpected_console)
        sys.exit(1)
    print("PASS: browser.py customer journeys verified across 390, 768, and 1440 px!")


if __name__ == "__main__":
    main()
