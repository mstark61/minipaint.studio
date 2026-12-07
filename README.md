# minipaint.studio
Miniature Painting Tracker and Paint Inventory System

Open Index.html. That is it.

JSON file holds data and can be synced to Google Drive or iCloud for use across multiple devices. Use smart merge!

## How Smart Merge works

Every save remembers *when* each thing last changed: each field of a job, each checked step, each time log, each paint's stock, and each deletion. When you merge a sync file from another device:

- For anything edited on both devices, the most recent edit wins, field by field. Different edits to the same job (say, notes on one device and status on the other) are both kept.
- Deleting something, unchecking a step or removing a time log carries over to the other device instead of coming back.
- Work done on both devices at once (time logged, steps checked off, new jobs) is combined.
- Before anything is applied you see a preview of what will be added, updated and removed, and a restore point is saved.

With a **linked sync file**, *Sync Now* pulls in changes from other devices (after you review them) and saves the result back to the file. Auto-save pauses, rather than overwriting, if the file has changes from another device that you haven't merged yet.

Files saved by older versions still merge safely: anything without timestamps is combined from both sides, as before.

## Recipe from a photo

On the **Recipes & Mixes** tab, tap **📷 From Photo** (or **📷 Build Recipe from This Photo** in a job's Photo Studio). Take a picture with your phone, pick a saved photo, or paste a screenshot.

1. Optionally tap something white or grey (a base rim, primer, a grey card) so the app can correct the photo's color cast. Box art and edited photos especially benefit.
2. Tap the middle of each painted part, or tap one of the main-color chips. The app outlines the part and reads its real shadow, midtone and highlight from the photo.
3. Pick a **Recipe brand**, set how close is **close enough** with the slider, and choose *Shadow · Midtone · Highlight* or *Detailed steps*.
4. Each step is matched to paints you own. If none is close enough it tries a mix of two of your paints, and only then suggests one paint to buy. Nothing goes on your shopping list unless you tap **+ Shopping list**.
5. Save. The recipe keeps a small (about 10–20 KB) thumbnail of the photo with the parts outlined.

Everything runs in your browser. Photos are never uploaded anywhere.

## Convert a recipe to your paints

**🔄 Convert to My Paints** (on any recipe) and **🔄 Load with My Paints** (on any preset scheme) rewrite each step using paints you own, with the same brand dropdown and closeness slider. Paint types are kept: washes are only swapped for washes, contrast paints for contrast paints, metallics for metallics. It saves a copy by default so the original stays as a reference. Paints marked *Out / Need* don't count as owned.

## Blend Ladder

Tap **🎚 Blend Ladder**, pick a dark paint and a light one (or let it suggest one), and optionally a middle paint. It builds a 3 to 7 step ladder using simple wet-palette ratios like 2:1, spaced evenly in color, and tells you when a paint you already own matches a mixed step. Save it as a new recipe or add it to an existing one.

## Mix Finder

Tap **🎯 Mix Finder** in Recipes and set a target color: use the color picker, type a hex code, search any paint in the catalog (handy for paints you don't own), tap a spot on a photo, or use the screen eyedropper on desktop Chrome/Edge. It tries mixes of 2 to 5 of your in-stock base and layer paints in small part ratios (like 3 : 1 : 1) and shows the best few with the target and predicted mix side by side, a match score (CIEDE2000 ΔE), and tips such as "add the black last". Mixing is predicted with a pigment model (spectral reflectance + Kubelka-Munk, data from spectral.js, MIT) rather than averaging RGB, so blue and yellow make green. It's a starting point: test a small mix on your palette. Save any result as a recipe step.

## Rack Audit & Rack Map

On the **Paint Rack**, tap **✅ Rack Audit** to go through your paints one at a time and tap (or swipe) **In stock**, **Low** or **Out**. You can stop and resume, and the summary lets you undo everything. Paints marked Out go on your Shopping List.

Tap **🎨 Rack Map** to see your owned paints plotted on a **Hue × Lightness Coverage Map** (tap any empty gap cell for Master Catalog suggestions you can add straight to your shopping list) and a **Near-Duplicates** tab that flags perceptually close paints within the same finish family using CIEDE2000.

## Session Prep ("Pull These Paints")

Inside any paint job (or from **At the Desk** Focus Mode), tap **🧰 Pull Paints** to get a consolidated checklist of every bottle needed for the remaining steps, grouped by brand or finish. Check bottles off as you pull them onto your desk, and swap any **Low** or **Out** paint to your closest owned in-stock equivalent in one tap.

## Photo Studio Contrast & Value Analyzer

In a job's **Photo Studio Inspector**, switch between **Color**, **Luminance**, **3-Band Notan**, **5-Band Value**, **Saturation** heat map, **Squint** (tabletop distance blur), and **Contrast**. A live **Value & Contrast Check** strip below the photo breaks down shadow/midtone/highlight balance and dynamic range.

## Printable Desk Cards & Zero-Backend Recipe QR Codes

On any recipe in **Recipes & Mixes**:

- Tap **🖨 Print Card** for a clean, ink-friendly desk reference sheet with color swatches, ratios, techniques, and notes.
- Tap **📱 Share / QR** to generate a scannable QR code and compressed `#recipe=...` link (plus portable JSON download) that anyone can open to import the scheme directly — no server or account required.

## Achievements

Tap the 🏆 in the header (or **View all** on Stats & Momentum) to see 100 video-game style achievements in nine categories: minis painted, paint jobs, colors, recipes, paint rack, time, streaks, photos and armies. Each is Bronze, Silver, Gold or Platinum and adds to your Hobby Score. They are worked out from the data the app already keeps, so past work counts: the first time the app opens with this feature, everything you have already earned unlocks at once. New unlocks pop up as you paint. Once earned, an achievement stays earned, and unlocks sync between devices with Smart Merge (the earliest unlock date wins). A few are secret until you find them.

## Tests

The app stays a single self-contained `index.html`. Tests live in `tests/` and load modules straight from it:

```
cd tests
node --test sync-engine.test.mjs photo-palette.test.mjs feature-pack.test.mjs   # unit tests, no install needed
npm install && npx playwright install chromium
node --test sync-e2e.test.mjs                    # two simulated devices in a real browser
node --test photo-recipe-e2e.test.mjs            # photo recipes and conversions in a real browser
node --test paint-tools-e2e.test.mjs rack-audit-e2e.test.mjs   # Blend Ladder, Rack Audit
node --test mix-finder-e2e.test.mjs                             # Mix Finder
node --test feature-pack-e2e.test.mjs            # Pull Paints, Rack Map, Photo Analyzer, Backlog, QR/Print
```

Have fun.
