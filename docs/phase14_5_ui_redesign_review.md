# Phase 14.5 UI/UX Redesign — React Router SPA with Dark-Navy Dashboard

This phase transforms the existing two-tab React app into a full React Router v6 SPA with a persistent sidebar shell, a design token system, and six routed pages. The existing detection logic (CameraPanel, UploadForm, ResultsPanel, CameraResultsPanel, PlateCard, api.js) is entirely preserved — the new code wraps it, it does not replace it. The approach introduces a session-only `DetectionHistoryContext` that records detections in memory without touching any database or localStorage, in direct compliance with the Phase 14.5 scope. A `tokens.js` file documents the design system values, and `index.css` translates them into CSS custom properties consumed throughout.

**Watch for:**
- `tokens.js` is never actually imported anywhere — the design system is duplicated rather than authoritative **(confirmed)**
- `PlateCard.jsx`, `CameraResultsPanel.jsx`, `ResultsPanel.jsx`, and `UploadForm.jsx` retain hardcoded light-mode colors that clash with the dark shell **(confirmed)**
- The mobile sidebar overlay and drawer are rendered with `display: none` via CSS class toggling even when React state says they should be visible — the drawer will not appear on mobile **(confirmed)**
- `AppShell` and `DashboardPage` each make an independent `/health/ai` polling call, doubling network traffic **(confirmed)**

**Verdict**: NEEDS_CHANGES

---

## High-level view

Router wiring passes: `BrowserRouter` is in `main.jsx` only, `AppShell` renders `<Outlet />`, and all six routes resolve. `DetectionHistoryContext` correctly exposes `addDetection`, `history`, and `clearHistory`; both `CameraPage` and `UploadPage` call `addDetection` after a confirmed successful response.

`tokens.js` is never imported anywhere. All components read from the CSS custom properties in `index.css`. The two sources are consistent now but will drift — edits to `tokens.js` have no effect on the running app.

The unchanged legacy components (`PlateCard`, `CameraResultsPanel`, `ResultsPanel`, `UploadForm`) use hardcoded light-mode colors (`#ffffff`, `#f9fafb`, `#e5e7eb`, `#6b7280`, etc.). Rendered inside dark-surface `Card` wrappers, their white/gray backgrounds create visible light islands — the confidence grid in `CameraResultsPanel`, the `PlateCard` white card, and the `UploadForm` drop zone are the most obvious. These files are out of scope for this phase, but the visual clash is real.

The mobile sidebar has a confirmed visibility defect. The overlay `<div>` and mobile `<aside>` are rendered with `style={{ display: 'none' }}`, then the inline `<style>` block overrides that with `display: block/flex !important` for all viewports ≤768px — unconditionally, regardless of `mobileOpen` state. The `{mobileOpen && ...}` DOM guard works as the actual show/hide mechanism, but the `!important` rule fights any future attempt to suppress visibility via style and can produce flicker at the breakpoint boundary. The fix is to remove `display: none` from the overlay and drawer and let the DOM guard do the work alone.

`AppShell` polls `/health/ai` every 60 seconds and passes `aiStatus` through the Outlet context. `DashboardPage` ignores that context value and fires its own independent one-shot call to the same endpoint on mount, doubling the network traffic at page load.

---

<details>
<summary>Issues (5)</summary>

1. **`tokens.js` is dead code** — The file is never imported; edits to it have no effect. Either import it and use it to generate CSS variables programmatically, or delete it and treat `index.css` as the single source of truth. As-is it will mislead future contributors.

2. **Mobile sidebar visibility defect** — The overlay `<div>` and mobile `<aside>` carry `style={{ display: 'none' }}`, but the inline `@media (max-width: 768px)` block overrides them with `display: block/flex !important` unconditionally, independent of `mobileOpen` state. Remove `display: none` from both elements and rely on the existing `{mobileOpen && ...}` DOM guard to control their presence. The media query then only needs to handle the hamburger button.

3. **Dual `/health/ai` polling** — `AppShell` polls `/health/ai` every 60 seconds and passes `aiStatus` through the Outlet context. `DashboardPage` ignores it and fires its own one-shot call on mount. Use `useOutletContext()` in `DashboardPage` to consume the already-available `aiStatus`.

4. **Legacy components use hardcoded light-mode colors** — `PlateCard`, `CameraResultsPanel`, `ResultsPanel`, and `UploadForm` use hardcoded `#ffffff`, `#f9fafb`, `#f3f4f6`, `#e5e7eb`, `#6b7280`, etc. Rendered inside dark-surface `Card` wrappers, they produce visible light islands. Schedule migration to CSS variables in Phase 15.

5. **Inline `@keyframes spin` defined in three places** — `Spinner.jsx`, `UploadPage.jsx`, and `CameraPage.jsx` each inject an identical `@keyframes spin` `<style>` block. Move the rule to `index.css` and replace the inline spinner spans in `UploadPage` and `CameraPage` with the `<Spinner />` component.

</details>

---

<details>
<summary>Details</summary>

## `DetectionHistoryContext` — multi-plate truncation

`addDetection` extracts convenience fields (`plateText`, `detConf`, `ocrConf`, `plateStatus`) from `result.plates?.[0]` only. If the AI service returns multiple plates in one response, only the first appears in the history summary row and the dashboard's Recent Activity list. The full `plates` array is stored in `record.plates`, so a future `HistoryPage` expansion could surface all plates per record without data loss, but the current display silently drops plates beyond the first.

## `AppShell` and `DashboardPage` dual health polling

`AppShell` starts a 60-second polling interval for `/health/ai` on mount and passes the result down through the Outlet context (`<Outlet context={{aiStatus}} />`). `DashboardPage` ignores that context value and independently fires its own `api.get('/health/ai')` call, storing a local `aiStatus` state used only in that page's System Status card. Two concurrent HTTP calls go to the same endpoint on page load. `DashboardPage` should call `useOutletContext()` and read `aiStatus` from there.

## Mobile sidebar visibility defect

The specific failure path:

```
Sidebar.jsx renders:
  {mobileOpen && (
    <>
      <div style={{ display: 'none' }} className="sidebar-overlay" />
      <aside style={{ display: 'none' }} className="sidebar-mobile" />
    </>
  )}

<style>{`
  @media (max-width: 768px) {
    .sidebar-overlay { display: block !important; }
    .sidebar-mobile  { display: flex !important; ... }
  }
`}</style>
```

When `mobileOpen` is `false`, the elements are absent from the DOM (the `&&` guard removes them), so the CSS never applies. When `mobileOpen` becomes `true`, the elements are rendered with `display: none`, then the media query immediately overrides that with `!important` on any viewport ≤768px. The drawer therefore appears as soon as `mobileOpen` is true, which is the intended behavior — but the `!important` override means the initial `display: none` style is permanently overruled. Any future close animation or programmatic style suppression will be blocked by the same `!important` rule.

The fix: remove `style={{ display: 'none' }}` from the overlay and drawer. The `{mobileOpen && ...}` DOM guard already controls their presence; the media query only needs to handle the hamburger button show/hide.

## Inline `@keyframes spin` duplication

`Spinner.jsx`, `UploadPage.jsx`, and `CameraPage.jsx` each inject their own `<style>` tag with an identical `@keyframes spin` rule. `UploadPage` and `CameraPage` should use the `<Spinner />` component and remove their inline span-plus-style blocks. The rule belongs in `index.css`.

</details>

---

<details>
<summary>File map</summary>

| File | Change |
|------|--------|
| `src/styles/tokens.js` | New — design token JS object; not imported anywhere |
| `src/index.css` | New — CSS custom properties, reset, global typography, reduced-motion |
| `src/context/DetectionHistoryContext.jsx` | New — session-only detection store with `useReducer` |
| `src/components/layout/AppShell.jsx` | New — Sidebar + TopBar + `<Outlet>` shell with AI health polling |
| `src/components/layout/Sidebar.jsx` | New — NavLink-based sidebar with mobile hamburger drawer |
| `src/components/layout/TopBar.jsx` | New — per-route title bar with AI status indicator |
| `src/components/ui/Badge.jsx` | New — status pill with six color variants |
| `src/components/ui/Button.jsx` | New — primary/secondary/ghost/danger/teal variants with hover state |
| `src/components/ui/Card.jsx` | New — dark surface card with optional header and action slot |
| `src/components/ui/EmptyState.jsx` | New — centered icon + title + message + CTA block |
| `src/components/ui/PageHeader.jsx` | New — page title + description + action slot |
| `src/components/ui/Spinner.jsx` | New — spinning CSS animation indicator |
| `src/components/ui/StatusDot.jsx` | New — colored dot with online/offline/loading/unknown states |
| `src/pages/DashboardPage.jsx` | New — session stats, system status, recent activity |
| `src/pages/CameraPage.jsx` | New — CameraPanel wrapper with history integration |
| `src/pages/UploadPage.jsx` | New — UploadForm wrapper with history integration |
| `src/pages/HistoryPage.jsx` | New — session detection table with empty state |
| `src/pages/AboutPage.jsx` | New — tech stack and phase history |
| `src/pages/RegistryPage.jsx` | New — coming-soon placeholder for Phase 15 |
| `src/App.jsx` | Modified — replaced two-tab layout with `<Routes>/<Route>` tree |
| `src/main.jsx` | Modified — added `<BrowserRouter>` and `<DetectionHistoryProvider>` wrappers |

Full source: `D:\OneDrive\Desktop\Vehicle-Number-Plate-Recognition\frontend\src`

</details>
