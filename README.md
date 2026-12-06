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

## Achievements

Tap the 🏆 in the header (or **View all** on Stats & Momentum) to see 58 video-game style achievements in nine categories: minis painted, paint jobs, colors, recipes, paint rack, time, streaks, photos and armies. Each is Bronze, Silver, Gold or Platinum and adds to your Hobby Score. They are worked out from the data the app already keeps, so past work counts: the first time the app opens with this feature, everything you have already earned unlocks at once. New unlocks pop up as you paint. Once earned, an achievement stays earned, and unlocks sync between devices with Smart Merge (the earliest unlock date wins). A few are secret until you find them.

## Tests

The app stays a single self-contained `index.html`. Tests live in `tests/` and load the sync engine straight from it:

```
cd tests
node --test sync-engine.test.mjs photo-palette.test.mjs   # unit tests, no install needed
npm install && npx playwright install chromium
node --test sync-e2e.test.mjs                    # two simulated devices in a real browser
node --test photo-recipe-e2e.test.mjs            # photo recipes and conversions in a real browser
```

Have fun.
