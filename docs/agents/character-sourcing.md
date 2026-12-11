# Adding a dancing-character character

How the curator (the repo owner) finds or makes a new character for the dancing-character visualizer and ships it. All
of this runs offline on the curator's machine; nothing here runs in CI except the checks named at the end. Visitors never
upload models, and there is no in-app editor.

A character is two files, `model.glb` and `dances.glb`, under
`app/features/visualizers/dancing-character/assets/characters/<id>/`, one entry in `characterRegistry.ts` and one
section in `assets/CREDITS.md`. No other code changes.

## The contract a character must meet

- **Skeleton:** the 44 MakeHuman bone names of C-BONES (`REQUIRED_BONES` in `scripts/dancing-character-dances/build-args.ts`).
  `scripts/blender-characters/convert.py` builds this skeleton from the source rig; you only write or reuse a bone map.
- **Size:** `model.glb` at most 3 MB (`convert.py --max-mb 3`, and `characterAssets.test.ts` fails above it).
- **Height and facing:** 1.68 m from the floor to the top of the head, standing on y = 0 and facing +Z. `convert.py`
  scales and turns it; `check_glb.py` checks it.
- **Body tint:** the Skin control tints the materials listed in the entry's `bodyMaterialNames`, normally `Skin`. A
  character painted with one texture atlas has no separate skin material: give it an empty `bodyMaterialNames`, and it
  is not tinted.
- **Dances:** the dances build keeps every dance in `DANCES` unless the entry lists it in `excludedDances` with a
  reason, and at least three-quarters of them must remain (`validateCharacterEntry` enforces the share).

## 1. Find or make the character

### Licenses we accept

| Source | Allowed | Registry |
|---|---|---|
| CC0 | yes | `license: 'CC0'`, author may be empty |
| CC-BY (any version) | yes, with credit | `license: 'CC-BY'`, author required, credit in the attribution and CREDITS.md |
| CC-BY-SA | yes, with credit; the converted files stay under CC-BY-SA | `license: 'CC-BY-SA'` |
| AI tool output owned outright under a paid plan | yes | `kind: 'ai-generated'`, `license: 'ai-generated-owned'` and the `ai` block |
| AI tool free-tier export licensed CC BY | yes, with credit | `kind: 'ai-generated'`, `license: 'CC-BY'`, the tool credited, and the `ai` block |
| Non-commercial (NC), no-derivatives (ND), "personal use", "do not redistribute", unknown | **no** | |

The repository is public, so every committed file is redistributed to everyone, permanently. Read the license on the
source page and in the download itself; when the two disagree, record both (see `licenseNote`).

### Vetted free sources

- **MakeHuman** (CC0): the default character's source; a new body or outfit goes through
  `scripts/dancing-character-model/` instead of `convert.py` (see `assets/CREDITS.md`).
- **KayKit** character packs: listed as CC0. Their own rigs have no finger bones, so they need a bone map and fail
  `convert.py` until a finger decision is made (see "Missing bones" below).
- **BlendSwap**, filtered to CC0 and CC-BY. BlendSwap does not verify the uploader's license; read the file's own notes.
- **Quaternius**: not yet cleared. Check that its terms allow committing the models to a public repository before using
  one.

### Fan art

A model someone else made of a character they do not own (Wario, Mr Incredible) may ship as `kind: 'fan-art'` with a
`trademarkNote` naming the owner and saying it is unofficial, and a `licenseNote` repeating what the source's own files
say about their terms. It is removed on request.

### AI-generated characters (original designs only)

Text or image to 3D tools with humanoid auto-rigging (Meshy and Tripo were the candidates in the plan) export a
Mixamo-style skeleton that `convert.py --map-preset mixamo` reads. The generator trial of the plan (which tool, which
plan) has not been run yet; until it has, check each tool's current terms yourself.

- **Original designs only.** Never prompt for a franchise, trademarked or real person's likeness, and never use a
  reference image you do not own. Before committing, look at the result next to the prompt: if it resembles a protected
  character, discard it.
- **Terms.** Read the tool's terms on the day you generate. Save a copy of the terms page outside the repo, and record
  its URL, the date (YYYY-MM-DD) and the sha256 of the saved copy in the `ai` block. Only a plan whose terms give you
  ownership of the output qualifies for `ai-generated-owned`; otherwise use the license the terms grant.
- **Record** the generator, the plan, the prompt as typed and where any reference image came from.
- **Paid plans:** at most one month of the cheapest plan that grants ownership, bought after a free-tier trial shows the
  rig converts.

### What never goes into git

Only the converted `model.glb`, `dances.glb`, the bone map and `tuning.json` are committed, and only after the license
check. Trial exports, the downloaded or generated source files (FBX, GLB, .blend), terms copies and spike binaries stay
outside the repository: a public repo's history is permanent, and a revert cannot take a file back.

## 2. Convert it

Blender (any 4.x or 5.x; record the version in CREDITS.md) runs offline only. On Windows it is not on the PATH, so use its
full path, for example `"C:/Program Files/Blender Foundation/Blender 5.3/blender.exe"`. Always pass `--factory-startup
--disable-autoexec`: a .blend can embed Python, and the script refuses to run with auto-run on.

A Mixamo-style FBX or GLB (Mixamo, Meshy, Tripo and many packs, names with or without the `mixamorig:` prefix, T-pose
or A-pose, Y-up or Z-up):

```
blender --factory-startup --disable-autoexec --background --python scripts/blender-characters/convert.py \
    -- --input <file.fbx|file.glb> --map-preset mixamo --out <model.glb> --max-mb 3 --keep-textures
```

A rigged .blend with its own rig (write a bone map like `assets/characters/wario/bone-map.json`):

```
blender --factory-startup --disable-autoexec --background <file.blend> --python scripts/blender-characters/convert.py \
    -- --map <bone-map.json> --out <model.glb> --max-mb 3
```

Useful options (the script's header lists them all):

- `--map <json>` together with `--map-preset mixamo` overrides single bones of the preset, or sets `skin_material`
  (the source material to rename `Skin`) or `arm_scale`. Keep that file as `assets/characters/<id>/bone-map.json`.
- `--keep-textures` keeps each material's base color image at 1024 px at most, instead of a flat color. AI exports are
  one textured atlas, so use it for them.
- `--decimate 0.5` halves the triangles when the GLB is over budget.

It exits non-zero with an `ERROR:` line naming what is wrong: every source bone the map names that the rig lacks, a bone
that must be real but has no source, an orientation or rest pose it cannot fix, or a file over `--max-mb`.

**Missing bones.** The fingers (index, middle, pinky or ring) and the toe must be real bones: the dances move them. A rig
without them fails. Tools that can rig fingers should be asked to.

Then check the file without Blender:

```
python -I scripts/blender-characters/check_glb.py <model.glb> --max-mb 3 --height 1.68
```

`python -I scripts/blender-characters/test_convert.py` runs the converter on synthetic Mixamo-style rigs (Blender
needed; set `BLENDER` when it is not in the default place). Run it after changing `convert.py`.

## 3. Build its dances

```
npx esbuild scripts/dancing-character-dances/build.ts --bundle --platform=node --format=esm --packages=external \
    --log-level=warning --outfile=node_modules/.cache/build-dances.mjs \
  && node node_modules/.cache/build-dances.mjs --model app/features/visualizers/dancing-character/assets/characters/<id>/model.glb
```

It writes `dances.glb` beside the model (it downloads the CMU inputs, about 25 MB, unless you pass a local folder) and
fails on any hard contract break. A `tuning.json` beside the model adjusts arm amplitude, ground lock and sole clearance
(see the Wario and Mr Incredible ones). A dance that cannot be made to look right goes into `excludedDances` with a
reason.

Watch it dance in `npm run dev` on a track, with the character chosen in the Character select, and attach screenshots
of it dancing to the pull request. (`npm run debug:viz` cannot choose a character yet.)

## 4. Register and credit it

Add an entry to `CHARACTER_REGISTRY` in `characterRegistry.ts` (import both files with `?url` like the others):

```ts
{
    id: 'robot',
    title: 'Robot',
    kind: 'ai-generated',
    author: '<your name>',
    license: 'ai-generated-owned',
    licenseVersion: '',
    sourceUrl: 'https://...',
    modifiedNote: 'Converted to glTF, rig rebuilt on the MakeHuman skeleton. Dances retargeted from CMU motion capture.',
    ai: {
        generator: 'Meshy',
        plan: 'Pro (monthly)',
        termsUrl: 'https://...',
        termsDate: '2026-12-11',
        termsSha256: '<sha256 of the saved terms copy>',
        prompt: 'An original ...',
    },
    urls: { model: robotModelUrl, dances: robotDancesUrl },
    bodyMaterialNames: [],
},
```

`validateCharacterEntry` (run over every entry by `characterRegistry.test.ts`) rejects an entry without its license,
license version (except owned AI output), https source URL, author (unless CC0), a fan-art entry without
`trademarkNote` and `licenseNote`, an AI entry without every `ai` field, or one that excludes too many dances.

Add a section to `assets/CREDITS.md` like the existing ones: files, source (URL, file name, Blender version, snapshot
date, sha256 of the source file), license, what was modified, trademark note if any, result sizes and sha256s, and the
rebuild commands.

## 5. Check and ship

`npm run test` runs `characterAssets.test.ts`, which reads every registered `model.glb` from disk (size, all 44 joints,
the tinted materials) and checks its `dances.glb` exists. `npm run test:e2e` switches through every character in the
Character select and checks for one live WebGL context and no console errors. Then the usual gates in AGENTS.md, a look
in `npm run dev` (dancing on the beat, textures, tint, scale, attribution), and a `feat` pull request with the
screenshots.
