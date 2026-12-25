#!/usr/bin/env python3
"""
Playwright Chromium staff & admin verification suite for BookMySeat AI.
Checks Admin sign-in, role-gated navigation, Gate Scanner, Fraud Monitor simulator,
Pricing & Live vs Sample revenue analytics, Observability & disposable concurrency check,
and Integrations status across 390, 768, and 1440 px viewports.
"""
import os
import sys
from playwright.sync_api import sync_playwright

UI_URL = os.environ.get("UI_URL", "http://127.0.0.1:3000").rstrip("/")
VIEWPORTS = [(390, 844), (768, 1024), (1440, 900)]


def check_layout(page, label: str, errors: list):
    for w, h in VIEWPORTS:
        page.set_viewport_size({"width": w, "height": h})
        page.wait_for_timeout(200)
        overflow = page.evaluate("() => document.documentElement.scrollWidth > window.innerWidth + 1")
        if overflow:
            errors.append(f"Horizontal overflow on {label} at {w}x{h}")


def main():
    console_errors = []
    layout_errors = []

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        context = browser.new_context()
        page = context.new_page()
        page.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)

        page.goto(f"{UI_URL}/", wait_until="networkidle")
        page.get_by_role("button", name="Sign in", exact=True).click()
        page.get_by_text("Ananya Verma").click()
        page.wait_for_timeout(700)
        assert page.get_by_text("ADMIN").first.is_visible()

        # Staff Gate Scanner
        page.goto(f"{UI_URL}/verify", wait_until="networkidle")
        check_layout(page, "verify", layout_errors)
        page.get_by_role("button", name="Test Forged Pass").click()
        page.wait_for_timeout(600)
        assert page.get_by_text("FORGED").first.is_visible()

        # Fraud Console (non-persistent simulator)
        page.goto(f"{UI_URL}/admin/fraud", wait_until="networkidle")
        check_layout(page, "admin/fraud", layout_errors)
        page.get_by_role("button", name="Simulate Risk Score").click()
        page.wait_for_timeout(800)
        assert page.get_by_text("Simulated only").first.is_visible()

        # Organizer Pricing & Revenue Separation
        page.goto(f"{UI_URL}/organizer/pricing", wait_until="networkidle")
        check_layout(page, "organizer/pricing", layout_errors)
        assert page.get_by_text("Live Revenue").first.is_visible()
        assert page.get_by_text("Demo Simulation").first.is_visible()

        # Admin Observability & Disposable 20-Thread Check
        page.goto(f"{UI_URL}/admin/observability", wait_until="networkidle")
        check_layout(page, "admin/observability", layout_errors)
        page.get_by_role("button", name="Run Check").click()
        page.wait_for_timeout(1200)
        assert page.get_by_text("Winners (200)").first.is_visible()

        # Integrations Status
        page.goto(f"{UI_URL}/integrations", wait_until="networkidle")
        check_layout(page, "integrations", layout_errors)
        assert page.get_by_text("Razorpay Payments").first.is_visible()

        browser.close()

    if layout_errors or console_errors:
        print("LAYOUT ERRORS:", layout_errors)
        print("CONSOLE ERRORS:", console_errors)
        sys.exit(1)
    print("PASS: staff.py admin & organizer flows verified across 390, 768, and 1440 px!")


if __name__ == "__main__":
    main()
