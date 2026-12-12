# Adding a dancing-character character

How the curator (the repo owner) finds or makes a new character for the dancing-character visualizer and ships it. All
of this runs offline on the curator's machine; nothing here runs in CI except the checks named at the end. Visitors never
upload models, and there is no in-app editor.

A character is two files, `model.glb` and `dances.glb` (plus its `bone-map.json` and, usually, `tuning.json`), under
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
| AI tool output owned outright under a paid plan | yes | `kind: 'ai-generated'`, `license: 'ai-generated-owned'` and the `ai` block; author may be empty |
| AI tool free-tier export licensed CC BY | yes, with credit | `kind: 'ai-generated'`, `license: 'CC-BY'`, the tool credited, and the `ai` block |
| Non-commercial (NC), no-derivatives (ND), "personal use", "do not redistribute", unknown | **no** | |

The repository is public, so every committed file is redistributed to everyone, permanently. Read the license on the
source page and in the download itself; when the two disagree, record both (see `licenseNote`).

### Vetted free sources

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

## 2. Add it with one command

Download the rigged file (GLB, glTF or FBX) from the source, outside the repository, and run (from the repository
root; Blender 5.3 is found at its default Windows path, or set `BLENDER`):

```
npm run character:add -- --input <file.glb|.gltf|.fbx> --id <kebab-id> --title "<Title>" \
    --sketchfab <model page url>
```

For a source other than Sketchfab, give the license yourself instead of `--sketchfab`:
`--author <name> --license CC0|CC-BY|CC-BY-SA --license-version <v> --source-url <https url>`. Explicit flags override what
Sketchfab's API returns. `npm run character:add -- --help` prints every option; the ones you will use:

- `--kind fan-art --trademark-note <text> --license-note <text>` for someone else's character (see "Fan art").
- `--skin-material <name>` tints that source material (it becomes `Skin`); `--no-tint` never tints.
- `--map <bone-map.json>` when the rig is not Mixamo-style (see below); `--max-mb`, `--modified-note`.
- `--dry-run` does everything but write and prints the registry entry and CREDITS.md section it would add;
  `--keep-work` keeps the temp folder (and skips the revert if the final specs fail).

It then, in order:

1. **Reads the source** from Sketchfab (name, author, license slug, description, publish date). Only `cc0`, `by` and
   `by-sa` pass; any other license exits non-zero naming it. It stops when the title or description reads like a rip
   (ripped, extracted, ported, "from the game", a game or console name) unless you pass `--allow-flagged`. It always
   prints a reminder: **you** must have read the license on the source page; the script cannot verify it.
2. **Lists the rig** with `scripts/blender-characters/list_rig.py` and writes an explicit bone map from the Mixamo
   preset (`maps/mixamo.json`). It matches each preset name against the rig's bone names after removing any prefix up to
   the last `:` and one trailing `_<digits>` (Sketchfab appends those). A hand without pinky bones uses its ring finger
   for the fifth finger. A rig without a `Hips` bone is not Mixamo-style: write a map by hand like
   `assets/characters/wario/bone-map.json` and pass it with `--map`, or re-rig the model in Mixamo.
3. **Chooses the tint.** One material: not tinted (`bodyMaterialNames: []`). Several: the one whose name matches
   `skin` or `body`, if exactly one does; otherwise not tinted, with a note telling you to pass `--skin-material`.
4. **Converts** with `scripts/blender-characters/convert.py` (`--keep-textures`, at most `--max-mb`). The converter
   drops any animation in the file and resets its pose first, so a file saved mid-animation converts from its rest
   pose. When the file is too big it retries at `--decimate` 0.7 and 0.5, then with the textures at 512 px
   (`--texture-px 512`) and `--decimate` 0.5, 0.4 and 0.3. Then it runs `check_glb.py` on the result, with `--no-skin`
   for an untinted character (it then checks only that the material names are unique).
5. **Builds the dances** with the CMU inputs (downloaded once into `node_modules/.cache/cmu-mocap` and checked against the
   pinned hashes), trying these tunings in order and keeping the first that passes the build's hard rules: none, Wario's,
   Mr Incredible's, Mr Incredible's with the twist legs at 0.85, and the same with the arms at 0.5 in every dance. If none
   passes it prints each one's failures. A dance that cannot be made to look right goes into `excludedDances` in the
   registry entry by hand, with a reason.
6. **Writes it** (not with `--dry-run`): `assets/characters/<id>/{model.glb,dances.glb,bone-map.json,tuning.json}`, the
   two `?url` imports and the entry in `characterRegistry.ts`, and a section in `assets/CREDITS.md`. It refuses an id that
   exists. Then it runs Prettier on those files and the two registry specs; if they fail, it reverts what it wrote.

The Blender runs use `--factory-startup --disable-autoexec --background`: a .blend can embed Python, and the converter
refuses to run with auto-run on. Source files, work files and terms copies stay outside the repository (see "What never
goes into git").

**Missing bones.** The fingers (index, middle, pinky or ring) and the toe must be real bones: the dances move them. A rig
without them fails. Tools that can rig fingers should be asked to.

The pieces can still be run on their own: `convert.py` and `check_glb.py` (their headers list the options). On its
own, `convert.py --map-preset mixamo` also reads Sketchfab's numbered bone names and uses the ring finger when there
is no pinky, and `--texture-px N` (64 to 4096, default 1024) caps the kept textures. `python -I
scripts/blender-characters/test_convert.py` tests the converter and needs Blender), and the dance build
(`npx esbuild scripts/dancing-character-dances/build.ts ...` as in AGENTS.md, then `node node_modules/.cache/build-dances.mjs
--model <model.glb>`, with a `tuning.json` beside the model). A `tuning.json` adjusts arm amplitude, ground lock and sole
clearance per dance.

An AI-generated character (`kind: 'ai-generated'` with its `ai` block) is not covered by the command's `--kind`; convert
it with the pieces above and add its registry entry by hand, following the rules in "AI-generated characters".

## 3. Check and ship

`npm run test` runs `characterAssets.test.ts`, which reads every registered `model.glb` from disk (size, all 44 joints,
the tinted materials) and checks its `dances.glb` exists; `validateCharacterEntry` rejects an entry without its license,
license version, https source URL, author (unless CC0 or `ai-generated-owned`), a fan-art entry without `trademarkNote` and `licenseNote`, an AI
entry without every `ai` field, or one that excludes too many dances. `npm run test:e2e` switches through every character
in the Character select and checks for one live WebGL context and no console errors.

Then watch it dance in `npm run dev` on a track, with the character chosen in the Character select (dancing on the beat,
textures, tint, scale, attribution), run the gates in AGENTS.md, and open a `feat` pull request with screenshots of it
dancing. Screenshots can be scripted: `npm run debug:viz -- --dir <folder> --track <file> --viz dancing-character --character <id> --shots t1,t2`.
