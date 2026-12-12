# Enlightened Booth Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Static photo-booth page: 3 shots or 1–3 uploads → composited into the Enlightened ticket frame → PNG download.

**Architecture:** `index.html` (screens + styles) and `booth.js`. Pure logic (slot filling, cover-crop math) lives in `booth-core.js` as plain functions so it can be unit-tested in Node. Compositing uses one `<canvas>` at frame size.

**Tech Stack:** Vanilla HTML/CSS/JS, Canvas 2D, getUserMedia. Tests: Node `node --test` for core; Playwright Chromium with `--use-fake-device-for-media-stream` for end-to-end.

**Spec:** `docs/2026-12-13-enlightened-booth-design.md`

## Global Constraints
- Frame `assets/frame-01.png` 1200×1956; SLOTS = [[302,322,485,369],[302,728,485,369],[302,1135,485,369]].
- Countdown 3 s per shot. Max 3 uploads; fewer are repeated in order.
- No network requests except the page's own files and Google Fonts.
- Colours #7D0C1E / #F2E8DC. Thai UI copy.

## Review Focus
1. Camera refused / no camera → Thai message + "อัปโหลดรูปแทน" button works.
2. User selects more than 3 files → first 3 used, short notice shown.
3. Portrait phone photo (3:4) into 4:3 slot → cover crop centred, no stretching.
4. Very large upload (12 MP HEIC/JPEG) → downscaled before drawing; page stays responsive. Non-image file → ignored with notice.
5. Retake one slot after all 3 shots → only that slot changes.

---

### Task 1: Core logic
**Files:** Create `booth-core.js`, `tests/core.test.mjs`
**Interfaces — Produces:** `fillSlots(images: T[], n=3): T[]`; `coverRect(srcW, srcH, dstW, dstH): {sx, sy, sw, sh}`
- [ ] Tests: `fillSlots([a])→[a,a,a]`, `fillSlots([a,b])→[a,b,a]`, `fillSlots([a,b,c,d])→[a,b,c]`, `fillSlots([])` throws; `coverRect(3000,4000,485,369)` → sw=3000, sh≈2282, sx=0, sy≈859; `coverRect(4000,3000,485,369)` keeps full height, crops width centred.
- [ ] Run `node --test tests` → FAIL; implement; → PASS.

### Task 2: Page + compositing + flows
**Files:** Create `index.html`, `booth.js`, `assets/frame-01.png`, `assets/home.webp`
**Interfaces — Consumes:** Task 1. **Produces:** `renderStrip(photos: CanvasImageSource[], bg: 'transparent'|'cream'): HTMLCanvasElement`
- Screens: home → choose (camera / upload) → capture (live mirrored video, countdown 3-2-1, 1/3…, thumbnails with retake) → printing (~2.5 s) → result (preview, bg toggle, Download PNG, start over).
- [ ] E2E (Playwright, fake camera): full camera flow produces download PNG 1200×1956 whose slot-centre pixels are not the transparent value and frame pixel (100,100) equals maroon.
- [ ] E2E: upload 1 image → result; upload 4 → notice + 3 used; camera denied (no fake-device flag, permission blocked) → message + switch-to-upload button works.
- [ ] E2E: no requests to hosts other than the page origin and fonts.googleapis/gstatic.

### Task 3: Verify & deliver
- [ ] Screenshots of each screen at 390×844 (phone) and 1280×800; check visually.
- [ ] Copy folder `enlightened-booth/` into the user's folder; write README (Thai) with GitHub Pages steps.
