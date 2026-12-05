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

## Tests

The app stays a single self-contained `index.html`. Tests live in `tests/` and load the sync engine straight from it:

```
cd tests
node --test sync-engine.test.mjs                 # unit tests, no install needed
npm install && npx playwright install chromium
node --test sync-e2e.test.mjs                    # two simulated devices in a real browser
```

Have fun.
