# Bass ink set energy: outcome

Shipped in PR #234 (merged 2026-12-12). `bass-ink-set-energy.plan.json` and `.plan.md` are the hashed wf-plan output and
are left unchanged; `contracts.md` holds the contracts as frozen for the build.

## What shipped

- `app/features/rhythm/sectionEnergy.ts`: a pure, reusable section energy tracker (level, trend, and the phase: warm-up,
  build-up, peak, cool-down). Bass ink is its only consumer; the hub and the rhythm tracker are unchanged (D12).
- Bass ink's shell keeps the tuned presence-gated swell, gated by a smoothed bass presence (`presenceShaper.ts`). This
  changed after review at the owner's request: the plan had the beat bounce drive the shell, which made the shape feel
  less sensitive.
- The core (inner sphere) takes the beat-trusted bounce (`beatTrust.ts`, `bassInkBounce.ts`): one expand and fall per
  tracker beat, scaled by the section phase.
- The aurora's intensity and speed follow the phase, and off the peak its drift runs at half speed
  (`AURORA_OFF_PEAK_SPEED`, an owner request after review).
- Dev only: telemetry columns `secLevel`, `secTrend`, `secPhase`, `bounceMode`, `presenceSmooth`; a Section box over the
  rhythm stats; `npm run phase:check` (with `--bounce`). Kill switch: `bassInkConfig.sectionPhase.enabled`.

## Acceptance

Met: AC1 to AC3, AC5 to AC13, and AC14 on fredagain1 and fredagain2 (beats coverage 97.4% and 98.4%, 1.2 to 1.5 mode
changes a minute). AC2 on the real tracks: 77.1% agreement, 92.9% build-up recall, worst drop-to-peak 0.6 s.

Not met, both limited by the rhythm tracker rather than this feature:

- AC4: core peaks sit about 200 ms from the tapped beats, because the tracker's declared beats are about 157 ms off
  those taps (`trace:beats`).
- AC14's no-beat clause: the tracker locks `beatless.wav` at about 145 BPM with high confidence, so it gets the beat
  bounce.

## Open, for a later plan

- Warm-up recall is 5%: fredagain2's intro reads as build-up because its highs rise while the bass is thin. Retuning
  the shared tracker is R2 work, and the AC2 floors must still pass.
- AC4 and the beatless case need tracker work (beat phase on syncopated tracks; confidence on beatless audio).
- The tapped `.debug-in/fredagain1.beats.json` and `fredagain2.beats.json` are still local and uncommitted.
- Q1 (lift the section energy into the hub so other visualizers share one instance) is still open.
- Total JS was 413.13 kB of the 414 kB budget after this PR, so the next feature will need the budget raised.
