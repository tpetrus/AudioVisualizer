# Dancing character assets

Every character is a `model.glb` and a `dances.glb` under `characters/<id>/`, imported with `?url`, so the build emits
them hashed under `/assets/` with immutable caching. Each model's source and license are recorded in its section below;
every character's dances are built from the CMU motion capture described next, which is under the CMU terms, not a
Creative Commons license. The dancing character once shipped a MakeHuman (CC0) model as its default; it was removed
on 2026-12-11 and its sources are in the git history.

## Dances (CMU motion capture)

- Source: the CMU Graphics Lab Motion Capture Database, http://mocap.cs.cmu.edu. The files used (each is verified
  against its sha256 before every build):
  - `55.asf` (subject 55 skeleton), http://mocap.cs.cmu.edu/subjects/55/55.asf, sha256
    `fd9bc721979964c2ab0723437bc881e5cabf4b0a1f1eef001f91a21c11600a32`
  - `55_02.amc`, http://mocap.cs.cmu.edu/subjects/55/55_02.amc, sha256
    `8c5267b81b22ea3511eafdcfe2e277f3b754a97038ec0e86ff70c3a905ff2f4c`
  - `60.asf` (subject 60 skeleton), http://mocap.cs.cmu.edu/subjects/60/60.asf, sha256
    `bf20990ec1b9ed0adcb8227f3ebc2f502d0955cbf7499623a07d099d7b104c6c`
  - `60_01.amc`, http://mocap.cs.cmu.edu/subjects/60/60_01.amc, sha256
    `d06e823aeb985cfa9382ac54c09a0ed4cd716e34e68a90f535065974dfc7201f`
  - `60_02.amc`, http://mocap.cs.cmu.edu/subjects/60/60_02.amc, sha256
    `6a7b6b0d0a420cce041bda648255082370aad72185917a678af9c1bcc0929199`
  - `15.asf` (subject 15 skeleton), http://mocap.cs.cmu.edu/subjects/15/15.asf, sha256
    `70693bac5f31e3b0892c398fb08b52da7b4c00003f55ce57e36ab58e63d93960`
  - `15_04.amc`, http://mocap.cs.cmu.edu/subjects/15/15_04.amc, sha256
    `b32fa0654dce9db467aecfdd3bb730f33e6cc0c60b3ac5aa14da90ed576ca05e`
- Trials (CMU descriptions): 55_02 "lambada dance"; 60_01 and 60_02 "salsa dance"; 15_04 "wash windows, paint; hand
  signals; dance - Egyptian walk, the Dive, the Twist, the Cabbage Patch; boxing".
- Source frames per dance (frames of the AMC file, 120 per second for subjects 55 and 15, 60 per second for subject 60):
  - lambada: 55_02 frames 1680-2116
  - twist: 15_04 frames 16204-16580
  - cabbage-patch: 15_04 frames 14160-14460
  - salsa: legs and hips from 60_02 frames 254-366, upper body from 60_01 frames 1976-2098
- License: "The motion capture data may be copied, modified, or redistributed without permission."
  (http://mocap.cs.cmu.edu/faqs.php, read 2026-11-11)
- Acknowledgment: "The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with
  funding from NSF EIA-0196217."
- Changes: each stretch is retargeted to the character's rig (the MakeHuman-named C-BONES skeleton), its root travel is removed, its
  loop is warped to half a second per beat and closed, the hips are locked to the lowest foot (twist, cabbage-patch and
  salsa), and the arms are pushed clear of the torso. The twist's arm and spine movement is scaled down and its head
  turned forward. The salsa's upper body comes from 60_01, with the right arm mirrored from the left two beats later.
- Rebuild: `node node_modules/.cache/build-dances.mjs --model characters/<id>/model.glb`, bundled as described in the header comment of
  `scripts/dancing-character-dances/build.ts`. It downloads the inputs above into memory (they are never written to disk)
  or reads them from a local directory given as its argument, and checks each against its sha256 before use. The output
  is deterministic.
- Clips (30 keys per second, closed loops): lambada 8 beats (4 s, 121 keys), twist 8 beats (4 s, 121 keys),
  cabbage-patch 4 beats (2 s, 61 keys), salsa 4 beats (2 s, 61 keys). Each character's own `dances.glb` size and sha256
  are in its section, and its `tuning.json` adjusts the recipes for its proportions.

## Characters/mr-incredible (Mr Incredible)

- Files: `characters/mr-incredible/model.glb`, `dances.glb`, `bone-map.json`, `tuning.json`.
- Source: "Mr Incredible - The Incredibles" by Crias, https://blendswap.com/blend/11590, file
  `Mr Incredible - Rigged.blend` (saved with Blender 2.69), snapshot 2026-11-12, sha256
  `d2e4db89793ed9b73fe61d25af4b503d0e0beae2e63a3352a7e12c904e277db6`.
- License: CC-BY 3.0, as declared by the uploader (BlendSwap does not verify it). The file's license note says it is
  fan art and may not be used commercially.
- Modified: converted to glTF, rig rebuilt on the MakeHuman skeleton (`scripts/blender-characters/convert.py` with
  `bone-map.json`), materials rebuilt as flat Principled colors, scaled to 1.68 m. The dances are the CMU clips above,
  retargeted to this skeleton with `tuning.json` (arm amplitude, ground lock, mirrored elbow cap, sole clearance).
- Trademark: Mr Incredible is a character of Disney/Pixar. This is unofficial fan art; the CC license cannot clear the
  underlying character rights, and the entry is removed on request.
- Results: `model.glb` 2459856 bytes sha256 `d5e0ab5debcb54d70e1b95992b2bedc547aa025320d0dde598c7a82bd0cc86b8`; `dances.glb`
  196968 bytes sha256 `b30fab51c331bab5948ee60953f071abdff646b321ce28fa7d26108743ea30d6`.
- Rebuild: `blender --factory-startup --disable-autoexec --background <file.blend> --python
  scripts/blender-characters/convert.py -- --map <bone-map.json> --out <model.glb> --max-mb 3`, then the dance build with
  `--model <model.glb>` (see its header comment).

## Characters/wario (Wario)

- Files: `characters/wario/model.glb`, `dances.glb`, `bone-map.json`, `tuning.json`.
- Source: "Wario Character" by Bagiryu, https://blendswap.com/blend/10017, file `wario.blend` (saved with Blender
  2.66), snapshot 2026-11-12, sha256 `6e813e8b68eab7b7126ae9d7d3a8e6557f74e09c6438375d23ef29c2989e9da9`.
- License: CC0, as declared by the uploader (BlendSwap does not verify it). The archive's license note says the file is
  fan art and may not be used commercially, which conflicts with the plain CC0 label.
- Modified: converted to glTF, rig rebuilt on the MakeHuman skeleton (`scripts/blender-characters/convert.py` with
  `bone-map.json`), materials rebuilt as flat Principled colors, scaled to 1.68 m. The dances are the CMU clips above,
  retargeted to this skeleton with `tuning.json` (arm amplitude, ground lock, sole clearance).
- Trademark: Wario is a character of Nintendo. This is unofficial fan art; the CC0 label cannot clear the underlying
  character rights, and the entry is removed on request.
- Results: `model.glb` 2077164 bytes sha256 `0abba69c724dcb6dd7d08a769df3c0af966f461d700b0a53684032c8f7247afe`; `dances.glb`
  196968 bytes sha256 `906344d44f8758c4238a526a9cc437c8d301ab61e2fa592196a6eb121df818ca`.
- Rebuild: as for Mr Incredible.

## Characters/cowboy (Cowboy)

- Files: `characters/cowboy/model.glb`, `dances.glb`, `bone-map.json`, `tuning.json`.
- Source: "Western Cowboy (Rigged)" by human being (stevedaman), https://sketchfab.com/3d-models/western-cowboy-rigged-160bf043b71c458984c81c717b7483c9,
  the Sketchfab GLB download `western_cowboy_rigged.glb` (3401512 bytes), snapshot 2026-12-11, sha256
  `3359852842cd2e5ef0fa83127ce0d0c6f0fa1751eacd524bb9e896b4edd0a1d3`. Published 2022-04-24.
- License: CC-BY 4.0, as declared by the uploader (Sketchfab does not verify it). The page names no other source.
- Modified: converted with `scripts/blender-characters/convert.py` (Blender 5.3) and `bone-map.json`, a Mixamo map with
  Sketchfab's numbered bone names; his hands have no pinky bones, so the ring finger stands in for it. Texture kept at
  1024 px (`--keep-textures`), scaled to 1.68 m. The dances are the CMU clips above, retargeted with `tuning.json` (Mr
  Incredible's: arm amplitude, legs in the twist, mirrored elbow cap, sole clearance).
- Results: `model.glb` 3046332 bytes sha256 `2c1c7bbdaf92743938d021ece0ba678db249861c3353971bab212b43bacbfadc`; `dances.glb`
  196968 bytes sha256 `f13c61b217c80256101178e2778b967ab2bd503580c854b420ccb089d9fed4d0`.
- Rebuild: `blender --factory-startup --disable-autoexec --background --python scripts/blender-characters/convert.py --
  --input western_cowboy_rigged.glb --map bone-map.json --out model.glb --keep-textures --max-mb 3`, then the dance build
  with `--model <model.glb>`.

## Characters/detective (Detective)

- Files: `characters/detective/model.glb`, `dances.glb`, `bone-map.json`, `tuning.json`.
- Source (shipped as "Detective"): "Man In Coat - Human Rigged Model" by Saitam (saitam_ha),
  https://sketchfab.com/3d-models/man-in-coat-human-rigged-model-cd71038373d5427099a7970f1a1af2df, the Sketchfab GLB
  download `man_in_coat_-_human_rigged_model.glb` (7217776 bytes), snapshot 2026-12-11, sha256
  `51f7dda3807ba6da8cc3402177ab93c2b20657ac4bbfe908a3f3986ff01976ab`. Published 2022-11-27.
- License: CC-BY 4.0, as declared by the uploader (Sketchfab does not verify it). The page says it was made with the
  Adobe Fuse character creator and carries a Mixamo rig.
- Modified: converted with `scripts/blender-characters/convert.py` (Blender 5.3) and `bone-map.json` (the Mixamo map with
  Sketchfab's numbered bone names; `Bodymat`, his face and hands, becomes the tinted `Skin`). Mesh decimated to 0.4 and
  textures kept at 1024 px to fit 3 MB, scaled to 1.68 m. The dances are the CMU clips above, retargeted with
  `tuning.json` (Mr Incredible's, with the legs in the twist at 0.85 to keep the foot skate under its limit).
- Results: `model.glb` 3052732 bytes sha256 `d2a093c3cce4961c5ee209ab35539fb90dc33912df5d14d746f22289fed8f004`;
  `dances.glb` 196968 bytes sha256 `ed7612aea01cbdfb8e75ba51e22e57333f32ec3e5ac3fc96e9de408d1c0b965b`.
- Rebuild: as for the cowboy, with `--input man_in_coat_-_human_rigged_model.glb --decimate 0.4`.

# Enhanced graphics assets

The files in `enhanced/` are CC0 1.0 (public domain) assets from Poly Haven (https://polyhaven.com); no attribution is
required, and every Poly Haven asset is CC0. They are imported with `?url` (see `../enhanced/enhancedAssetUrls.ts`), so
only the lazily loaded enhanced chunk references them and they are fetched only when enhanced graphics is on. Each
file is under 20 MiB and the folder totals under 30 MB (`../enhanced/enhancedAssets.test.ts` checks both, the image
sizes and the sha256 values below).

## ferndale_studio_02_2k.hdr

- Source: https://polyhaven.com/a/ferndale_studio_02 (original file `ferndale_studio_02_2k.hdr`, the 2K HDR)
- Authors: Dimitrios Savva (photography), Greg Zaal (processing)
- License: CC0 1.0
- Use: lights the scene through PMREM; never shown directly
- Changes: none, committed as downloaded (md5 `64b8b1c5b3a05c37def2893f60627c55` matches Poly Haven's API)
- Resolution: 2048x1024, RGBE (32-bit_rle_rgbe)
- Size: 5206683 bytes
- sha256: `135c58c25481d661a58cb4330da46f4e9d64c3af0249c621571419cafa32164f`

## concrete_floor_worn_001_diff_2k.jpg

- Source: https://polyhaven.com/a/concrete_floor_worn_001 (original file `concrete_floor_worn_001_diff_2k.jpg`, the
  2K JPG diffuse map)
- Authors: Dimitrios Savva (photography), Rico Cilliers (processing)
- License: CC0 1.0
- Use: base color of the club frame (sRGB)
- Changes: none, committed as downloaded (md5 `6a3645f19f2ac4b7f60f43419c5d09ec` matches Poly Haven's API)
- Resolution: 2048x2048
- Size: 482906 bytes
- sha256: `e29b45cdcd6d02fae3c087c456196ffa750779a9b62e7071aa3831dc322a0cc4`

## concrete_floor_worn_001_nor_gl_2k.jpg

- Source: https://polyhaven.com/a/concrete_floor_worn_001 (original file `concrete_floor_worn_001_nor_gl_2k.jpg`, the
  2K JPG OpenGL normal map)
- Authors: Dimitrios Savva (photography), Rico Cilliers (processing)
- License: CC0 1.0
- Use: normal map of the club frame (OpenGL convention, linear)
- Changes: none, committed as downloaded (md5 `210fbc9fe40492177e79fdb4afda268e` matches Poly Haven's API)
- Resolution: 2048x2048
- Size: 870609 bytes
- sha256: `3b782137e34d63fd59b2e92b4e27b2ee4d082caf9dd23f00dc7ab4da5513daef`

## concrete_floor_worn_001_rough_2k.jpg

- Source: https://polyhaven.com/a/concrete_floor_worn_001 (original file `concrete_floor_worn_001_rough_2k.jpg`, the
  2K JPG roughness map)
- Authors: Dimitrios Savva (photography), Rico Cilliers (processing)
- License: CC0 1.0
- Use: roughness map of the club frame (linear)
- Changes: none, committed as downloaded (md5 `169cac76d6499d7d70d1dbb237fcc976` matches Poly Haven's API)
- Resolution: 2048x2048
- Size: 735249 bytes
- sha256: `b904992f0d75da2c41edf832bbb838622cca076f48f7913065a152c3b640690e`
