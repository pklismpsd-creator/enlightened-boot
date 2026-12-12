# Enlightened Booth — Design (MVP)

## Intent
A photo-booth web page for the general public: take or upload up to 3 photos, have them placed into the "Enlightened booth" ticket frame, download one PNG. Modeled on retro-photo-booth.vercel.app (flow only; all art is the user's own).

## Goals
- Camera mode: 3 shots, 3-second countdown before each shot, indicator 1/3 · 2/3 · 3/3, retake any slot.
- Upload mode: pick 1–3 images; fewer than 3 are repeated in order to fill the slots (1 → A,A,A; 2 → A,B,A).
- Result: frame composited over the photos, download as PNG. Choice of transparent or cream (#F2E8DC) background outside the frame.
- Fun "printing" animation between capture and result (~2.5 s).
- If the camera fails or is refused: a clear Thai message plus a button that switches to upload.

## Non-goals (MVP)
Template chooser (only one frame), "add a background" step, server, accounts, sharing to social, filters/stickers.

## Anti-goals
Photos must never leave the device (no uploads, no analytics on images). Must not break on phones.

## Constraints
- Static files only; hosted on GitHub Pages (HTTPS required for camera).
- Frame: `frame-01.png`, 1200×1956, slots (x, y, w, h): (302,322,485,369), (302,728,485,369), (302,1135,485,369). Slot windows are transparent with rounded corners; photos are drawn UNDER the frame, cropped "cover"-style and centred.
- Front camera preview is mirrored; the saved photo is mirrored too (matches what the user saw).
- Palette from frame: maroon #7D0C1E, cream #F2E8DC. UI text Thai, brand name English.

## Approaches considered
1. **Single static page (HTML + JS + 2 images), canvas compositing in browser — chosen.** Zero cost, private, fits GitHub Pages.
2. React/Vite app like the reference — more tooling than one frame needs.
3. Server-side compositing — sends photos off-device; violates anti-goal.

## Left to the builder
Exact animation styling, button copy wording, fonts (Google Fonts allowed).
