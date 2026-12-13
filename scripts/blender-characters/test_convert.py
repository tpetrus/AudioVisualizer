# Runs convert.py on synthetic Mixamo-style rigs and checks the outcomes. Plain Python that starts Blender itself:
#   python -I scripts/blender-characters/test_convert.py
# Blender comes from the BLENDER environment variable, else Blender 5.3 in its default Windows folder. Everything is written
# to a temp folder outside the repository and removed at the end.

import json
import os
import shutil
import struct
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
BLENDER = os.environ.get("BLENDER", "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe")
FLAGS = ["--factory-startup", "--disable-autoexec", "--background"]

results = []


def check(ok, message):
    print(("ok    " if ok else "FAIL  ") + message)
    results.append(ok)


def blender(script, *args, blend=None, env=None):
    command = [BLENDER, *FLAGS, *([str(blend)] if blend else []), "--python", str(HERE / script), "--", *args]
    run = subprocess.run(command, capture_output=True, text=True, timeout=600, env=env)
    return run.returncode, run.stdout + run.stderr


def convert(source, out, *extra, preset=True):
    arguments = ["--input", str(source), "--out", str(out)]
    if preset:
        arguments += ["--map-preset", "mixamo"]
    return blender("convert.py", *arguments, *extra)


def check_glb(path, max_mb="3", *extra):
    run = subprocess.run([sys.executable, "-I", str(HERE / "check_glb.py"), str(path), "--max-mb", max_mb, *extra], capture_output=True, text=True)
    return run.returncode, run.stdout


def glb_json(path):
    data = path.read_bytes()
    size, kind = struct.unpack("<I4s", data[12:20])
    assert kind == b"JSON"
    return json.loads(data[20 : 20 + size])


def png_size(data):
    return struct.unpack(">II", data[16:24])


def glb_images(path):
    data = path.read_bytes()
    doc = glb_json(path)
    offset = 12
    binary = b""
    while offset < len(data):
        size, kind = struct.unpack("<I4s", data[offset : offset + 8])
        if kind == b"BIN\x00":
            binary = data[offset + 8 : offset + 8 + size]
        offset += 8 + size
    sizes = []
    for image in doc.get("images", []):
        view = doc["bufferViews"][image["bufferView"]]
        start = view.get("byteOffset", 0)
        sizes.append(png_size(binary[start : start + view["byteLength"]]))
    return sizes


def glb_x_extent(path):
    """The x range of the mesh's POSITION accessor, which is where the arms reach in a T-pose."""
    doc = glb_json(path)
    primitive = doc["meshes"][0]["primitives"][0]
    accessor = doc["accessors"][primitive["attributes"]["POSITION"]]
    return accessor["min"][0], accessor["max"][0]


def main():
    work = Path(tempfile.mkdtemp(prefix="convert-test-"))
    try:
        if not Path(BLENDER).is_file():
            sys.exit(f"Blender not found at {BLENDER}; set the BLENDER environment variable")
        code, log = blender("make_test_rig.py", str(work / "rigs"))
        check(code == 0 and (work / "rigs" / "i_numbered.glb").is_file(), "make_test_rig.py builds the inputs")
        rigs = work / "rigs"

        # Inputs that must convert and pass check_glb.
        for name in ("a_tpose.fbx", "b_apose.glb", "c_facing_y.glb", "e_texture.glb", "f_unprefixed.glb"):
            out = work / f"{name}.out.glb"
            code, log = convert(rigs / name, out)
            ok = code == 0 and out.is_file()
            check(ok, f"{name} converts (exit {code})")
            if not ok:
                print(log[-1500:])
                continue
            code, report = check_glb(out)
            check(code == 0, f"{name} output passes check_glb.py")
            if code != 0:
                print(report)

        # The A-pose was leveled and the mirrored (+Y facing) rig turned.
        code, log = convert(rigs / "b_apose.glb", work / "b2.glb")
        check('"arms_leveled": true' in log, "b_apose.glb: the report says the arms were leveled")
        check('"has_skin_material": true' in log and '"optional_missing": []' in log, "report lists has_skin_material and optional_missing")

        # Textures: one image, at most 1024 px, only with --keep-textures.
        plain = work / "e_plain.glb"
        convert(rigs / "e_texture.glb", plain)
        check(not glb_json(plain).get("images"), "e_texture.glb without --keep-textures has no image")
        kept = work / "e_kept.glb"
        code, log = convert(rigs / "e_texture.glb", kept, "--keep-textures")
        sizes = glb_images(kept) if code == 0 else []
        check(code == 0 and len(sizes) == 1 and max(sizes[0]) <= 1024, f"e_texture.glb with --keep-textures has one image of {sizes} (<= 1024)")
        code, report = check_glb(kept)
        check(code == 0, "e_texture.glb with --keep-textures passes check_glb.py")

        # No finger bones: fails and names every finger target (and the source bones).
        code, log = convert(rigs / "d_nofingers.glb", work / "d.glb")
        check(code != 0 and "ERROR:" in log and all(t in log for t in ("finger2-1L", "finger3-1R", "finger5-1L", "LeftHandIndex1")), "d_nofingers.glb fails naming the finger bones")

        # A map that names a bone the rig does not have, together with the preset: the per-bone override fails naming it.
        bad_map = work / "bad.json"
        bad_map.write_text(json.dumps({"id": "bad", "source": "test", "map": {"head": ["NoSuchBone"]}}))
        code, log = blender("convert.py", "--input", str(rigs / "a_tpose.fbx"), "--out", str(work / "bad.glb"), "--map-preset", "mixamo", "--map", str(bad_map))
        check(code != 0 and "ERROR:" in log and "NoSuchBone" in log and "head" in log, "a map naming a missing bone fails naming it")

        # --map alone still works: a full copy of the preset's map.
        preset = json.loads((HERE / "maps" / "mixamo.json").read_text())
        alone = work / "alone.json"
        alone.write_text(json.dumps(preset))
        code, log = blender("convert.py", "--input", str(rigs / "f_unprefixed.glb"), "--out", str(work / "alone.glb"), "--map", str(alone))
        check(code == 0, "--map alone (no preset) converts")

        # Neither map option, and an optional first name, both fail.
        code, log = blender("convert.py", "--input", str(rigs / "f_unprefixed.glb"), "--out", str(work / "none.glb"))
        check(code != 0 and "ERROR:" in log, "no --map and no --map-preset fails")
        first = work / "first.json"
        preset["map"]["head"] = ["?Head"]
        first.write_text(json.dumps(preset))
        code, log = blender("convert.py", "--input", str(rigs / "f_unprefixed.glb"), "--out", str(work / "first.glb"), "--map", str(first))
        check(code != 0 and "cannot be optional" in log, "an optional first name fails")

        # Size limit.
        code, log = convert(rigs / "c_facing_y.glb", work / "tiny.glb", "--max-mb", "0.01")
        check(code != 0 and "ERROR:" in log and "0.01" in log and "MB" in log, "--max-mb 0.01 fails naming the size")

        # Decimate.
        full = work / "full.glb"
        half = work / "half.glb"
        convert(rigs / "c_facing_y.glb", full)
        code, log = convert(rigs / "c_facing_y.glb", half, "--decimate", "0.5")
        check(code == 0 and half.is_file() and full.is_file() and half.stat().st_size < full.stat().st_size, f"--decimate 0.5 gives a smaller GLB ({half.stat().st_size if half.is_file() else None} < {full.stat().st_size if full.is_file() else None})")
        code, report = check_glb(half)
        check(code == 0, "the decimated GLB passes check_glb.py")
        code, log = convert(rigs / "c_facing_y.glb", work / "bad_ratio.glb", "--decimate", "1.5")
        check(code != 0 and "ERROR:" in log, "--decimate 1.5 fails")

        # --texture-px caps the kept texture.
        small = work / "e_small.glb"
        code, log = convert(rigs / "e_texture.glb", small, "--keep-textures", "--texture-px", "512")
        sizes = glb_images(small) if code == 0 else []
        check(code == 0 and len(sizes) == 1 and max(sizes[0]) <= 512, f"--texture-px 512 gives an image of {sizes} (<= 512)")
        code, log = convert(rigs / "e_texture.glb", work / "bad_px.glb", "--keep-textures", "--texture-px", "8")
        check(code != 0 and "ERROR:" in log, "--texture-px 8 fails")

        # --no-skin: an atlas without a Skin material fails the plain check and passes with the flag; duplicates would not.
        code, report = check_glb(small)
        check(code == 0, "a Skin material passes check_glb.py with and without --no-skin")
        code, report = check_glb(small, "3", "--no-skin")
        check(code == 0 and "material names are unique" in report, "check_glb.py --no-skin passes")

        # The legacy path: Blender opens a .blend, the map names its armature, there is no --input.
        legacy_map = json.loads((HERE / "maps" / "mixamo.json").read_text())
        legacy_map["armature"] = "Armature"
        legacy_json = work / "legacy.json"
        legacy_json.write_text(json.dumps(legacy_map))
        legacy = work / "legacy.glb"
        code, log = blender("convert.py", "--map", str(legacy_json), "--out", str(legacy), blend=rigs / "g_legacy.blend")
        check(code == 0 and legacy.is_file(), f"a .blend converts the legacy way (exit {code})")
        if code != 0:
            print(log[-1500:])
        else:
            code, report = check_glb(legacy)
            check(code == 0, "the .blend output passes check_glb.py")

        # A missing input and an unsupported extension both fail with a clear message.
        code, log = convert(work / "nothing.glb", work / "missing.glb")
        check(code != 0 and "ERROR:" in log and "not found" in log, "a missing --input file fails with ERROR")
        odd = work / "odd.obj"
        odd.write_text("o nothing\n")
        code, log = convert(odd, work / "odd.glb")
        check(code != 0 and "ERROR:" in log and "expected .fbx, .glb or .gltf" in log, "an unsupported extension fails with ERROR")

        # An imported file is converted from its rest pose, not from the pose its action holds.
        keyed = work / "keyed.glb"
        plain_arms = work / "plain_arms.glb"
        code, log = convert(rigs / "h_keyed.glb", keyed)
        check(code == 0, f"h_keyed.glb (a keyed action) converts (exit {code})")
        code, log_plain = convert(rigs / "b_apose.glb", plain_arms)
        if code == 0 and keyed.is_file():
            code, report = check_glb(keyed)
            check(code == 0, "the keyed rig's output passes check_glb.py")
            a, b = glb_x_extent(keyed), glb_x_extent(plain_arms)
            check(max(abs(a[0] - b[0]), abs(a[1] - b[1])) < 0.01, f"keyed arm extents {a} match the plain rig's {b} within 1 cm")

        # Numbered bone names and no pinky: the mixamo preset alone is enough.
        numbered = work / "numbered.glb"
        code, log = convert(rigs / "i_numbered.glb", numbered)
        check(code == 0 and numbered.is_file(), f"i_numbered.glb converts with --map-preset mixamo alone (exit {code})")
        if code != 0:
            print(log[-1500:])
        else:
            code, report = check_glb(numbered)
            check(code == 0, "the numbered, pinky-less output passes check_glb.py")

        # The temp folder of the import is gone: the child gets a private temp folder, which must be empty afterwards.
        private = work / "tmp"
        private.mkdir()
        env = {**os.environ, "TMP": str(private), "TEMP": str(private), "TMPDIR": str(private)}
        code, log = blender("convert.py", "--input", str(rigs / "f_unprefixed.glb"), "--out", str(work / "leak.glb"), "--map-preset", "mixamo", env=env)
        left = [p.name for p in private.iterdir()]
        check(code == 0 and not left, f"no convert-input-* temp folder left behind (exit {code}, {left})")
    finally:
        shutil.rmtree(work, ignore_errors=True)
    failed = results.count(False)
    print(f"\n{len(results) - failed}/{len(results)} checks passed")
    sys.exit(1 if failed else 0)


main()
