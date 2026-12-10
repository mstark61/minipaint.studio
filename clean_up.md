# Clean-up log

A record of code and files removed from MiniPaint Studio, so that if something breaks later we know where to look and how to bring it back.

Each entry names the commit the removal started from (the **base**). Anything removed can be restored from that commit with git.

---

## 2026-12-10 — Pomodoro removed, `backup/` purged

- **Base commit (before):** `9918bf2` "Achievements cleanup and recipe list fixes (#37)"
- **Branch:** `claude/kind-albattani-srictn`
- **Tests:** all 118 unit and in-browser tests pass after the change (`node --test` on every `*.test.mjs` in `tests/`).

### 1. `backup/` folder deleted (98,000 lines, 4.7 MB)

| File removed | Lines |
|---|---|
| `backup/index-2026-12-06.html` | 18,605 |
| `backup/index-2026-12-06-pre-bulk-jobs.html` | 18,625 |
| `backup/index-2026-12-06-pre-mass-add-recipe.html` | 19,439 |
| `backup/index-2026-12-06-before-details-stage.html` | 19,542 |
| `backup/index-2026-12-07-pre-mix-finder.html` | 21,526 |

- **Why:** they were old full copies of `index.html`. Nothing loaded them, but GitHub Pages served them as live, out-of-date versions of the app. Git history already keeps every version.
- **Also changed:** the comment at the end of `sw.js` that mentioned "the backup/ copy".
- **If you need one back:** the same versions are in git history:
  - `git show 9918bf2:backup/index-2026-12-07-pre-mix-finder.html > old.html` gets one file back exactly.
  - Or check out the commit just before a feature PR, e.g. `git show eb11506~1:index.html` (before Mix Finder).
- **What could break:** nothing in the app. Only an external bookmark straight to a `backup/...html` URL.

### 2. Pomodoro removed (about 290 lines of `index.html`)

Pomodoro was already switched off in the UI in #32 (it was behind the localStorage flag `minipaint_feature_pomodoro`). It's now deleted outright. The **fixed-window countdown** and **Quick session** share code with it and are kept unchanged.

#### What was removed, by area

Line numbers are from the base commit `9918bf2`.

**`src/state/timer.js`**

| Removed | Base lines (approx.) |
|---|---|
| `pomodoroPrefs` and `pomodoro` fields in `defaultSessionTools()` / `loadSessionTools()` | 12479–12497 |
| `POMODORO_FLAG_KEY`, `isPomodoroEnabled`, `getPomodoroPrefs`, `savePomodoroPrefs` | 12517–12535 |
| `pomodoro_work` / `pomodoro_break` chime tones in `playSessionChime` | 12555–12556 |
| `getPomodoroRemainingMs` | 12594–12598 |
| Pomodoro clause in `hasAnyRunningClock` | 12604 |
| Pomodoro half of the header countdown pill in `updateLiveTimerClocks` (the 🍅 / ☕ label, Skip button toggle), and the `desk-pomo-clock` update | 12665–12702 |
| "2. Pomodoro check" in `checkSessionTimers` (work-block auto-log, break transitions) | 12747–12805 |
| Pomodoro job hand-off in `startTimerForJob` | 12841–12844 |
| `startPomodoro`, `skipPomodoroBreak`, `stopPomodoro` | 12930–12995 |
| Pomodoro line in `describeTimeLeft` (the "how long left" voice answer) | 13083–13086 |
| Exports of all of the above | 13112–13121 |

**`src/views/deskMode.js` (Focus)**

| Removed | Base lines (approx.) |
|---|---|
| Pomodoro imports | 16124–16125 |
| "start pomodoro" / "begin pomodoro" / "skip break" voice commands | 16299–16308 |
| Pomodoro panel render call in the Focus timer card | 16951–16965 |
| Panel button handlers (`data-pomo-preset`, `desk-pomo-start/skip/stop`) | 17390–17414 |
| `renderDeskPomodoroBox` and its comment block | 17427–17470 |

**`src/app.js`**

| Removed | Base lines (approx.) |
|---|---|
| `skipPomodoroBreak`, `stopPomodoro` imports | 27926 |
| `#global-countdown-skip` click handler; `stopPomodoro()` call in the countdown ✕ handler | 28592–28595 |

**Header HTML**

- The `#global-countdown-skip` "Skip" button in the countdown pill (base line 2329).
- "Pomodoro" wording in the pill's comment and the ✕ button's tooltip, which now says "Clear countdown".

**Other**

- The "Pomodoros" wording in a comment in `achievementsView.js` (comment only).

#### Behaviour changes to know about

1. **Old saved data is dropped quietly.** If a device has `pomodoro` / `pomodoroPrefs` in localStorage key `minipaint_session_tools_v1`, they're ignored on load and disappear at the next save. A Pomodoro block that was running when the user updated is **not** auto-logged.
2. **The `minipaint_feature_pomodoro` flag no longer does anything.** It's left in localStorage but harmless.
3. **Saying "start pomodoro" or "skip break" in Focus voice control** now does nothing. Before, it also did nothing unless the flag was set.
4. **Past time logs are untouched.** Logs with the note "Pomodoro work block #N" still count normally in stats and achievements. No achievement depended on Pomodoro.
5. **The countdown pill** now only ever shows `⏳ mm:ss` plus ✕. Its hide-during-Quick-session rule is the same as before.

#### Tests changed

- `tests/session-tools-e2e.test.mjs`: removed the test "Pomodoro custom presets, work block auto-logging across a reload, and voice commands" and the test "Focus hides the Pomodoro panel by default". Added one replacement test, "Pomodoro is gone: old saved Pomodoro state and flag are ignored, Focus has no panel". It checks:
  - an old device's Pomodoro state and flag are ignored;
  - nothing gets auto-logged;
  - the Pomodoro voice phrases are harmless;
  - there is no Pomodoro panel or Skip button;
  - the countdown pill still starts and clears.

#### Docs changed

- `FEATURES.md`:
  - the header pill description;
  - the voice command list;
  - the Focus tools list, where the "Pomodoro (switched off)" line was removed;
  - the "Pomodoro & fixed-window countdown" section, now "Fixed-window countdown";
  - the test coverage list.

#### Where to look if something breaks

| Symptom | Look here |
|---|---|
| Countdown pill missing, stuck, or showing the wrong time | `updateLiveTimerClocks` in `src/state/timer.js` ("Update the Fixed-Window Countdown pill") |
| Quick session not ending or logging when time is up | `checkSessionTimers` → "1. Fixed-window countdown check" → `finishQuickSession` |
| Timer loop not ticking, e.g. dry timers frozen | `hasAnyRunningClock` / `syncTimerLoop` |
| Focus timer card layout looks off | The `getSessionToolsState()` block in `renderDeskOverlay` (`src/views/deskMode.js`), where the panel call was removed |
| A JavaScript error mentioning `Pomodoro` | A leftover call somewhere. `grep -n -i pomodoro index.html` should only find the one comment in `loadSessionTools` |

#### How to bring Pomodoro back

The whole feature, UI included, is intact in the base commit:

```
git show 9918bf2:index.html > /tmp/index-with-pomodoro.html
```

You can also revert the clean-up commit on this branch. The original Pomodoro tests are in `git show 9918bf2:tests/session-tools-e2e.test.mjs`.

---

## 2026-12-10 (part 2) — Dead code, orphaned handlers, CSS, tests and docs

- **Base commit (before):** `2081f12` "Remove Pomodoro and purge backup/ folder" (line numbers below are from this commit)
- **Branch / PR:** `claude/kind-albattani-srictn`, PR #38
- **Tests:** all 118 unit and in-browser tests pass (`cd tests && npm run test:all`).

### 1. Old recipe editor removed (`openRecipeModal`, about 316 lines)

- **What:** `openRecipeModal` in `src/views/recipesView.js` (base lines 22514–22833). This was the old "New Paint & Mix Recipe" / "Edit Paint Recipe" pop-up.
- **Why:** the Recipes Studio (2-column editor) replaced it. Its only caller was the `[data-edit-recipe]` click handler, and no button in the app has emitted `data-edit-recipe` since the Studio rebuild (commit `6191a1f`). Nothing could open it.
- **Also removed:** its export, and the `openRecipeModal` import in `src/app.js`.
- **If something breaks:** you'd see "openRecipeModal is not defined" in the console from some path I missed. `grep -n openRecipeModal index.html` should find nothing. To restore: `git show 2081f12:index.html` and copy the function back.

### 2. Orphaned click handlers removed

Each of these waited for a button that no longer exists anywhere in the app.

| Handler | Base line | Button was removed in |
|---|---|---|
| `[data-remove-job-paint]` (remove a paint from a job) | 28557 | #35 (Linked Palette list removed). Paints are now linked and unlinked with the 🎨 Paints picker |
| `[data-open-timebox]` | 28410 | #32 (Desk → Focus). The Quick session modal still opens from its own buttons, `T` and voice |
| `[data-edit-recipe]` | 28449 | Recipes Studio rebuild (`6191a1f`) |
| `[data-export-recipe]` | 21856 | #12. Single-recipe JSON export still works from the Share / QR modal (`exportSingleRecipeJson` is kept) |
| `[data-badge-paints]` badge update, plus the now-unused `computeShoppingList()` call | 27719 | Paint Rack rename (`430c802`) |

### 3. Dead functions and constants removed

| Name | Module | Base line | Notes |
|---|---|---|---|
| `deltaEHex` | `src/utils/color.js` | 6321 | Exported; no caller anywhere, tests included |
| `ensureMeta` | `src/sync/engine.js` | 8692 | Exported; no caller. The sync engine uses `normalizeMeta` / `stampChanges` instead |
| `JOB_STATUS_KEYS` | `src/db/storage.js` | 9260 | Never read. The list of status keys is kept in the comment above `JOB_STATUS_ALIASES` |
| `shiftHex` | `src/views/schemeTools.js` | 14870 | Never called |
| `DEF_BY_ID` | `src/views/achievementsView.js` | 26349 | Never read |

**Unused imports removed** (names a module imported but never used):
- `uid` in `store.js`
- `normalizeHex` in `photoRecipe.js`
- `labToHex` in `rackMap.js`
- `STOCK_LABELS` in `catalogView.js`
- `renderPaintsView` and `openAchievementsModal` in `app.js`

The functions themselves still exist and are used elsewhere.

**Kept on purpose** (used only by tests, but they're the tested core of their features): `growRegion`, `cropImageRgba`, `estimateJobStepTotal`, `generateRankedPlans`.

### 4. Unused CSS and ids removed

- **CSS classes:**
  - `.pw-step-row` / `.pw-step-label` (base lines 1632, 1638, 1641, 1642). Line 1632 was shared with `.cv-row`, which stays.
  - `.bulk-toolbar-btns` (2050, 2080, 2081).
  - `.filter-sheet-opts` (2279).
- **CSS variables:** `--purple`, `--purple-soft`, `--purple-border` (57–59).
- **Ids that nothing referred to:** `desk-color-run-banner`, `rack-count-note`, `pf-stock` (the select keeps `name="stock"`), `pg-harmony-label`, `studio-wrap`, `tools-hub`. Only the `id` attribute was dropped; each element and its classes stay.
- **If something looks off:** a layout change in the Recipe-from-Photo wizard rows, the Mass Add toolbar or the filter sheet would point here, but none of these classes appeared anywhere in the markup.

### 5. Code comments fixed

- The module marker above `toolsView.js` wrongly said `src/app.js` (base line 27567). It now says `src/views/toolsView.js`, and `src/app.js` has its own marker.
- The mobile nav comment "6-slot with Desk Mode" now says "with Focus".

### 6. Tests and CI

- `.github/workflows/tests.yml` now also runs `recipe-delete-e2e.test.mjs` and `welcome-tour-e2e.test.mjs`. CI previously skipped them.
- `tests/package.json`:
  - `test:e2e` now runs all 17 `*-e2e` files (it only ran the 2 sync tests).
  - `test:all` was rebuilt from the same lists.
  - The redundant `test:photo-e2e` and `test:achievements` scripts were removed; use `node --test <file>` for a single file.
- `tests/palette-tools-e2e.test.mjs` now loads Playwright with `createRequire`, like every other test. Its `import ... from 'playwright'` failed wherever Playwright wasn't installed in `tests/node_modules`.

### 7. Docs

- `README.md`:
  - Blend Ladder, Mix Finder, Rack Audit and Rack Map now point to the **Tools** tab.
  - "From a photo" is now under **+ New ▾**.
  - "At the Desk" is now "Focus".
  - The achievement count is now 121, not 100.
  - The Tests section now uses the npm scripts.
- `FEATURES.md`: replaced "+ Select Paints" with "🎨 Paints (N)" and removed the "Linked Palette" line, both changed in #35.
- **Correction to part 1 and the audit:** the achievement total is **121**, not 124.

### Not done (decided against)

- **Renaming the "Desk" ids and code names** (`deskMode.js`, `desk-*` ids, `data-launch-desk`) to "Focus": about 195 references, and tests depend on the ids. It's churn with no change for users.
- **Trimming export lists:** names exported but used only inside their own module. That's harmless noise, and some are reached by tests through `window.__modules`.

---

## Still open

Nothing from the 2026-12-10 audit is left open. See "Not done (decided against)" above.
