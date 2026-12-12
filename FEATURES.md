# Squad Bench: Complete Feature List

Squad Bench tracks miniature painting projects and manages a paint inventory. The whole app is one `index.html` file. It works offline, runs entirely on your device, and needs no account or server.

---

## Contents

1. [Platform, storage & install](#1-platform-storage--install)
2. [Navigation, header & shortcuts](#2-navigation-header--shortcuts)
3. [Home: paint jobs](#3-home-paint-jobs)
4. [Job Detail Studio](#4-job-detail-studio)
5. [Photos: Photo Studio, Before/After](#5-photos)
6. [Painting Queue](#6-painting-queue)
7. ["At the Desk" Focus Mode](#7-at-the-desk-focus-mode)
8. [Session timer & time tracking](#8-session-timer--time-tracking)
   - [Start session wizard](#start-session-wizard)
9. [Recipes & Mixes](#9-recipes--mixes)
10. [Recipe tools & Tools tab: From Photo, Convert, Blend Ladder, Mix Finder, Paste / write recipe](#10-recipe-tools)
11. [Recipe sharing: QR, link, print card, JSON](#11-recipe-sharing)
12. [Paint Rack, Shopping List & Master Catalog](#12-paint-rack-shopping-list--master-catalog)
13. [Rack Audit & Rack Map](#13-rack-audit--rack-map)
14. [Session Prep ("Pull Paints")](#14-session-prep-pull-paints)
15. [Stats & Momentum](#15-stats--momentum)
16. [Achievements](#16-achievements)
17. [Folders & army points goals](#17-folders--army-points-goals)
18. [Multi-device sync, Smart Merge & backups](#18-multi-device-sync-smart-merge--backups)
19. [Color science engine](#19-color-science-engine)
20. [Built-in data: catalog, presets, techniques](#20-built-in-data)
21. [Design, responsiveness & accessibility](#21-design-responsiveness--accessibility)
22. [Tests & CI](#22-tests--ci)

---

## 1. Platform, storage & install

**Single file, works offline**
- To run it, open `index.html`. There is no build step, no dependencies, no CDN and no external fonts.
- All processing, including photos, happens in the browser. Nothing is uploaded.

**Storage**
- The app stores data locally, with no server. It uses IndexedDB first, then falls back to localStorage, then to session memory only.
- The header line under the app name shows the linked file and sync status. The storage mode ("Device IndexedDB", "Browser LocalStorage" or "Session Memory") is shown under Data → Active Storage; the header only mentions it when the app falls back to Session Memory, where nothing is saved between visits.
- The app asks the browser for persistent storage, so the browser is less likely to delete your data.

**Automatic data migration**
- v1 files and hand-edited files are accepted. Missing fields are filled in and hex colors are normalized.
- If a paint has no type, the app works it out from the name or range (for example "wash", "gold", "speedpaint" or "xpress").
- Old single-paint recipe steps become mix components.
- Legacy job status words are mapped to the current stages (for example "wip" becomes Base Color and "finished" becomes Complete).

**Installable PWA**
- Name: Squad Bench. Short name: Squad Bench. Icons are 192 px, 512 px, 512 px maskable and SVG. The theme is dark (#060911) and any screen orientation works.
- The service worker (`squadbench-shell-v14`):
  - Loads the page from the network first, with a 3-second timeout before it falls back to the cached copy.
  - Serves icons and the manifest from the cache first.
  - Never caches sync JSON or user files.
  - Shows an offline fallback page if nothing has been cached yet.
  - Deletes old caches automatically.
- When a new version is found, a "A new version of Squad Bench is ready" banner appears with a Reload button. After an update, a "Squad Bench was updated" banner appears.
- On iPhone and iPad, a one-time tip explains how to install: Share, then Add to Home Screen.
- The service worker only registers over HTTPS or localhost. Opening the file directly also works.

## 2. Navigation, header & shortcuts

**Welcome & guided tour**
- **Welcome sheet** on a first visit only: it appears when the app finds no saved data on this device, so anyone with a saved paint inventory never sees it. It shows four feature tiles (Jobs & queue, Recipes, Paint rack, Focus desk), an offline/privacy note, a sign-off from Matthew, and three equal buttons:
  - **Take the 1-minute tour**
  - **Explore the sample army** (keeps the sample data)
  - **Start with a clean slate**: clears the sample jobs, recipes, paints and achievements, keeps one "My Collection" folder, opens Paints, and offers Undo.
- The sample data's achievements are recorded but not announced over the welcome.
- **5-step tour**: dims the app and spotlights one item per step: Paints → Recipes → Home → Start session → Focus. The Start session step spotlights the Home **Start session** button: tick ✓ Queue on jobs, plan by paint, time or job, pull paints, and Focus opens. Back / Next (or ← / →), Skip tour (or Escape), progress bar, focus kept inside the card, and the app's single-key shortcuts paused. Finishing returns Home. Replay it from Tools › Help.
- Automated browsers skip the welcome unless the URL has `?welcome=auto` (normal first-visit rule) or `?welcome=1` (always); `?welcome=0` never shows it.

**Main views**
- Home, Recipes & Mixes, Paint Rack, Tools, and Stats & Momentum.
- On desktop (820 px and wider) the tabs are Home, Recipes & Mixes, Paint Rack, Tools, Stats & Momentum. On phones there is a fixed bottom bar with five slots: Home, **Focus**, Recipes, Paints, **Tools**. Stats is not in the phone bar; open it with the 🏆 button in the header.
- The Queue is not a tab. The queue view still exists and opens from **Tools › Plan sessions › Painting queue**.

**Header**
- SB logo and title. On phones the title is the current screen's name (My Jobs, Recipes, Paints, Tools or Stats) instead of "Squad Bench". It shows "Queue" while the queue is open from Tools.
- Storage/sync status text line. The line shows the linked file name and messages such as "Synced 5m ago", "Unsynced changes", "Changes to review" or "Tap Sync to reconnect". It is hidden on phones and still shown on desktop.
- A live timer pill appears while a timer runs: "Job · HH:MM:SS", with Focus and Log buttons.
- During a timed session the pill shows time left and **End**.
- Global buttons: Focus (Desk Mode), 🏆 (opens the Stats screen, where the achievements summary has a **View all** button; shows an x/121 count), and Sync/Backup.
- The Sync button is an icon. A dot on it means there are unsynced changes, and it lights up when something needs your attention.
- Each screen adds its own buttons to the header:
  - **Home**: **+ New Job** with a ▾ menu (New Job, Mass Add, Import / export CSV).
  - **Paints**: a **⋯** menu (Rack Map, Rack Audit, Import CSV, Export CSV) and **+ Add** (custom paint).
  - **Recipes**: **+ New** (blank recipe) with a ▾ menu (Blank recipe, Paste / write recipe, From a photo, Preset schemes, Import scheme file).
- **+ New Job** appears in the header only on Home. The `N` shortcut works on every screen.
- A small shortcut hint is shown: `[/] Search · [N] New · [D] Focus · [S] Start session`.

**Keyboard shortcuts**

These are ignored while you are typing in a field, except Esc.

| Key | Action |
|---|---|
| `Esc` | Close open modal, otherwise close Desk Mode |
| `/` | Focus the current tab's search box |
| `N` | New Job |
| `D` | Open Desk/Focus Mode |
| `S` (or `T`) | Open the Start session wizard, or return to Focus while a session runs |
| `→` / `←` (Desk Mode) | Next / previous step |
| `C` (Desk Mode) | Mark the current step done or not done |
| `T` (Desk Mode) | Open the **Quick session** sheet, set to 20 minutes (Focus's own shortcut, not the Start session wizard) |
| `1` / `2` / `3` (Rack Audit) | Set In stock / Low / Out |
| `→` or `Space` / `←` (Rack Audit) | Skip / go back |
| `Enter` / `Esc` (recipe quick-add) | Add the first result / close the list |
| `Ctrl/Cmd+V` (Photo wizard) | Paste an image |
| `L` / `Space` (Random Palette Generator) | Lock or unlock a swatch / reroll the unlocked swatches |

**Undo**
- The last 8 undoable actions are kept. Each one shows a toast with an Undo button for about 5 seconds.
- Undoable actions:
  - Status changes
  - Bulk edits
  - Mass Add
  - CSV import
  - Recipe deletion
  - Paint removal
  - Photo deletion
  - Job deletion
  - Queue changes
  - Paint swaps
  - Step time sample edits and exclusions

## 3. Home: paint jobs

**Job stages**

Every job has one of 11 stages:

| # | Stage | Typed or imported aliases it accepts |
|---|---|---|
| 1 | Box | box, in box, new, unbuilt |
| 2 | Built | assembled |
| 3 | Primed | primer |
| 4 | Base Color | wip, base, basecoat |
| 5 | Shading | shade, wash |
| 6 | Highlights | highlight, layer, layering |
| 7 | Details | detail, detailing |
| 8 | Edge Highlighting | edge, edge highlights |
| 9 | Basing | based |
| 10 | Varnished | varnish, varnished, sealed, gloss, matte, matt |
| 11 | Complete | done, finished, completed |

- Moving a job to Complete records today's date. Moving it out of Complete clears that date.

**Toolbar and filters**
- Live search across title, notes, tags and folder. Press `/` to focus it.
- A single **Filter** button next to the search bar, with a badge showing the number of active filters. It opens a sheet with:
  - **Folder**, plus a "Manage folders & goals…" link (this replaces the old Folders & Goals button).
  - **Paint stock**: Any, All paints on hand, or Missing paint (formerly the "Readiness" dropdown). "All paints on hand" means every paint the job needs is in stock.
- Active filters show as removable chips.
- Status chips: "All" plus one chip per stage, without counts. A rose **Missing paint N** chip appears when any unfinished job needs an out-of-stock paint. Tapping it toggles the Missing paint filter.
- **Select** is an icon button next to Filter. Mass Add and CSV import/export are in the header's **+ New Job ▾** menu.
- Jobs are sorted by their queue order.

**Job cards**
- Cover photo: the "finished" photo if there is one, otherwise the first photo. It carries a label badge, and a 📷 count when there are two or more photos.
- Folder name and title.
- Inline **stage dropdown** and a **→ Advance to next stage** button.
- Pills: model count, ⚔ points, ⏱ time logged, and ⚠ N Out (the tooltip lists the missing paints).
- Recipe progress bar showing done/total steps. It turns green at 100%.
- Up to 7 paint swatch dots, then "+N".
- Buttons: Details, ✓ Queue / + Queue, Focus, ▶ (shows Pause while timing). ▶ opens the Start session wizard with that job pinned first. The ✓ Queue toggle decides which jobs the wizard offers.

**Start session and On the desk**
- A **Start session** button sits at the top of Home. It shows once an unfinished job has a recipe, and opens the Start session wizard (see §8). It is hidden while a session runs, because the On the desk card replaces it.
- While a session runs, or a timer is going, an **On the desk** card shows the current job and step: swatch, technique · paint, part, and "step N of M".
  - A live chip shows session time left, or the running timer.
  - **✓ Done** marks that step done without opening Focus, with Undo, and moves to the next open step.
  - **Open Focus** opens Focus.
  - During a session, **End** ends it.

**Bulk select mode**
- Tap cards to select them. "Select All (N visible)" and "Clear Visible" are available.
- Bulk actions on the selected jobs:
  - **Set Status**
  - **Attach Recipe**
  - **Move** to a folder
  - **+ Queue** / **− Queue**
- Each bulk action can be undone.

**New Paint Job modal**
- Fields:
  - Name (required)
  - Models, with quick buttons for 1, 3, 5 and 10
  - Army points
  - Starting stage
  - Folder (remembers the current filter or last-used folder)
  - Optional recipe (remembered for next time)
  - Tags
  - Notes
- "Add to Painting Queue right away" is on by default.
- After you create a job, its Job Detail Studio opens.

**⚡ Mass Add**

Mass Add creates one job per pasted line.
- Separators: commas, tabs, `|` or `;`. Leading bullets and numbering are removed.
- What a line can contain, in any order after the name:

| You type | It becomes |
|---|---|
| `10`, `x10`, `×10`, `10 models` / `minis` / `figs` | Model count (1–9999) |
| `10x Name`, `Name x10`, `Name (10)` | Model count written inside the name |
| `90pts`, `90 points`, or a second bare number | Points |
| `#tag` (several allowed, also inside the name) | Tags |
| A stage name or alias | That line's stage, overriding the group stage |
| Anything else | A tag, so nothing you type is lost |

- Group options:
  - Stage
  - Default models per job
  - Folder, with "+ New folder…"
  - Tags for every job
  - **Recipes for every job**: a searchable multi-select with color-dot previews
  - Add to Queue
  - Skip names already on Home, which also skips duplicates within the pasted list
- Your group settings are remembered.
- A live preview shows the job count, total models, total points, how many lines were skipped, and each row (first 40 shown).
- The result can be undone.

**Jobs CSV**
- **Export** includes every job, sorted by queue order (`squadbench_jobs_YYYY-MM-DD.csv`).
  - It includes a UTF-8 BOM so Excel reads accents correctly.
  - Cells starting with `= + - @` are guarded against formula injection.
  - On phones and tablets it opens the share sheet.
- **Blank template** download.
- Editable columns: id, Name, Status, Models, Points, Folder, Tags, In Queue, Queue Order, Completed, Notes.
- Read-only columns, exported only: Created, Minutes Logged, Paints, Recipes, Photos, Sub-assemblies.
- **Import**:
  - Pick a file or paste rows. The delimiter (comma, semicolon or tab) is detected, and quoted fields, CRLF and BOM are handled.
  - Many header aliases are accepted (title, qty, pts, army, faction and so on).
  - Matching: a row with an id updates that job. Optionally, a row without an id is matched by name; names that appear more than once are left alone. Any other row is added as a new job.
  - Unknown folders are created. Bad values produce warnings.
  - The preview shows counts of new, updated, unchanged and skipped rows, with a field-by-field diff for each update.
  - Import never deletes jobs, and it can be undone.

## 4. Job Detail Studio

**Header actions**
- Launch Focus
- 🧰 Pull Paints
- Add to Queue
- ⇄ Before / After Slider (when the job has two or more photos)
- Remaining time forecast pill, "Est. Remaining: ~X" with confidence label (`n=X`, `k/n measured`, or `default`). Uses actual remaining steps × remaining models once step timing data exists, falling back to stage-proportion velocity. Complete jobs show "✓ Completed Project" instead.

**Fields**
- Status, folder, models, army points, title, tags and notes. Each saves when changed.

**Time tracking**
- Live timer: ▶ Start, ⏸ Pause / ▶ Resume (paused intervals are tracked and subtracted), Stop & Log, Discard.
- Manual log: hours, minutes and a session note.
- Log list, newest first. ⏱ marks timer sessions and ✎ marks manual entries. Each entry can be deleted.
- **Measured Step Samples**: lists the per-step timing samples recorded during timed sessions (plus any older batch-matrix samples kept from before the per-model Batch Matrix was removed), with inline **✎ Edit** (override minutes) and **Exclude / Include** toggles (both undoable).

**Recipes and progress**
- **🎨 Linked Paints (N)**: linked paints show inline as removable chips, with a recipe icon on paints an attached recipe also uses. The button opens a paint picker with search and brand filter, to link or unlink paints for the job, and a **📋 Save as Recipe…** action that turns the linked paints into a new recipe.
- Attach saved recipes. Attached recipes show as removable badges.
- **Checklist**: every step from every attached recipe in one list, with swatch, technique pill and note. One tick per step covers the whole squad, whatever its model count. Multi-model jobs use this same checklist; there is no per-model Batch Matrix. The checklist, Desk Mode and card progress bar all share the same data.

**Sub-Assemblies & Magnetization checklist**
- For detached heads, magnetized weapons, rubble bases and similar parts.

**Photos**
- Each photo is labelled WIP, Finished or Reference / Box Art.
- 📷 Snap uses the camera; + Upload picks a file.
- Photos are compressed automatically to at most 1280 px at JPEG quality 0.82.
- Each thumbnail shows its pin count.

**Footer**
- **Delete Job** asks for confirmation, stops any timer running on that job, and can be undone.
- **Duplicate Job** creates "(Copy)". The copy keeps the paints, recipes, tags, notes and sub-assemblies, and resets progress, time and photos.

## 5. Photos

**Photo Studio Inspector**

Seven view modes:

| Mode | What it shows |
|---|---|
| Color | The original photo |
| Luminance | Grayscale |
| 3-Band Notan | Shadow, midtone and highlight silhouette |
| 5-Band Value | Deep shadow through specular, as a posterized map |
| Saturation | Heat map of vivid versus muted areas |
| Squint | Blur that simulates tabletop distance |
| Contrast | High-contrast S-curve |

- **Value & Contrast Check** (always visible):
  - Contrast score out of 100. The verdicts are Strong contrast (72 and above), Balanced range (48 and above) and Flat — push shadows & highlights (below 48).
  - Shadow, midtone and highlight percentages.
  - Dynamic range (5th to 95th percentile).
- **Shared Photo Viewport (Zoom & Pan)**: pinch-zoom and two-finger pan on touch, wheel-zoom around cursor and drag-pan on desktop, plus `−` / `+` / `Fit` buttons; eyedropper taps and recipe pins map accurately at any zoom level.
- **💧 Eyedropper Matcher**:
  - Averages a 5×5 pixel patch of the unfiltered photo.
  - Shows the closest 3 paints in your rack and the closest 3 in the Master Catalog.
  - Suggests a Shadow, Midtone and Highlight trio from your rack, with **+ Link All 3 to Job**.
  - **⇄ Full Cross-Brand Report** opens the full equivalents list.
- **📍 Recipe Pins**:
  - Numbered pins on the photo, each with a label and an optional link to a recipe part.
  - In Desk Mode, tapping a pin jumps to the linked step.
- **🎨 Palette from Photo** extracts a 3–6 paint color palette from the photo (see §9).
- **📷 Build Recipe from This Photo** opens the photo recipe wizard with zoom/pan and pre-analysis crop (see §10).

**Before / After slider**
- Choose any two photos. Drag, click or use the range slider to wipe between them.

## 6. Painting Queue

- The Queue is not a nav tab. Open it from **Tools › Plan sessions › Painting queue**.
- Summary line: active jobs, total models, and a **velocity forecast** of how long the whole queue will take. A **Filter** button sits beside it.
- The top job is Up Next in every session.
- **Up Next on the Desk** spotlight card:
  - Shows status, ✓ Paints Ready or a "⚠ X Out · ⇄ Sub" button, logged time and estimated time left (with confidence label).
  - A full-width **▶ Start Painting** button (Stop & Log while timing), with Focus and Details below it. On wide screens they sit in one row.
- Queue rows (two lines, built to fit a phone):
  - Top line: multi-select checkbox (tick 2–3 jobs, then **Focus on N jobs** opens them together in Focus; **Clear** drops the selection), drag handle (desktop only), rank number, title (wraps to two lines), and folder · models · time left.
  - Top line, right side: **↑ / ↓** reorder buttons (disabled at the ends) and a **⋯** menu with Paint at Desk, Move to top, Details and Remove from queue (the job is not deleted).
  - Bottom line: inline stage dropdown, **→ next stage** button, and an out-of-stock "X out · Sub" button.
- **Drag-and-drop** reordering on desktop. The order applies across all folders even while a folder filter is on.
- **Filter** sheet: folder, and a "Show finished jobs" toggle. Active filters appear as removable chips.
- **+ Add** in the header opens the Add to Queue modal: add jobs one at a time, or **+ Add All**.

## 7. "At the Desk" Focus Mode

A full-screen view for hands-free painting.

**Opening Focus Mode**
- If you don't open it from a specific job, it picks one: the last desk job, then the job being timed, then the top of the queue.
- It opens on the first unfinished step.

**Top bar & Multi-Job Desk Tray**
- A compact top bar: a FOCUS label, the job name as a dropdown (job switcher), the stage pill, "Step X of Y", and a ✕ icon to exit.
- A timer chip in the top bar shows session time left, or the running timer.
- **Multi-Job Desk Tray (up to 3 jobs)**, labelled just "Tray": load multiple jobs from the Queue or add jobs directly from Desk Mode. Each job remembers its current step, and switching jobs automatically logs the prior job's elapsed timer so time splits accurately across jobs.

**Bottom thumb bar**
- **Skip** and a big **Done · Next** button. The button reads "Mark Done" when Auto-next is off, and "✓ Step Done" when the step is already done.
- The screen stays awake automatically while Focus is open (Wake Lock). The lock is re-acquired when you come back to the app.
- Voice control was removed from Focus.

**Smart Queueing banners & Suggested Order**
- **Concurrent part dry timers**: marking a step done whose learned or overridden dry time exceeds 2 minutes automatically starts a timestamped dry timer for that job and part. Multiple dry timers run simultaneously as countdown chips, survive reloads, and play a soft chime + change state when ready.
- **Switch Banner**: when the current job's next step is blocked by drying, recommends the highest-ranked alternative step across your loaded jobs (ranking: not blocked by drying → fits remaining dry time → pulled/on-palette paints → palette continuity → queue priority). One tap switches; tap ▸ to cycle alternatives.
- **Color Runs**: tracks paints currently "on palette" (used this session or ticked in Pull Paints, dropping off after a configurable idle window defaulting to 60 min). Completing a step checks for other unblocked steps (respecting recipe order) using the same paint in loaded jobs first, then queued jobs, offering **Add to session** or **Run them now**.
- **Suggested Order (palette-change-minimizing)**: greedy + bounded local-search planner (<50 ms) that interleaves parts and jobs while strictly preserving within-part recipe order and sub-assembly constraints. Shows a "Saves ~N paint changes" summary, a **Use this order** toggle, and one-tap jumps.

**Multi-job session plan bar**
- For sessions started from the wizard, the plan bar is a collapsible **session card**:
  - It shows time left (or "Open session"), "Run X of Y · <paint>", and a progress bar.
  - Expanded, it lists each paint run with its steps marked done / now / next, then "N of M steps done · last 5 min to clean up", and **End now**.
  - Tapping a step jumps to it, switching to that job and logging the prior job's elapsed time automatically.
- **Done follows the plan**: after you mark a planned step done (with Auto-next on), Focus moves to the plan's next open step, even if it is on another job, and switches the timer to that job.

**Step card**
- Large swatch, paint name, technique, medium, hex and note. Shows "Step X of N (P%)".
- **Auto-next** jumps to the next unfinished step after you mark one done. It is on by default.
- Mix steps list each component's parts and stock. Tap a stock badge to cycle In Stock, Low, Out.
- If a step's paint is Out, a banner suggests the closest in-stock substitute.
- ← Prev and Skip to next are in the step card. Marking a step done is the big button in the bottom thumb bar.
- Jump list of every step in the recipe.
- When every step is done, an "All N steps complete!" banner appears with ✓ Mark Complete.

**Side panel**
- Live session timer (Start, Pause / Resume, Stop & Log).
- **Dry timer**: 5, 10 or 15 minutes (in addition to automatic per-part dry timers). Plays a two-note chime when time is up.
- Sessions started from the wizard or the Quick session sheet show their time left in the top-bar timer chip and the session card, not in the side panel. The side panel's **Session Window** countdown row only appears for an older stand-alone countdown that isn't tied to a session.
- **Reference & Value Check**: Color, Luminance or 5-Band view of the job photo. 📷 Snap and + Photo are available, and the photo shows its pins.
- Sub-assembly checklist.
- If no recipe is attached, you can pick one and attach it from here.

## 8. Session timer & time tracking

- One timer runs at a time, and it keeps running if you reload the page. Starting a timer on another job stops the first one and logs its time.
- **Pause / Resume** pauses the timer without ending the session; paused intervals are recorded and subtracted from both the logged session and any measured step durations.
- **Stop & Log** records the active session (at least 1 minute) with the note "Timed painting session". **Discard** throws it away.
- Manual entries are supported.
- If the timed job is deleted, the timer clears itself.
- **Sessions**:
  - Open the Start session wizard (see below) from Home's **Start session** button, a job card's ▶, or the `S` / `T` key.
  - When time runs out the session stops by itself: the time is logged to the job (note "Session (N min)", or "Open session" for an open-ended one), Focus closes, and a message says how long was logged and how many steps were done. This also works if the app was closed when the time ran out; only the session window is logged. **End now** (or **End** on Home or in the header) does the same early.
  - During a timed session the header timer pill shows time left and **End**.
- **Session countdown**:
  - Warns at 5 minutes left ("Finish this step and rinse your brush.") and plays a distinct two-note chime at zero.
  - The countdown stores its end timestamp in `localStorage` so it survives page reloads and background throttling, firing a browser Notification if permission is already granted and always showing a toast when you return.
- **Step time profiles**:
  - Checklist ticks (`stepDoneAt`) record timestamps and sync across devices. Older batch-matrix ticks (`batchDoneAt`) are still read and synced so existing data keeps working, but no new ones are recorded.
  - While the session timer is running on a job, step durations are measured between consecutive completions (and from session start to the first completion), subtracting paused time.
  - **Idle-gap exclusion**: gaps longer than `max(3 × running technique median, 45 min)` and gaps crossing a timer stop/start are automatically dropped.
  - Per-model time for a step is its measured step time divided by the job's model count.
  - Tracks four robust median profiles with sample counts: per model per step, total per step for a job, per technique (all 12 techniques), and per paint type.
  - **Fallback chain**: recipe step's own data → technique × paint type → technique → paint type → existing velocity defaults. Every estimate shows its confidence (`n=X`, `k/n measured`, or `default`).
  - Samples can be edited or excluded in the Job Detail Studio log list (with Undo).
- **Velocity and ETA forecasting**:
  - Average minutes per model are calculated separately for single models (1), units (2–9) and batches (10 or more).
  - Jobs still in progress count in proportion to their stage when no step-profile data is available yet.
  - With no data yet, the defaults are 45 min per model, with singles at ×1.4 and batches at ×0.75.

### Start session wizard

Opens as a sheet titled "Start a session", from Home's **Start session** button, a job card's ▶, or `S` / `T`. A stepper shows four steps: **Plan → Build → Review → Pull**.

**Plan**
- Three choices:
  - **By paint**: pick the paints going on the palette. The queue is built from steps that share them.
  - **By time**: say how long. It builds the most efficient queue that fits.
  - **By job**: choose up to 3 jobs in the order you want.
- **Repeat last session** repeats the last session and goes straight to Review. "Always start with my last choice" opens straight on Build next time.
- Your choices are remembered on this device.

**Build**
- **By paint**:
  - A wet-palette grid of the paints your queued jobs use most, ranked by jobs then steps, with Low / Out flags and "Show all N paints".
  - An **Unlocks N steps across N jobs** list, per job: step numbers and minutes, or "none yet: needs <paint>" with **Add**.
  - A step counts only if every earlier step in its part is also covered, so recipe order is kept.
- **By time**:
  - Lengths: 15 / 30 / 45 / 60 / Open-ended.
  - Toggles: Prefer Up Next job, Fewest palette changes, Skip steps with out-of-stock paint.
  - A live timeline preview.
- **By job**:
  - Length pills, then the queued jobs with checkboxes (up to 3) and ↑ / ↓ buttons that reorder the real queue.
  - Each job shows how many steps fit, with Low / Out badges.
- **Rules for every mode**:
  - Only queued jobs are used, plus a job pinned from a card's ▶.
  - At most 3 jobs.
  - Recipe order is never broken.
  - Out-of-stock steps are skipped, and they block the later steps in their part.
  - A timed session keeps the last **5 minutes for clean-up**, and the plan fills the rest. Open-ended sessions have no countdown or clean-up block.

**Review**
- A summary line: length · steps · jobs · palette changes. Below it: "Built by <mode> · Edit".
- A **Paint runs / Timeline** switch:
  - **Paint runs** group consecutive steps that share a paint, with a "rinse" between runs.
  - The **Timeline** is proportional, with same-paint and paint-change markers and a dashed clean-up block.

**Pull**
- The bottles the plan needs, grouped by job. Tick each one onto the desk ("On desk X / Y", Reset).
- **⇄ Swap** replaces a Low or Out paint with an in-stock substitute.
- Ticks are shared with Pull Paints in job details (see §14).

**Start**
- **Start · N min** (or open-ended) starts the timer, arms the countdown, loads the session's jobs (max 3) into Focus and opens the first planned step.
- If no queued job has steps left, an empty state explains how to queue jobs.

## 9. Recipes & Mixes

**Recipe structure**
- A recipe has a name, folder, tags and notes, and a list of **Parts / Areas**.
- Each part is an ordered list of steps.
- Each step has:
  - One or more paints with **parts ratios** (1–20). More than one paint makes it a mix.
  - A technique.
  - A note. Thinning goes in the note (e.g. "2 thin coats, Water 2:1"). Recipes saved before this keep their thinning: it shows at the end of the note, and is folded into the note when you next edit it.
- The swatch for a mix step is predicted by pigment mixing.

**Layout: a recipe list, and each recipe as its own screen**
- **Recipe list**:
  - Search bar with a single **Filter** button (badge = number of active filters) that opens a sheet with **Folder**. Active filters show as removable chips.
  - Recipes are **grouped by folder** (e.g. by army). Tap a group's header to fold it; groups always open while you search.
  - Each card shows the name, up to 6 swatch dots, a part count, **Used by N** (jobs that use the recipe) and **N out** when a paint is out of stock.
  - Tap a card to open the recipe.
- **Sub-tabs** (segmented tabs, without counts): **Recipes** and **Palettes** (saved palettes) (synced across devices via Smart Merge, with Open in Generator, Make Recipe, Share/QR, and Delete with Undo).
- **Header buttons**:
  - **+ New** creates a blank recipe and opens it. Its ▾ menu has: Blank recipe, **Paste / write recipe** (formerly the "Text" button), 📷 **From a photo** (with shared zoom/pan/crop viewport — Free, 1:1, 4:5, 3:4 presets applied before ~110k-px analysis, undoable, stored with recipe thumbnail, optional "Remember crop" per job photo), 📚 **Preset schemes** (38), and ⬆ **Import scheme file**.
- **Tools tab**: the other recipe tools were moved out of the Recipes header into the Tools tab (see §10).
- **Recipe screen**, top to bottom (one layout that fits a phone, tablet or computer):
  - **‹ Recipes** goes back to the list, next to the recipe's folder.
  - **⋯ menu**: Convert to My Paints, Clone recipe, Print card, Share / QR, **Time per part** (shows `~X min/model`; opens the per-part breakdown with a confidence badge), and Delete recipe… (asks for confirmation first and says how many jobs use the recipe; can be undone).
  - Inline name.
  - A summary line: parts, steps and paints out. **Details** opens folder, tags and notes.
  - **Apply to Job**, full width.
  - **Parts**: Collapse all / Expand all. Each part card has a caret, its name, a dot for each step's colour (tap a dot to change that step's paint), and a ⋯ menu with Move part up / Move part down, Move to top / Move to bottom (each shown only where it applies) and Remove part. On desktop, drag a part by its grip (left of the caret) to drop it above or below another part. Collapse all first to see every part at once.
  - At the bottom: **+ Add part** and **Copy a part from…** (copies parts from any other recipe).

**Quick-add bar (on each part)**
- Typeahead that searches up to 6 paints in your rack and 5 Master Catalog paints you don't own.
- Picking a catalog paint adds it to your rack as Out, which puts it on the Shopping List.
- Technique "Auto (smart)":

| Paint type | Technique chosen |
|---|---|
| Shade | All-Over Wash |
| Contrast | Contrast / Speedpaint |
| Dry | Drybrush |
| Air | Airbrush |
| Technical or Pigment | Weathering / Enamel |
| Anything else | Basecoat for the first step, Layer after that |

- After each add, focus returns to the input so you can keep typing.

**Step rows**
- Each step is one row: number, swatch (overlapping swatches for a mix), the paint name (a mix reads "2 Calgar Blue + 1 Bold Titanium White"), the technique, then the note on its own line. Long names and notes wrap. An **Out** tag shows when the step uses an out-of-stock paint.
- Tap a row to edit it in place; tap again to close it. The editor has:
  - Each paint with its parts input and paint picker. A paint shows **Out of stock** only when it is out; in-stock paints show no label. ✕ removes a paint from a mix.
  - **+ Mix in a paint**, and **Swap for a substitute** when a paint is out.
  - Technique, and a full-width **Note** box (note, thinning, tips).
  - ↑ Up / ↓ Down to reorder, and Delete step.
- There is no dry-time field on steps any more. Dry times come from Settings → Dry Times and what the app learns; a per-step dry time saved earlier still applies.

**Paint picker popover**
- Search, brand and type filters, and an "In Stock Only" toggle. Your filter choices are remembered.

**Other recipe actions**
- **Apply to Job**: attaches the recipe and adds every paint it uses to the job.
- **Preset library**:
  - Choose a target folder and how missing paints are stocked (marked Out, or all In Stock).
  - **+ Load Scheme** loads the preset as written.
  - **🔄 Load with My Paints** converts it to your own paints.
- Recipes record where they came from. Photo recipes show the outlined photo thumbnail and the shadow/mid/highlight colors for each part. Converted recipes show "Converted from X".

## 10. Recipe tools

**Tools tab**

Most of these tools live on the **Tools** tab (a bottom-bar slot on phones, a tab on desktop). It shows cards, each with a one-line explanation, in groups:

| Group | Cards |
|---|---|
| Plan sessions | Painting queue |
| Plan a palette | Palette from Photo, Palette Generator |
| Mix & blend | Mix Finder, Blend Ladder |
| Your rack | Rack Map, Rack Audit |
| Settings | Dry Times |
| Help | Read me, Take the tour |

- 🎨 **Palette from Photo**: camera, gallery, paste, or job photo through the shared zoom/pan/crop viewport; k-means++ with white balance, glare removal, and backdrop exclusion; 3–6 paints with Complementary / Split-Complementary / Analogous / Triadic harmony labels, 60-30-10 roles, L* value check, owned-first `Owned` / `Mix` / `Buy?` badges, Save Palette, Make Recipe, + Shopping List, and Open in Generator.
- 🎲 **Palette Generator**: from scratch or seeded from any saved palette or recipe; lock swatches with `L`, reroll unlocked with `Space`, apply Warmer / Cooler / Grimdark / Brighter / Higher Contrast variations, L* value check, owned-first matching, Save, Make Recipe, + Shopping List, and `#palette=` Link / QR sharing.
- 💧 **Dry Times**: editable default dry minutes per paint type/technique, learned 25th-percentile times, and on-palette idle drop-off window.
- 📖 **Read me**: this feature list (FEATURES.md) inside the app. It is fetched next to the app, falling back to the repository's copy. The last copy read is kept on the device, so it opens offline too (marked "Offline copy"). A search box narrows the sheet to the sections that match and highlights the hits, and the Contents links jump within the sheet.
- 🧭 **Take the tour**: replays the 5-step guided tour (see Welcome & guided tour).
- Saving a palette from Tools jumps to Recipes › Palettes. Saving a recipe from Mix Finder or Blend Ladder jumps to it in Recipes.
- Recipe from Photo, Convert and the plain-language parser stay in Recipes (see the Recipes header **+ New** menu).


All recipe tools share an **owned-first matching engine**:
- **Owned** means In Stock, or Low if "Count Low as owned" is on. Paints marked Out / Need never count.
- **Paint types are respected**:
  - Washes only swap for washes.
  - Contrast paints only swap for contrast paints.
  - Metallics only swap for metallics.
  - Primers, technical paints and pigments each stay within their own type.
  - Base, Layer, Air and Dry paints are treated as one opaque group.
- **Match order**:
  1. An owned paint in your chosen brand.
  2. An owned paint from another brand.
  3. A 2-paint mix of owned paints, using 1:1, 2:1, 1:2, 3:1 or 1:3. The two paints must be within 60° of the target's hue, which avoids muddy mixes.
  4. A **buy suggestion** from the Master Catalog. It appears only if it is clearly better than what you own.
- Shared controls:
  - **Recipe brand**.
  - **Close enough** slider, ΔE 2.5–15, from Strict to Loose. The default is ΔE 6.2, "Close Match".
  - **Count Low as owned** checkbox.
  - These settings are saved on this device only and are not synced.
- Status badges: Owned, Swapped, Other brand, Mix, Buy?, No match.
- Nothing is added to the Shopping List unless you tap **+ Shopping list**.

### 📷 Recipe from Photo
- **Photo sources**: camera, gallery, pasted screenshot, or any job photo.
- **Tall phone screenshots** have their app bars cropped automatically.
- **Color correction**:
  - Tap something white or grey to correct the color cast.
  - **Auto color fix** uses a grey-world estimate.
  - Both can be undone.
- **Selecting parts**:
  - Tap the middle of a painted part. The part is traced using its edges, so shading doesn't split it and the backdrop is detected and excluded.
  - Tools: New part, **Add area**, **Erase**, Undo, Change photo.
  - **Size slider** grows or shrinks the outline.
  - **Same color elsewhere** also picks up matching patches on other pieces, such as split armour plates.
- **Main colors**: 7 chips from k-means clustering, each with its share of the picture. Tap one to add it as a part. The background is excluded.
- **For each part**:
  - Name suggestions: Armor, Trim, Cloth, Skin, Metal, Gold and others.
  - **Metal** checkbox, pre-ticked when the photo shows bright hot spots.
  - Glare is ignored when reading colors.
- **Detail level**:
  - **Shadow · Midtone · Highlight** gives 3 steps.
  - **Detailed** gives 4 steps: Basecoat, Recess Shade (a wash, or a Glaze if no wash is close), Layer and Edge Highlight.
  - Metallic parts get their own step plan.
- Each step's target is the **actual color read from the photo**. Tap any step to pick a different paint.
- The same paint is not repeated on consecutive steps when the photo's tones differ.
- **Saving**:
  - Choose a folder, and optionally **apply the recipe to the photo's job**.
  - The recipe is tagged `from-photo` and stores a thumbnail of about 10–20 KB with the parts outlined.

### 🔄 Convert to My Paints / Load with My Paints
- Rewrites every step of a recipe or preset using paints you own.
- Steps are grouped by part. Each paint shows the original → its replacement, plus a % match and a status badge.
- Summary counts: owned, swapped, mixed, need a buy.
- It avoids repeating a paint on consecutive steps, picking the next-best lighter or darker paint instead. If it can't, it shows a warning.
- Tap any replacement to choose a paint yourself.
- **Save as a new copy** is the default and keeps the original. **Replace the original** is also available.
- Steps with nothing suitable keep the original paint, which is added to your rack as Out / Need.

### 🎚 Blend Ladder
- Choose a **Shadow (dark)** and a **Highlight (light)** paint, plus an optional **Middle** paint.
- ✨ Suggest a shadow / ✨ Suggest a highlight picks one of your paints about 30 L darker or lighter. ⇅ Swap ends reverses them.
- Steps: 3–7 (default 5).
- Ratios: Pure, 4:1, 3:1, 2:1, 3:2, 1:1, 2:3, 1:2, 1:3, 1:4, Pure. They are chosen for **even color spacing**, preferring simpler ratios.
- When a single paint you own matches a mixed step, it adds "or just use X".
- Save as a new recipe, or add the ladder as a part of an existing recipe.

### 🎯 Mix Finder
- **Target color sources**:
  - Color picker or hex code.
  - 🎨 **Any paint** from your rack or the Master Catalog, which is handy for paints you don't own.
  - 📷 A tap on a photo.
  - 💧 The screen **EyeDropper**, on desktop Chrome or Edge.
- **Options**:
  - Up to **2–5 paints** (default 4).
  - Ratios **Simple** (up to 6 parts) or **Finer** (up to 12 parts).
  - Your options and last target are remembered on this device.
- **Which paints it mixes**: only owned base, layer, air, dry and primer paints.
- **How mixing is predicted**: a spectral pigment model (**Kubelka-Munk**, using spectral.js data), so blue and yellow make green.
  - It searches about 22 candidate paints for the target.
  - Simpler mixes win when accuracy is equal.
  - Near-duplicate results are removed.
- **Results** (best 5):
  - Target and predicted mix side by side.
  - Ratio such as "3 : 1 : 1", ΔE (CIEDE2000) and % match.
  - Proportion bar and parts for each paint.
  - Tips such as "add the black last" or "mix the complement in gradually".
  - Also shows the single closest paint you own, noting when it is a near-exact match.
- 💾 **Save as recipe** creates a new recipe or adds the mix as a step in an existing one.

### Paste / write recipe: plain-language recipe parser
- Paste notes such as `Armor: Macragge Blue -> wash Nuln Oil -> Calgar Blue -> edge highlight Fenrisian Grey`. **Try Example** loads a sample.
- **What it understands**:

| Input | How it is read |
|---|---|
| Markdown headings, `Name:` lines, or inline `Part: step -> step` | Start of a part |
| `->`, `=>`, `→`, `>`, or commas | Separators between steps |
| `2:1 A + B`, `3:2:1`, `A/B`, `50/50`, `2 parts X` | Mixes and ratios |
| Brand prefixes (Citadel, GW, Vallejo, VMC, AK, Pro Acryl, Army Painter, TTC, Scale75, P3, Reaper, Tamiya, Golden, Liquitex…) | Removed before matching |
| Parentheses containing thinning words or ratios | Medium |
| Other parentheses | Note |

- Technique keywords are inferred from words like wash, recess, glaze, drybrush, edge, zenithal, stipple, weathering, oil wash, base and layer.
- **Fuzzy paint matching** checks your rack first, then the Master Catalog.
- The live preview tags each paint In Rack, Master Catalog or Unmatched.
- **Saving**: create a new recipe or append to the selected one. Paints that came from the catalog are added as Out or In Stock (your choice). Unmatched names are kept in the step note.

## 11. Recipe sharing

- **📱 Share / QR**:
  - A QR code is generated in the app with no library: an SVG, error-correction level L, with automatic mask selection.
  - A `#recipe=` link, compressed with deflate and Base64URL. 📋 Copy Link copies it.
  - No server or account is needed. Links contain no IDs or stock information.
  - If a recipe is too large for a QR code, the app says so and points you to the link or JSON instead.
- **Opening a shared link**: an import preview shows each paint marked "In Rack" or "New (Out)". **Import Recipe** then adds the recipe and any missing paints.
- **🖨 Print Desk Card**: an ink-friendly sheet containing:
  - Name, folder and tags.
  - Notes.
  - A "Paints Used" swatch list.
  - Numbered steps for each part, with technique and medium.
  - A footer with the print date.
- **⬇ Download JSON** (`.recipe.json`, format `squadbench_recipe_v2`) includes the paints the recipe uses. **⬆ Import Scheme** reads it back and matches or adds those paints.

## 12. Paint Rack, Shopping List & Master Catalog

**Stock states and paint types**
- Stock: In Stock, Low, Out / Need. Tap a stock badge anywhere to cycle through them.
- Types:
  - Base / Opaque
  - Layer
  - Shade / Wash
  - Contrast / Speedpaint
  - Metallic
  - Dry
  - Technical / Effects
  - Pigment
  - Primer
  - Air

**Header buttons**
- A **⋯** menu (🎨 Rack Map, ✅ Rack Audit, Import CSV, Export CSV) and **+ Add** (custom paint). Rack Map and Rack Audit are also on the Tools tab.

**Sub-views**
- Segmented tabs without counts: **Rack**, **Shopping** and **Catalog**.

**My Paint Rack**
- Search by name, SKU, set, finish or hex.
- A single **Filter** button (badge = number of active filters) opens a sheet with **Brand**, **Finish** and **Stock**. Active filters show as removable chips.
- The "Showing X of Y" line appears only when a search or filter is active.
- Each row shows swatch, brand, set, finish, SKU and hex, with a **⋯** menu (Find substitutes, Edit, Delete). Tapping the stock badge still cycles stock.

**🛒 Shopping List (built automatically)**
- What goes on it: Out paints, Low paints, and wishlist extras added from the catalog.
- For each paint it shows **"Blocking Queue: …"**, the active jobs that need it. A note counts the urgent paints.
- The list is grouped by brand.
- Buttons:
  - ✓ Bought sets the paint back to In Stock.
  - ✓ Bought → Rack adds a wishlist paint to your rack.
  - ⇄ Sub checks whether you already own an equivalent.
- **📋 Copy Text List** copies a store checklist. If the clipboard isn't available, it downloads a `.txt` file instead.

**📚 Master Catalog (2,539 paints)**
- Search, plus brand and finish filters.
- Card buttons:
  - **+ Rack** adds the paint as In Stock. The card then shows "✓ In Rack".
  - **+ Shop** adds it to the wishlist.
  - **⇄ Sub** opens the equivalents finder.
- Shows 90 cards at first. **Show all** then loads 150 at a time as you scroll.
- Cards update in place, so adding a paint doesn't make the page jump.

**⇄ Color Equivalents finder (CIEDE2000)**
- The **5 closest substitutes in your rack**, preferring the same finish.
- The **8 closest Master Catalog paints from other brands**, with + Rack and + Shop buttons.
- Opens from paint cards, the Shopping List, job palettes, recipe steps, the Queue, Desk Mode and the Photo Studio.

**Add / Edit Paint**
- **⚡ Quick Auto-Fill** searches the Master Catalog as you type and fills in the fields.
- Fields: brand, name, SKU, range, finish, stock, and a color picker linked to a hex field.

**Paints CSV / TSV**
- Export uses the columns Brand, Paint Name, Product Number, Set Name, Paint Type, Hex Code and Stock.
- Import:
  - Accepts a file or pasted spreadsheet rows, and detects the delimiter.
  - Guesses which column is which, and you can change the mapping.
  - Recognizes stock words.
  - Infers the paint type when it is missing.
  - A sample CSV is available to download.

## 13. Rack Audit & Rack Map

**✅ Rack Audit**
- Go through your paints card by card and mark each one.
- **Scope**: All paints, One brand, One finish, or Only Low & Out.
- **Order**: Brand & name, or By color (by hue, light to dark).
- **Marking a card**:
  - Buttons: **In stock / Low / Out**.
  - Keys: 1 / 2 / 3.
  - **Swipe** right for In stock, left for Out, up for Low.
- You can go Back, Skip, or Finish now.
- **Resume**: progress is saved on this device, so you can stop and continue later.
- **Summary**: how many paints were checked and changed, how many were added to the Shopping List, and a list of changes. **Undo all changes** reverts everything.

**🎨 Rack Map**
- Choose a finish group: All, Opaque, Shade, Contrast, Metallic or Pigment. Out paints are excluded.
- **Coverage Map**:
  - A grid of 3 lightness rows (Light, Mid, Dark) × 13 columns (12 hues from Red to Magenta, plus Neutral), 39 cells in all.
  - Each cell shows up to 6 paint dots.
  - Tap a filled cell to list its paints.
  - Tap an **empty gap** to see up to 5 catalog paints that would fill it, each with **+ Shopping List**.
- **Near-Duplicates**:
  - Finds pairs of paints in the same finish group that look almost the same.
  - A ΔE threshold slider runs from 2 to 8 (default 4). Pairs are sorted closest first, up to 150.

## 14. Session Prep ("Pull Paints")

- Opens from job details (🧰 Pull Paints). The Start session wizard's Pull step uses the same ticks.
- A checklist of every bottle needed for **Remaining Steps** or **All Job Paints**, including each component of mixed steps.
- Each bottle shows which parts and techniques use it.
- Group by **Brand** or **Finish**.
- Tick bottles as you put them on the desk. The counter reads "On Desk: X / Y", and Reset Pulled clears the ticks.
- A stock summary shows N Out, N Low, or ✓ All In Stock.
- For Low or Out paints:
  - It finds the closest in-stock substitute.
  - **⇄ Swap to Owned Sub** replaces that paint in the job and in its attached recipes. The swap can be undone.
  - If no substitute is close enough, it offers **+ Shopping List**.

## 15. Stats & Momentum

- **KPI cards**:
  - Models Painted (done / total, and jobs completed).
  - Pile of Potential (models still in the box and models in progress).
  - Paint Time & Velocity (total time and average per model).
  - Force Points Painted.
- **Achievements summary** (opened with the 🏆 header button; has a **View all** button): unlocked count, Hobby Score, the 6 most recent medals, and the closest one to unlocking.
- **Hobby Momentum heatmap**:
  - The last 16 weeks (112 days), shaded by minutes painted: 0, under 30, under 60, under 120, 120 or more.
  - **Current streak** (still alive if you painted yesterday but not yet today), **best streak**, and **active days**.
- **Pile of Potential Pipeline**: a stacked bar of models across all 11 stages.
- **Added vs. Painted** for the last 6 months, with a net change badge.
- **Backlog Clearance Forecast**: estimated paint time left, your 6-month pace, and how many months until the backlog is cleared.
- **Army Force Milestones**: progress for each folder, by models and by points goal.
- **Paint Rack by Brand & Finish**: in stock / total for each brand, with counts by type.

## 16. Achievements

- **121 achievements in 9 categories**:

| Category | Count |
|---|---|
| Minis Painted | 10 |
| Paint Jobs | 19 |
| Color & Paints | 17 |
| Recipes & Mixes | 19 |
| Paint Rack | 11 |
| Time at the Desk | 19 |
| Streaks | 8 |
| Photos | 9 |
| Armies & Points | 9 |

- **Tiers and points**:

| Tier | Points each | Achievements |
|---|---|---|
| Bronze | 10 | 43 |
| Silver | 25 | 39 |
| Gold | 50 | 26 |
| Platinum | 100 | 13 |

- The **Hobby Score** is the total of your unlocked points, out of a maximum of 4,005.
- Example achievements:
  - Fresh Paint up to Apocalypse (1 to 250 minis painted).
  - By the Book (every recipe step checked on a finished job).
  - Rainbow Warrior (6 or more colors on a finished job).
  - Full Toolkit (all 12 techniques used).
  - Snapshot Scheme, Brand Switcher and Smooth Operator (using the photo, convert and Blend Ladder tools).
  - Time Lord (100 step time samples), Twenty-Minute Hero (5 quick sessions ≤25 min).
  - Sealed & Protected (varnishing a job), Juggler (2+ jobs in one day), Color Runner (one paint across 5+ jobs).
  - Close-Up Specialist (pre-analysis photo crop), Color Theorist (all 4 harmonies saved), Palette Alchemist (turning a saved palette into a recipe).
  - Full Spectrum (a paint in all 12 hue slices).
  - Year of Paint (365 active days).
  - Goal Crusher (a folder's points goal reached).
- **7 secret achievements**: Speed Demon, Display Piece, Marathon, Night Owl Session, Weekend Warrior, Grey No More, Master Juggler.
- **Unlocking**:
  - Past work counts. The first time you open this feature, everything you've already earned unlocks quietly, with one summary toast.
  - New unlocks show **medal toasts**. If several unlock at once they are spaced out, with "…and N more" for extras.
  - Once earned, an achievement stays earned. Unlocks sync between devices, keeping the earliest date.
- **Achievements modal**:
  - Tier chips and a progress bar.
  - **Closest to unlocking** (top 3).
  - All / Unlocked / Locked filters.
  - Progress bars on locked achievements.

## 17. Folders & army points goals

- Create, rename or delete folders, for example "40K / Blood Angels" or "Star Wars / Shatterpoint".
- Each folder can have an optional **points goal**, set in steps of 50.
- You must keep at least one folder. Jobs and recipes in a deleted folder move to the first remaining folder.
- Folders appear as filters on Home, Queue and Recipes, and as milestones in Stats.

## 18. Multi-device sync, Smart Merge & backups

**Smart Merge**
- Every change is timestamped, down to individual fields and list items. The most recent edit wins, field by field.
- Deletions carry over to other devices instead of coming back.
- Work done on both devices is combined: time logs, checked steps, step completion timestamps (`stepDoneAt`, plus legacy `batchDoneAt` from older data), measured step time samples, photos, tags and sub-assemblies.
- The same paint, folder or recipe added on two devices becomes one item, and everything that referred to it is updated.
- Older files without timestamps still merge safely.
- **Merge preview**: before anything is applied, you see what will be added, updated (with the changed fields) and removed. A restore point is saved first.

**Linked Sync File (desktop Chrome/Edge)**
- Create a new sync file or link an existing one. The link is remembered across sessions.
- **⇅ Sync Now** pulls in changes, lets you review them, then writes the result back.
- **Auto-save on edit** pauses instead of overwriting when the file has changes from another device that you haven't merged yet.
- The app checks the file quietly at launch and whenever you return to it, and shows a "N changes from another device" banner.

**iPhone / iPad / Safari / Firefox**
- **⬆ Save to Files / iCloud** uses the share sheet. On computers the same button downloads the file.
- **⇄ Smart Merge File(s)** accepts several files at once, such as iCloud conflict copies ("… 2.json").
- Includes a how-to for syncing through iCloud Drive.
- A reminder banner appears at most every 12 hours when you have changes that haven't been synced.

**Backups**
- **↻ Replace State**: a full restore from a file, with a restore point saved first.
- **Local Restore Points**:
  - The 5 most recent snapshots are kept (2 when using localStorage).
  - One is saved automatically before every merge, sync, replace or reset. **+ Save Snapshot Now** saves one by hand.
- **Reset to Sample Data**:
  - The demo data has 4 folders, 14 paints, the "Ultramarines Parade Armor" recipe and 4 jobs.
  - A snapshot is saved before the reset.

## 19. Color science engine

- **CIELAB (D65) and CIEDE2000** are used for every color match. Match labels:

| Label | ΔE |
|---|---|
| Exact Twin | 2.6 or less |
| Close Match | 6.2 or less |
| Workable Sub | 11.5 or less |
| Nearest Tint | above 11.5 |

- Similarity % = 100 − 2.35 × ΔE.
- **Closest-paint finder** options:
  - Exclude a brand, to find cross-brand equivalents.
  - Skip Out paints.
  - Penalize metallic versus non-metallic mismatches.
- **Shadow / Midtone / Highlight trio**: the shadow target is 20 L darker with a cool shift, and the highlight target is 20 L lighter with a warm shift.
- **Mixing models**:
  - A fast blend for step swatches.
  - **Kubelka-Munk** spectral mixing (38 bands, 380–750 nm) for Mix Finder and owned mixes.
- **Photo engine**:
  - White balance, by tap or grey-world.
  - Glare detection and filling.
  - Tap-to-select parts by tracing edges.
  - Backdrop detection.
  - Tone bands for shadow, midtone, light and highlight.
  - k-means++ main colors.
  - Automatic screenshot cropping.
  - Processing is capped at about 110k pixels so it stays fast on phones.

## 20. Built-in data

**Master Catalog: 2,539 paints from 9 brands**

| Brand | Paints | Product lines |
|---|---|---|
| Citadel / Warhammer | 287 | Base, Layer, Edge, Shade, Contrast, Dry, Technical, Spray |
| Warhammer Tone Pro | 150 | 30 color families × 5 tones |
| Vallejo | 513 | Model Color, Game Color (incl. Metallic), Ink, Fluo, FX, Extra Opaque, Wash, Metal Color, True Metallic Metal (Light, Base, Shade, Airbrush), Surface Primer, Xpress Color (+ Intense) |
| AK Interactive | 636 | 3rd Gen (incl. Intense, Pastel, Fluo, Metallic, Ink, Color Punch, AFV, Figures, Air), Quick Gen, Enamel Washes/Effects/Streaking/Weathering/Filters |
| Pro Acryl | 168 | Core, Metallics, Transparent, Wash, Fluo, Signature, Prime, 1-Step sets |
| Army Painter | 460 | Warpaints Fanatic (triads, Metallic, Wash), Speedpaint 2.0, Warpaints Air, John Blanche Masterclass Vols 1–4 |
| Two Thin Coats | 210 | Waves 1–3, Metallics, Washes, Glazes, Dark Arts, Inks |
| Golden | 60 | SoFlat Matte |
| Liquitex | 55 | Professional Acrylic Ink (Core, Iridescent, Fluorescent, Muted) |

**38 preset schemes** (99 parts, 461 steps)
- Generic and technique schemes:
  - Black Templars and Blood Angels.
  - Hive Fleet Leviathan (fast, batch-ready).
  - Star Wars Legion Clone Trooper white.
  - Plasma coil & OSL glow.
  - Display-grade NMM gold.
- **32 'Eavy Archive box-art schemes**:
  - **Space Marines**: Ultramarines, Dark Angels, Imperial Fists, Space Wolves, Blood Angels, Black Templars, Salamanders, Raven Guard.
  - **Chaos Space Marines**: Black Legion, Death Guard, Thousand Sons, Alpha Legion.
  - **Astra Militarum**: Cadians, Krieg.
  - **T'au**: T'au Sept, Vior'la, Farsight.
  - **Tyranids**: Leviathan, Behemoth, Kraken.
  - **Other 40K factions**: Sororitas, Necrons, Goff Orks, Mechanicus, Votann, Drukhari.
  - **Age of Sigmar**: Hammers of Sigmar, Blood Knights, Freeguild Steelhelms, Chaos Warriors, Seraphon, Fyreslayers.

**12 techniques**
- Basecoat, Layer, Recess Shade, All-Over Wash, Contrast / Speedpaint, Glaze, Edge Highlight, Drybrush, Airbrush, Wet Blend, Stipple / Sponge, Weathering / Enamel.

## 21. Design, responsiveness & accessibility

**Visual design**
- A single dark "studio" theme: navy surfaces with an amber accent.
- Inter for text and JetBrains Mono for numbers, using system fallbacks so no fonts are downloaded.

**Phone layout**
- Modals open as bottom sheets, and the bottom bar handles navigation.
- Layout respects iPhone notch and home-indicator areas.
- Inputs use 16 px text so iOS doesn't zoom in.
- Buttons are at least 40 px tall.
- Off-screen cards are skipped when rendering, which keeps scrolling fast.

**Desktop layout**
- Tab row, centered dialogs (760 px, or 980 px for XL), and content up to 1200 px wide.

**Other**
- A print stylesheet produces the white Desk Reference Card.
- Accessibility touches:
  - `lang`.
  - An aria-label on the achievements button.
  - Title tooltips on most buttons.
  - Amber focus rings on inputs.
  - `prefers-reduced-motion` support for achievement toasts.

## 22. Tests & CI

- There are **31 test files**, using Node's built-in test runner and Playwright with Chromium. The tests load the app's code straight from `index.html`.
- **Unit tests**:
  - Sync engine (20 tests, including step timestamps/samples merge, synced palettes with tombstones, and a randomized 300-run convergence test).
  - Photo palette engine.
  - Feature pack: contrast analysis, Rack Map, QR, link codec, backlog analytics.
  - Recipe parser.
  - Step time profile: pause subtraction, idle-gap exclusion, batch per-model math, 4 profiles, 5-level fallback chain, edit/exclude overrides.
  - Session planner: window fit with cleanup buffer, 5+ distinct ranked plans for Reroll, dry-time hook, low-confidence flags, and the spoken-minutes parser (kept in the engine, though voice control was removed from Focus).
  - `readme.test.mjs`: the Read me Markdown renderer (headings, nested lists, tables, escaping, safe links) and that every Contents link in FEATURES.md has a target.
  - `session-wizard.test.mjs`: time fit with 5-min clean-up and 3-job cap, queued-only, out-of-stock blocking, by job order, by paint palette-only, unlock preview, paint ranking, pinned job, paint runs grouping.
  - Smart queueing: learned dry-time 25th-percentile blending & clamp, next-step ranking, color-run order preservation, and palette-change-minimizing optimizer (<50 ms for 4 jobs / ~40 steps).
  - Palette tools: viewport zoom/pan coordinate inversion, crop aspect presets & pre-analysis RGBA slicing, harmony classification, 60-30-10 roles, L* value check, generator lock preservation & variations, and `#palette=` link/QR codec.
- **End-to-end tests**:
  - Two-device sync.
  - iCloud / share-sheet sync.
  - Photo recipes and Convert.
  - Master Catalog.
  - Rack Audit (touch).
  - Blend Ladder.
  - Mix Finder.
  - Achievements.
  - Feature pack.
  - Job statuses.
  - Mass Add / CSV.
  - Recipe delete (confirm, Cancel keeps it, Delete removes it, Undo restores it).
  - Recipe editor (recipe screen with inline step editing, part reordering from the part menu).
  - Job linked paints (pick and save, chips in the job, discard guard, unlink with Undo, Save as Recipe).
  - Batch Matrix removed (multi-model jobs have no matrix toggle, checklist ticks persist, Focus has no per-model grid).
  - Welcome & tour (first visit only, automated browsers skip it, clean slate with Undo, replay and Escape).
  - Step time profile (timer pause/resume, sample recording, edit/exclude with Undo, Recipe/Job/Stats surfacing).
  - Read me (Tools › Read me renders FEATURES.md, search narrows and highlights, Contents links jump, offline copy).
  - Session wizard (by time Plan→Build→Review→Pull→Focus, plan-led Done, reload survival, Home desk card, time-up auto-log, remembered last session; Queue toggle limits jobs, card ▶ pins a job, open-ended session ended from Home with Done from Home; by paint uses only palette paints, Always start with last choice), old Pomodoro data ignored.
  - Smart queueing (multi-job Desk tray from Queue, concurrent part dry timers surviving reload, Switch Banner, Color Run Banner, Suggested Order).
  - Palette tools (photo zoom/crop, Palette from Photo extraction & Save, Random Palette Generator `L` lock / `Space` reroll / variations, and `#palette=` share link import).
- **CI**: GitHub Actions on Node 22 runs all unit tests (including `recipe-parser.test.mjs`, `step-profile.test.mjs`, `session-planner.test.mjs`, `smart-queue.test.mjs`, and `palette-tools.test.mjs`) and Playwright E2E tests on every push to main and every pull request.
