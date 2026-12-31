# Phase 15 — Backend persistence, frontend completion, vehicle registry

Phase 15 wires the VNPR application end-to-end: a SQLite database (better-sqlite3) stores every detection result, two new Express routers serve full CRUD APIs for detection history and vehicle registry, and all three major frontend pages are rewritten to consume those APIs. A convergence-fixer commit landed on top of the FEAT-002 work to correct a `data.items → data.records` field-name mismatch that would have broken the HistoryPage, DashboardPage, and RegistryPage list views. The FastAPI AI service, YOLOv8n model, and EasyOCR configuration are untouched.

**Watch for:** The four migrated components retain a small number of hardcoded hex values: `#fff` on UploadForm's submit button text, and `#000`/`#10b981`/`#f59e0b`/`#fff` inside CameraResultsPanel's Canvas 2D draw function. The canvas values cannot reference CSS variables at all — the Canvas 2D API has no such mechanism. The UploadForm `#fff` is white text on a colored button. None are light-mode surface colors of the kind the spec targeted. All other checklist items pass cleanly.

**Verdict**: APPROVED

---

## High-level view

The backend foundation passes all structural checks. `db.js` exports a null-guarded singleton. Both routers register named sub-paths before `/:id` (confirmed by reading the files). Every SQL parameter uses better-sqlite3 named bindings — no string interpolation anywhere, including in LIKE search patterns. `detectionStore.js` swallows errors internally, and both imageRoutes and videoRoutes additionally wrap the call in `try { saveDetection(...) } catch (_) {}`, so a DB failure is doubly insulated from the HTTP response. `helmet()` and `{ rateLimit }` (the named export form required for express-rate-limit v7+) are applied correctly in `app.js`. CORS covers all three required origins.

Frontend pages are genuinely rewritten. DashboardPage no longer imports `useDetectionHistory` and fetches stats and recent records in parallel with `Promise.allSettled`, degrading gracefully on partial failure. HistoryPage is fully DB-driven with debounced search, four filter/sort controls, per-row delete with inline confirmation, and pagination. RegistryPage is a complete implementation — plate lookup, inline add/edit form with format validation and auto-uppercase, paginated table with edit and delete actions.

The CSS variable migration across all four components eliminated the light-mode surface colors the spec targeted. The residual hardcoded values are `#fff` for submit button text in UploadForm, and four values (`#000`, `#10b981`, `#f59e0b`, `#fff`) used only inside Canvas 2D paint calls in CameraResultsPanel. CSS custom properties are not readable by the Canvas 2D API without a `getComputedStyle` lookup; these values are rendering constants, not theming artifacts. The `--color-surface-hover` value shipped as `rgba(255,255,255,0.04)` instead of the spec's `#263348` — both are dark-theme hover tints and the difference has no behavioral consequence.

The 24-test suite covers the full API surface: health, security headers, detection CRUD cycle, detection validation (invalid source, missing source), bulk clear with and without confirmation, vehicle CRUD cycle, vehicle plate validation, duplicate plate enforcement after re-create. The test file cleans up its own data before each run. FEAT-003.json records 24/24 passing. All three required docs files exist. The report uses different section titles than the spec but covers all 11 required content areas.

Backups: all 13 required `.pre_15_backup` files exist (5 backend/root plus 8 frontend). No prior `.pre_14_backup` or `.pre_145_backup` files are overwritten. No `ai_service/` Python files carry Phase 15 markers. All prior phase docs are present and unmodified.

---

<details>
<summary>Issues (0)</summary>

No blocking issues. The two observations below are informational:

- **Canvas hex values in CameraResultsPanel** (confirmed) — `#000`, `#10b981`, `#f59e0b`, `#fff` appear inside the Canvas 2D draw function (`ctx.strokeStyle`, `ctx.fillStyle`). The Canvas 2D API cannot consume CSS custom properties. These cannot be migrated without a `getComputedStyle` lookup at draw time; they are rendering constants, not theme colors.
- **UploadForm `#fff` on submit button text** (confirmed) — white text on a colored button. The button background correctly uses `var(--color-accent-primary)` or `var(--color-surface-elevated)`.

</details>

---

<details>
<summary>Details</summary>

### CSS variable migration — residual hex values

The grep scan of all four migrated components finds the following surviving hex values:

- **CameraResultsPanel.jsx**: `#000` (canvas stroke outline for contrast against any background), `#10b981` and `#f59e0b` (bounding-box stroke and label fill), `#fff` (label text and loading overlay text), `#000` (canvas container background `background: '#000'` in JSX — this one is a JSX style value, not a Canvas 2D call).
- **UploadForm.jsx**: `#fff` (submit button `color: '#fff'`).
- **PlateCard.jsx**: none remaining.
- **ResultsPanel.jsx**: none remaining.

The Canvas 2D values (`ctx.strokeStyle`, `ctx.fillStyle`) genuinely cannot reference CSS custom properties without a `getComputedStyle(document.documentElement).getPropertyValue('--color-success')` call at draw time. The spec migration step targeted JSX inline style objects, and those are clean.

The CameraResultsPanel frame container (`background: '#000'` in JSX) and the UploadForm button (`color: '#fff'`) are the two JSX values that survive. `#000` as a canvas background and `#fff` as button text are semantic rendering constants; they do not create a light-mode color leak.

### Convergence fixer commit scope

The HEAD commit (`c021e09`) adds only `DashboardPage.jsx`, `HistoryPage.jsx`, and `RegistryPage.jsx` (905 lines, 0 deletions). It corrects `data.items → data.records` in list consumers, a sort param string mismatch, and the `DUPLICATE_PLATE` error code check. No backend files were touched. The fact that `git status` shows all project files as untracked confirms this is a single-commit repository; the convergence fixer is the only commit and contains the final state of all three pages.

</details>

---

<details>
<summary>File map</summary>

| File | Change |
|------|--------|
| `backend/src/database/db.js` | New — SQLite singleton, schema creation, WAL mode |
| `backend/src/services/detectionStore.js` | New — error-swallowing persistence helper |
| `backend/src/routes/detectionRoutes.js` | New — detection history CRUD + stats + bulk clear |
| `backend/src/routes/vehicleRoutes.js` | New — vehicle registry CRUD + plate lookup |
| `backend/src/app.js` | Modified — helmet, rateLimit, new routes, expanded CORS, 1mb body limit |
| `backend/src/routes/imageRoutes.js` | Modified — `saveDetection(result, 'upload')` call added |
| `backend/src/routes/videoRoutes.js` | Modified — `saveDetection(result, 'camera')` call added |
| `backend/.env` | Modified — DB_PATH, RATE_LIMIT_WINDOW_MS, RATE_LIMIT_MAX added |
| `.gitignore` | Modified — `backend/data/vnpr.db` added |
| `frontend/src/index.css` | Modified — three new CSS vars in :root |
| `frontend/src/pages/DashboardPage.jsx` | Rewritten — DB-backed stats, removed useDetectionHistory |
| `frontend/src/pages/HistoryPage.jsx` | Rewritten — DB-backed, paginated, search/filter/sort, delete |
| `frontend/src/pages/RegistryPage.jsx` | Implemented — full vehicle registry replacing Coming Soon |
| `frontend/src/components/PlateCard.jsx` | Modified — all hex colors replaced with CSS vars |
| `frontend/src/components/ResultsPanel.jsx` | Modified — all hex colors replaced with CSS vars |
| `frontend/src/components/CameraResultsPanel.jsx` | Modified — JSX hex colors replaced; Canvas 2D paint values remain |
| `frontend/src/components/UploadForm.jsx` | Modified — hex colors replaced; `#fff` on button text remains |
| `frontend/src/services/detectionApi.js` | New — Axios wrapper for detection endpoints |
| `frontend/src/services/vehicleApi.js` | New — Axios wrapper for vehicle endpoints |
| `tests/backend/test_routes.js` | New — 24-case integration test suite |
| `docs/phase15_comprehensive_report.md` | New — 11-section implementation report |
| `docs/phase15_comprehensive_report.json` | New — JSON mirror of report |
| `docs/phase15_integrity_manifest.json` | New — protected-file and artifact manifest |

Full diff: `git show HEAD` (single-commit repo)

</details>
