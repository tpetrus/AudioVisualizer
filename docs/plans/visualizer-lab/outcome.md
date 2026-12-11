# Visualizer lab: outcome

Answers to the plan's open question Q1 (which prototypes to promote). `new-visualizer.plan.json` and `.plan.md` are
the hashed wf-plan output and are left unchanged.

## Q1: promotion order (decided by the app owner, 2026-12-11)

- **Subterranean Cathedral is promoted first** to a full visualizer: its own route and landing card, settings panel,
  enhanced look, card image and visual baselines, planned as a new wf-plan run.
- **Tidepool Loom, Pin Wall and Mercury Foundry are kept** in the lab, to be explored and promoted later. None is
  deleted.

## Carry into the Cathedral promotion plan

- Two review follow-ups on the Cathedral prototype: reversed `smoothstep` edges in `cathedralShaders.ts`, and float
  precision of `travel` and the beam phase over long sessions (wrap them).
- The kick glow is capped at `KICK_GLOW_MAX` so it stays a local lift; any brighter kick reaction must go through
  `signals.flash` (AC9).
- The prototype was checked only on software WebGL with the e2e click track. Tuning (wall heave, rib spacing, palette,
  section transitions) needs the owner's EDM tracks on a real GPU.
- Total JS had 567 B of headroom under `.size-limit.json` after the lab merged, so a new visualizer will need that
  budget raised in its PR, with the reason given.
