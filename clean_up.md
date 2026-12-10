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

## Still open (found in the audit, not yet done)

- Orphaned click handlers whose buttons no longer exist: `data-remove-job-paint`, `data-open-timebox`, `data-edit-recipe`, `data-export-recipe`, `data-badge-paints`.
- Dead functions and constants: `shiftHex`, `DEF_BY_ID`, `JOB_STATUS_KEYS`, `deltaEHex`, `ensureMeta`.
- About 11 lines of unused CSS (`.pw-step-row`, `.bulk-toolbar-btns`, `.filter-sheet-opts`, `--purple*`) and 6 ids nothing refers to.
- CI skips `recipe-delete-e2e` and `welcome-tour-e2e`, and `tests/package.json` `test:e2e` lists only the sync tests.
- `palette-tools-e2e.test.mjs` imports `playwright` differently from the other tests. It fails where `tests/node_modules` isn't installed, though CI installs it.
- The README is out of date (achievement count, where the tools live, "At the Desk").
- `index.html` has a wrong module marker: it says `src/app.js` above `toolsView.js`.
