# Reorganize landing page settings
> wf-plan plan `landing-settings` revision 1 | status **final** | lane full | risk R1 | base 5ff8b1b97434 | updated 2026-12-01T21:05:56.798Z
_Generated from plan.json by wf_plan.py. Edit plan.json, not this file._
## Request

> on the landing page, I want to clean up and reorganize the settings options. Do research on the best UI/UX practice for this. right now it is a lot of words floating in space, and doesnt feel properly at home where it is

## Problem

The landing page's settings read as loose text floating between the title banner and the card grid: a centred 'Audio source active' line with a ghost 'Audio settings' / 'Connect audio' button, then a centred Enhanced graphics Section with a switch, badge and a paragraph of help. There is no container, heading or hierarchy, so the settings do not look like a settings area and compete with the cards. Inside the visualizers the ControlPanel and the Audio source dialog each have their own look (details sections, footer of buttons and checkboxes, long help paragraphs), so the app has no single, consistent settings pattern.

**Users:** Casual visitor who opens the landing page, connects audio and picks a visualizer; Returning power user who tunes sync offset, normalization and graphics quality

**Evidence:**
- User: landing settings are 'a lot of words floating in space' and do not feel at home.
- LandingPage.tsx renders a centred status line with a ghost button and a centred EnhancedGraphicsToggle Section with badge and paragraph, no container.
- Research: Android settings design guidelines (developer.android.com/design/ui/mobile/guides/patterns/settings), Carbon forms pattern (carbondesignsystem.com/patterns/forms-pattern), NN/g forms topic on grouping with white space, WooCommerce settings guidelines.

## Goals

- The landing page settings sit in one clearly bounded, labelled area with a visible hierarchy (audio status first, then quick settings), using the app's surface tokens.
- Text is cut down: 1-3 word labels, at most one short hint line per setting, longer explanations behind progressive disclosure.
- Casual users see only the essential settings; advanced tuning (sync offset, normalize tuning) is tucked behind an Advanced disclosure.
- The visualizer ControlPanel and the Audio source dialog use the same settings group and row pattern as the landing page, so settings look the same everywhere.

## Non-goals

- No new settings and no change to what any setting does, its default, its storage key or the AudioEngine API.
- No redesign of the title banner, visualization cards or coming-soon strip beyond spacing around the new settings area.
- No change to visualizer-specific control definitions (controls config files), only how ControlPanel renders them.
- No new UI library or design-system dependency; reuse app/components/ui and Tailwind tokens.

## Success metrics

- A LandingSettings unit test counts visible words in the settings area at first render and asserts it is at most half of the recorded pre-change count (status line plus Enhanced graphics section).
- Lighthouse on / keeps accessibility >= 0.95 and performance >= 0.9; axe reports no serious violations on /, the Audio source dialog and a visualizer page with the panel open.
- The size-limit budget passes without raising limits.

## Constraints

- Reuse ~/components/ui primitives (Section, Switch, Range, Button, Badge, Dialog, Checkbox) and existing tokens (bg-surface-*, text-text, text-text-muted, rounded-ui); named exports only; comments explain why (AGENTS.md rules 1, 6, 7).
- Setting values stay owned where they are: AudioEngine (source, normalize, normalizeSettings, syncOffsetMs via storage.ts) and enhancedGraphicsStore; UI only reads and writes through them.
- Every switch and range keeps an accessible name and aria-describedby hint; disclosure uses native details/summary or a button with aria-expanded; keyboard reachable; motion respects motion-reduce.
- Changed labels require updating LandingPage.test.tsx, ActiveSourcePanel.test.tsx, SyncOffsetSetting.test.tsx, EnhancedGraphicsToggle.test.tsx, ControlPanel tests, the shared e2e helpers (e2e/visualizers.ts, e2e/cursorSweep.ts) and e2e specs; visual baselines regenerate via the Update visual snapshots workflow on the PR branch.
- The session git status shows LandingPage.tsx modified in the working tree; at implementation start, check git diff and either commit those edits or fold them into S2, starting from base 5ff8b1b plus that diff.
- Coverage stays >= 95%; format, lint, typecheck, build, e2e, size and lighthouse pass.

## Acceptance criteria

| ID | Given | When | Then |
| --- | --- | --- | --- |
| AC1 | the landing page at desktop and 375px widths | it first renders | the audio status and quick settings appear inside one surfaced container with a visible heading and left-aligned rows, between the title banner and the card grid, and no settings text sits loose on the page background |
| AC2 | the landing page with no audio captured, and again with audio capturing | it renders | the status row shows a not-connected state with a primary Connect audio action, or the active-source state with an action that opens the Audio source dialog; when capture starts or stops (including the silent resume of a saved device on mount) the row updates in place without a reload and without shifting the layout |
| AC3 | the landing settings area | it renders | each row shows a 1-3 word label with its control on the same row and at most one muted hint line; longer explanations are visible only after the user opens an info or Advanced disclosure |
| AC4 | the Audio source dialog with a source active | it opens | normalize tuning and sync offset are inside a collapsed Advanced disclosure, and opening it shows them with their reset actions working as before |
| AC5 | any setting changed from the landing page, dialog or panel | the page reloads | the value persists under the same storage key as before and visualizers read the same value |
| AC6 | a visualizer's ControlPanel is open | it renders | its sections, rows, hints and footer use the same shared settings group and row components as the landing page (same heading style, row spacing, label column and hint style) |
| AC7 | keyboard-only and screen-reader use | navigating the landing settings, the dialog and the ControlPanel | every control is reachable in visual order with an accessible name and description, disclosures announce expanded state, and axe reports no serious violations |
| AC8 | the full check suite | run after the change | format, lint, typecheck, test:coverage (>= 95%), build, size, lighthouse and test:e2e pass, with visual baselines regenerated and reviewed |
| AC9 | the e2e helper that opens settings sections (openAllSections) on a visualizer panel | the settings-panel visual baselines are captured | only section and Advanced disclosures are opened (selected by a data attribute), info disclosures stay closed, and the helper terminates |

## Decisions

| ID | Question | Answer | Decided by | Rationale |
| --- | --- | --- | --- | --- |
| D1 | Scope | Landing settings, the Audio source dialog and the visualizer ControlPanel look. | user | User chose landing plus visualizer panels for one consistent settings look. |
| D2 | Audience priority | Casual first: essential settings visible, advanced tuning behind an Advanced disclosure. | user | User choice. |
| D3 | May wording change | Yes, labels and help text may be reworded and shortened; tests and e2e selectors are updated to match. | user | User choice. |
| D4 | Where values live | Unchanged: localStorage under the existing audioVisualizer.* keys through storage.ts and enhancedGraphicsStore. | repo-fact | storage.ts and enhancedGraphicsStore.ts own the keys; visualizers read them. |
| D5 | Which UX guidance to follow | Group related settings under a heading in a contained surface, most-used first; 1-3 word labels with the control on the same row; short helper text below; progressive disclosure for advanced items (only when it hides 3 or more items). | planner assumption (confirm) | Android settings guidelines, Carbon forms pattern, NN/g on grouping with white space, WooCommerce settings guidelines. |
| D6 | Is Advanced in the dialog justified under the 3+ items rule | Yes: NormalizeSettings holds several controls plus sync offset, so Advanced hides 3 or more controls. The Advanced summary shows a short hint naming timing so the sync setting stays findable. | planner assumption (confirm) | Critic F4; keeps D5 consistent. |
| D7 | Rollout shape | One PR per release: PR 1 = S1+S2+S3 (landing and dialog), PR 2 = S4 (ControlPanel). Each PR runs the Update visual snapshots workflow once on its branch and its own full check suite; S4 is separable and can ship later. | planner assumption (confirm) | Critic F2 and F9: baselines can only be regenerated on a PR branch, and landing value should not wait on the L-sized panel work. |

## Options considered

Weights: fit 30%, risk 25%, effort 20%, ux 15%, reversibility 10%. Scores 1-5, higher is better.

| ID | Lens | Summary | fit | risk | effort | ux | reversibility | Covers all ACs | Total |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| O1 | minimal | Add two small presentational components (SettingsGroup, SettingRow) in app/components/ui and wrap the existing landing, dialog and ControlPanel content in them, moving advanced items into one native details. | 5 | 4 | 3 | 3 | 4 | yes | 3.95 |
| O2 | robust | Add a shared SettingsGroup/SettingsRow/SettingsDisclosure primitive set in app/components/ui, then rebuild the landing settings panel, Audio source dialog and ControlPanel on it so one tested pattern owns layout, a11y wiring and hint style. | 4 | 3 | 2 | 4 | 4 | yes | 3.35 |
| O3 | experience | One shared SettingsGroup/SettingRow kit renders a headed 'Settings' card on the landing page (status row, then Enhanced graphics), with advanced tuning behind a native Advanced disclosure, and the same kit restyles the Audio source dialog and ControlPanel. | 4 | 3 | 2 | 5 | 4 | yes | 3.5 |
| **O4** (chosen) | hybrid | Hybrid of O2 and O3: O2's tested primitive set (SettingsGroup, SettingRow, SettingsDisclosure) and LandingSettings extraction, with O3's landing UX (one headed Settings card, status row first, mobile stacking, 44px targets, info disclosures for long copy), applied to the landing, the Audio source dialog and ControlPanel in separate slices. | 5 | 4 | 2 | 5 | 4 | yes | 4.05 |

## Decision

**O4**: Hybrid of O2 and O3: O2's tested primitive set (SettingsGroup, SettingRow, SettingsDisclosure) and LandingSettings extraction, with O3's landing UX (one headed Settings card, status row first, mobile stacking, 44px targets, info disclosures for long copy), applied to the landing, the Audio source dialog and ControlPanel in separate slices.

All three ideator options converge on the same shared settings kit, so the choice is about structure and UX detail. O4 takes O2's three tested primitives and the LandingSettings extraction (a11y wiring tested once, AC6 enforced by structure) and O3's landing experience (status-first card, mobile stacking, info disclosures), and slices the ControlPanel work last so the landing improvement can be verified first. O1 is cheaper but leaves the landing UX underspecified and has no separate disclosure primitive.

**Approach:**
- Add SettingsGroup (surfaced bg-surface-1 rounded-ui card, heading via useId, role=group aria-labelledby, optional footer), SettingRow (1-3 word label left, control right, one muted hint wired with aria-describedby, optional info disclosure for long text, stacks below sm) and SettingsDisclosure (native details/summary, closed by default, chevron rotation off under motion-reduce) in ~/components/ui with unit tests.
- Extract LandingSettings: one 'Settings' card between TitleBanner and the grid, max width aligned with the grid padding. Row 1 audio status: muted dot plus 'No audio' and a primary 'Connect audio', or a success dot plus 'Audio on' and an 'Audio settings' button that opens the dialog. Row 2 'Enhanced graphics' switch with the Recommended badge and a one-line hint; the long explanation moves to an info disclosure.
- EnhancedGraphicsToggle renders through SettingRow; keeps its description prop, aria-live status and the accessible name matching /Enhanced graphics/, so the dancer panel and its e2e specs keep working.
- ActiveSourcePanel: source and meter on top, 'Normalize volume' as a row, then one collapsed SettingsDisclosure 'Advanced' holding NormalizeSettings and SyncOffsetSetting in that order, reset actions unchanged, ahead/behind guidance kept in the sync info text.
- ControlPanel: render each section as a SettingsDisclosure-styled group and each control as a SettingRow (range value and per-row reset kept in the control slot); footer buttons and stats checkboxes become a footer row; controls config files untouched.
- No change to AudioEngine, storage.ts or enhancedGraphicsStore; add a persistence regression test per affected key.
- Each slice updates its own unit and e2e tests; the last slice regenerates visual baselines and runs size and lighthouse.

## Design

Introduce three presentational settings primitives in app/components/ui and use them everywhere settings appear. The landing page gets one headed Settings card between the banner and the cards (audio status row first, Enhanced graphics second, long help behind info disclosures). The Audio source dialog shows normalize as a row and puts normalize tuning and sync offset in a collapsed Advanced disclosure. ControlPanel renders its existing sections and controls through the same rows. No setting behavior, default or storage changes.

### Components
| Name | Responsibility | Location |
| --- | --- | --- |
| SettingsGroup | Surfaced card with heading and role=group labelling, optional footer | app/components/ui/SettingsGroup.tsx |
| SettingRow | Label, control, one hint (aria-describedby), optional info disclosure; stacks below sm | app/components/ui/SettingRow.tsx |
| SettingsDisclosure | Native details/summary disclosure for Advanced and panel sections | app/components/ui/SettingsDisclosure.tsx |
| LandingSettings | Landing settings card composition | app/features/landing/LandingSettings.tsx |

### Contracts (freeze before dependent work)

- **C1 Settings primitives API** (component props): Frozen before S1. SettingsGroup {title: ReactNode, children, footer?, variant?: 'card' | 'flush'} where 'flush' drops the surface and padding for use inside the already-surfaced ControlPanel. SettingRow {label: ReactNode, controlId?: string, hint?: ReactNode, info?: ReactNode, value?: ReactNode, action?: ReactNode, stacked?: boolean, children: ReactNode}; the row renders the hint with id `${controlId}-hint` and controls set aria-describedby to that id; value and action slots hold the range value and the reset IconButton (visibility toggled, not removed); stacking is the explicit stacked prop or a container query, never the viewport sm breakpoint. SettingsDisclosure {summary: ReactNode, summaryExtra?: ReactNode, open?: boolean, onToggle?: (open: boolean) => void, defaultOpen?: boolean, kind: 'section' | 'advanced' | 'info'}; it renders data-settings-disclosure={kind} so e2e helpers can open only sections and Advanced. Info disclosures inside rows use SettingsDisclosure kind 'info'. Control definitions get no hint field; ControlPanel rows render without hints.
- **C2 EnhancedGraphicsToggle compatibility** (component props): Props unchanged (status?, className?, description?). description replaces the one-line hint; when description is passed the info disclosure is omitted. The toggle renders a SettingRow; callers outside a SettingsGroup (dancer panel header) get a flush SettingsGroup wrapper inside the toggle. Switch accessible name still matches /Enhanced graphics/ and the aria-live status strings are unchanged.

### Data

No data change. Values stay in localStorage under audioVisualizer.source, .normalize, .normalizeSettings, .syncOffsetMs (storage.ts, AudioEngine) and audioVisualizer.enhancedGraphics (enhancedGraphicsStore).

### UX

Settings card left-aligned, same horizontal padding as the grid. Labels 1-3 words, one muted hint line, longer text behind an info toggle closed by default. Status row uses a coloured dot plus text (never colour alone) and keeps a fixed height so it does not shift when capture resumes. Primary action Connect audio when idle. Advanced collapsed by default with a hint naming normalize tuning and timing. Landing rows stack label over control below sm; ControlPanel uses the flush group and stacks rows via the stacked prop where a control needs full width; the tallest panel must fit at a 1280x720 viewport. Touch targets at least 44px on the landing card.

### Accessibility

role=group with aria-labelledby on groups; every control labelled and described; native details give expanded state; focus order follows visual order; motion-reduce disables chevron and transitions; axe checks on /, the dialog and an open ControlPanel.

### Security and privacy

None: no new data, network or storage.

### Observability

None needed; console stays clean in e2e fixtures.

### Rollout and rollback

Two PRs, both titled as feat (minor bump). PR 1 = S1, S2, S3 and S5 for landing and dialog; PR 2 = S4 and S5 for ControlPanel. On each PR branch run the Update visual snapshots workflow once after the code is final, review the images, push an empty commit to rerun checks. Never push to main directly. Revert with git revert of the merge commit; no data to migrate.

## Test strategy

- **Unit:** Specs for SettingsGroup (card and flush), SettingRow (labelling, hint id, value and action slots, stacked), SettingsDisclosure (controlled and uncontrolled, summaryExtra, data attribute); LandingSettings in both audio states, in-place update when capture starts, word-count metric; EnhancedGraphicsToggle with and without description and in a dancer-style header; ActiveSourcePanel Advanced closed by default with sync after normalize and SyncOffsetSetting no longer its own details; persistence tests for audioVisualizer.normalize, .normalizeSettings, .syncOffsetMs and .enhancedGraphics through the new UI; ControlPanel rows for range, select, color and checkbox with reset and changed badge.
- **Integration:** renderWithProviders for LandingPage with injected engine: Connect audio opens the dialog; toggling Enhanced graphics updates the store.
- **End-to-end:** Update audio-source, a11y, enhanced-graphics, trio-enhanced-graphics, cubes-enhanced, bass-ink-enhanced, cursor and controls specs and the helpers e2e/visualizers.ts (open only data-settings-disclosure section/advanced) and e2e/cursorSweep.ts; axe on each surface in the slice that changes it; a 375px landing screenshot; regenerate and review landing.png, audio-source-dialog.png and settings-panel baselines.
- **Manual:** npm run dev: landing at desktop and 375px, both audio states and a refresh with a saved device, the dialog Advanced section, the dancer panel's Enhanced graphics row, two visualizer panels including the longest at 1280x720; watch the console.
- **Non-functional:** npm run size and npm run lighthouse pass without raising budgets; coverage >= 95%.

## Risks

| ID | Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- | --- |
| K1 | ControlPanel's control types (range with value, select, checkbox, color, per-row reset) do not fit SettingRow cleanly. | medium | medium | SettingRow takes the control as children so ControlInput, value and reset render inside it unchanged; do ControlPanel last. |
| K2 | Reworded labels break e2e selectors and visual baselines. | high | low | Keep accessible names of Enhanced graphics, Connect audio, Audio settings, Done and Choose a different source where possible; update specs in each slice; regenerate baselines once at the end. |
| K3 | Uncommitted LandingPage.tsx edits conflict with the LandingSettings extraction. | medium | low | Commit or stash the working-tree edits before starting; S2 starts from the working tree. |
| K4 | Hiding sync guidance behind Advanced makes it harder to find for returning users with late audio (two clicks instead of one). | medium | medium | Remove SyncOffsetSetting's own details so it is one click deep; the Advanced summary hint names timing; a unit test asserts the hint text. |
| K5 | ControlPanel gets taller or cramped at 340px once rows gain structure. | medium | medium | Flush group variant, no hints on control definitions, stacked prop only where needed, manual check of the longest panel at 1280x720. |

## Delivery slices

| ID | Slice | Depends on | ACs | Contracts | Risk | Size | Draft paths |
| --- | --- | --- | --- | --- | --- | --- | --- |
| S1 | Settings primitives: Freeze C1 and add SettingsGroup (card and flush), SettingRow and SettingsDisclosure with unit tests, including a prototype ControlPanel-style row (range with value and reset, select, color, checkbox) as a test, and export them from ~/components/ui. |  | AC7 | C1 | R1 | S | app/components/ui/SettingsGroup.tsx, app/components/ui/SettingRow.tsx, app/components/ui/SettingsDisclosure.tsx, app/components/ui/index.ts |
| S2 | Landing settings card: Extract LandingSettings with the status row and Enhanced graphics row; refactor EnhancedGraphicsToggle onto SettingRow per C2; update landing and toggle unit and e2e tests; axe on /. | S1 | AC1, AC2, AC3, AC5, AC7 | C1, C2 | R1 | M | app/features/landing/LandingSettings.tsx, app/features/landing/LandingSettings.test.tsx, app/features/landing/LandingPage.tsx, app/features/landing/LandingPage.test.tsx, app/components/EnhancedGraphicsToggle/EnhancedGraphicsToggle.tsx, app/components/EnhancedGraphicsToggle/EnhancedGraphicsToggle.test.tsx, app/components/EnhancedGraphicsToggle/strings.ts, e2e/enhanced-graphics.spec.ts, e2e/trio-enhanced-graphics.spec.ts, e2e/a11y.spec.ts |
| S3 | Audio source dialog Advanced: Render normalize as a SettingRow; remove SyncOffsetSetting's own details wrapper and place NormalizeSettings and the sync row inside one collapsed Advanced SettingsDisclosure with a timing hint; shorten copy; persistence tests for the normalize and sync keys; axe on the dialog. | S1 | AC4, AC5, AC7 | C1 | R1 | M | app/features/audio/components/ActiveSourcePanel.tsx, app/features/audio/components/ActiveSourcePanel.test.tsx, app/features/audio/components/SyncOffsetSetting.tsx, app/features/audio/components/SyncOffsetSetting.test.tsx, app/features/audio/components/NormalizeSettings.tsx, e2e/audio-source.spec.ts |
| S4 | ControlPanel adoption: Render ControlPanel sections as controlled SettingsDisclosure kind section (changed badge in summaryExtra) inside a flush group and controls as SettingRows (value and reset in their slots); update the e2e helpers to open only section and Advanced disclosures; axe on an open panel; fits at 1280x720. Separable: ships as its own PR. | S1 | AC6, AC7, AC9 | C1 | R1 | L | app/components/ControlPanel/ControlPanel.tsx, app/components/ControlPanel/ControlPanel.module.css, app/components/ControlPanel/ControlPanel.test.tsx, e2e/visualizers.ts, e2e/cursorSweep.ts, e2e/controls.spec.ts, e2e/cursor.spec.ts |
| S5 | Full verification and baselines: Per PR: run the whole check suite, size and lighthouse, then run the Update visual snapshots workflow once on the PR branch and review the landing, dialog and settings-panel images. | S2, S3, S4 | AC7, AC8, AC9 |  | R1 | S | e2e/a11y.spec.ts, e2e/visual.spec.ts |

## Open questions

| ID | Question | Owner | Blocking |
| --- | --- | --- | --- |
| Q1 | Should the uncommitted LandingPage.tsx working-tree edits be committed first or folded into S2? | user | no |

## Critic pre-mortem

Passes: 1. Verdict: sound with fixes

| ID | Severity | Finding | Resolution |
| --- | --- | --- | --- |
| F1 | high | C1 cannot express what ControlPanel needs, so S4 and AC6 will force an API change after S2/S3 already depend on C1. ControlPanel.tsx keeps section open state in the parent (open={openSections.has(name)} plus onToggle) and puts a 'N changed' Badge inside the summary. It also renders a per-row range value and a reset IconButton whose visibility is toggled (not removed) to keep the layout stable, and the label uses htmlFor=definition.key. SettingsDisclosure {summary, children, defaultOpen} has no open/onToggle and no summary-extra slot. SettingRow {label, hint?, info?, controlId?, children} has no slot for value or reset. The contract also disagrees with itself: C1 says plain children, O4 says a render function receiving the hint id. Control definitions have no hint field, so 'hints' in AC6 has nothing to render in ControlPanel. | Fixed: C1 frozen with value, action, stacked, summaryExtra, controlled open/onToggle, kind and one children form; control definitions get no hint field; S1 prototypes a ControlPanel row in tests. |
| F2 | high | Visual baselines are regenerated only by the 'Update visual snapshots' workflow, which runs on the PR branch (AGENTS.md; the git log has 'Update visual snapshots' commits). Pushes to main deploy to production. The plan regenerates baselines only in S5, but rollout offers 'a stack of PRs per slice'. S2 changes landing.png, S3 changes audio-source-dialog.png, and S4 changes the per-visualizer settings-panel baselines. Each of those PRs fails e2e:visual in CI until its baselines are updated. S5 also lists only a11y.spec.ts and visual.spec.ts as paths, while S2/S3/S4 each claim to update their own e2e specs. | Fixed: rollout is two PRs (S1-S3, then S4), each running the snapshot workflow once on its branch (D7, S5). |
| F3 | high | Shared e2e helpers are not in any slice's draft_paths and will break or change meaning. e2e/visualizers.ts openAllSections clicks every 'details:not([open]) > summary' until none remain, and it is used by visual, cursor, controls and trio specs. The plan adds native <details> for info disclosures inside every SettingRow, plus Advanced and section disclosures. The helper will therefore open all info text, so the settings-panel baselines show every long hint (defeating the 'fewer words' goal in the visuals) and the loop never ends if any summary is not toggleable. cursorSweep.ts also lists 'summary' for cursor checks, and the new summaries/chevrons must pass it. S4 draft_paths include only ControlPanel files and the unit test. | Fixed: e2e/visualizers.ts, cursorSweep.ts, controls and cursor specs added to S4; disclosures carry data-settings-disclosure and the helper opens only section/advanced; new AC9. |
| F4 | medium | AC4 and S3 put SyncOffsetSetting inside a collapsed Advanced disclosure, but SyncOffsetSetting.tsx is already a <details> with summary 'Sync'. The plan never says to remove it, so the dialog gets nested disclosures: Advanced, then Sync, then Visual timing. The existing tests (SyncOffsetSetting.test.tsx and ActiveSourcePanel.test.tsx ~L127) click 'Sync' to open it. Separately, D5 says an Advanced disclosure is warranted 'only when it hides 3 or more items', and the plan hides two (normalize tuning, sync). O3 flagged that contradiction and the chosen design leaves it unresolved. For the returning power user, the sync guidance for late audio (docs/agents/capture-delay.md) is now two or three clicks deep. K4 rates this 'low', but it is the main behaviour regression for that user. | Fixed: S3 removes SyncOffsetSetting's own details; D6 justifies Advanced under 3+; K4 raised to medium with a tested timing hint. |
| F5 | medium | C2 says EnhancedGraphicsToggle 'keeps its props', but the `description` prop semantics become ambiguous. Today it replaces the single visible aria-describedby text, and the dancer panel passes it. The new design has a one-line hint plus an info disclosure with long copy. Nothing says which one the override replaces. The toggle also drops its Section (sectionTitle) and becomes a SettingRow, but SettingRow needs a parent SettingsGroup for heading and spacing. Where the dancer panel renders it (ControlPanel `header`, outside the sections) there is no group. The toggle is shared by the landing page and the dancer, so the regression risk sits with the landing change (S2), and the unit and e2e specs for it (EnhancedGraphicsToggle.test.tsx, enhanced-graphics.spec.ts, trio-enhanced-graphics.spec.ts) are not in S2 draft_paths. | Fixed: C2 defines description as replacing the hint and omitting info, adds a flush wrapper for the dancer header; toggle specs added to S2. |
| F6 | medium | The success metric 'visible words ... drop by at least half ... (counted in the landing visual baseline)' cannot be observed. The baseline is a PNG, and no test or script counts words. AC3 ('at most one muted hint line', '1-3 word label') and AC1 ('no settings text sits loose') have no stated assertion either, and AC1 at 375px is not covered by any listed e2e project or viewport. AC7 'axe reports no serious violations' on the dialog and open panel is only listed under S5, so a11y regressions surface at the end rather than in S2 to S4. | Fixed: metric is now a unit word-count test; 375px landing screenshot added; axe runs in each slice. |
| F7 | medium | ControlPanel is a position:fixed, 340px, overflow-y:auto overlay on top of a canvas, styled in ControlPanel.module.css (glassy panel, max-height calc(100vh - 24px)). S4 says to render it with a 'bg-surface-1 rounded-ui card' SettingsGroup, but a card inside an already surfaced panel gives double surfaces and extra padding. Panel height is the stated constraint ('so the panel stays short'), and adding row hints and info toggles adds vertical space for panels with many controls. ControlPanel.module.css is listed in S4, but nothing says how rows with a 340px width interact with the 'stack label over control below sm' rule. That rule is viewport-based, so at 340px on desktop the panel never stacks while controls like selects and ranges squeeze. | Fixed: flush variant, stacked prop instead of the sm breakpoint in the panel, 1280x720 fit check, K5. |
| F8 | low | The constraint, K3 and Q1 treat LandingPage.tsx as having uncommitted local edits ('implementation starts from the user's working tree, not main'), but the context brief admits it could not see a diff (no shell) and the session git status is clean on main. The premise is unverified and probably stale, yet it drives a constraint, a risk and an open question, and tells the implementer to start from a possibly different base. | Accepted with change: the session git status does show LandingPage.tsx modified, so the constraint stays but now says to check git diff at start and base on 5ff8b1b plus that diff. |
| F9 | low | The problem statement is the landing page ('words floating in space', 'not at home'), but D1 widened scope to the dialog and the ControlPanel, and S4 is L-sized with the most test and baseline churn (about 40 settings-panel baselines through VISUALIZERS_UNDER_TEST). No criterion or slice says the landing change can ship without S3/S4. The plan only says 'landing ships value first'. D5 (the UX guidance, a planner-assumption) cites sources, but the brief says the requested UX research was not covered. evidence is []. | Fixed: S4 is separable in its own PR (D7); research sources recorded in problem.evidence. |
| F10 | low | AC2 covers only the connected and not-connected states. It omits the transient or failure state: LandingPage calls engine.resumeSavedSource() on mount and swallows errors, so the status row flips from 'No audio' to 'Audio on' after a refresh with a saved device. AC5 'persists under the same storage key' is asserted only by construction plus 'a persistence test per key', with no named test for the normalize and syncOffset keys through the new Advanced UI. | Fixed: AC2 covers in-place update including silent resume; named persistence tests in S3 and the unit strategy. |

## Hand-off

A wf-build draft DAG with 5 task(s) and 2 contract(s) to freeze first is embedded in plan.json under `handoff.wf_build` (plan hash `675284f0b8508757`).
