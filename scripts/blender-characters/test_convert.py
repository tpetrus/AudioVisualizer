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


def blender(script, *args):
    run = subprocess.run([BLENDER, *FLAGS, "--python", str(HERE / script), "--", *args], capture_output=True, text=True, timeout=600)
    return run.returncode, run.stdout + run.stderr


def convert(source, out, *extra, preset=True):
    arguments = ["--input", str(source), "--out", str(out)]
    if preset:
        arguments += ["--map-preset", "mixamo"]
    return blender("convert.py", *arguments, *extra)


def check_glb(path, max_mb="3"):
    run = subprocess.run([sys.executable, "-I", str(HERE / "check_glb.py"), str(path), "--max-mb", max_mb], capture_output=True, text=True)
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


def main():
    work = Path(tempfile.mkdtemp(prefix="convert-test-"))
    try:
        if not Path(BLENDER).is_file():
            sys.exit(f"Blender not found at {BLENDER}; set the BLENDER environment variable")
        code, log = blender("make_test_rig.py", str(work / "rigs"))
        check(code == 0 and (work / "rigs" / "f_unprefixed.glb").is_file(), "make_test_rig.py builds the six inputs")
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

        # The temp folder of the import is gone.
        left = [p for p in Path(tempfile.gettempdir()).glob("convert-input-*")]
        check(not left, f"no convert-input-* temp folder left behind ({[p.name for p in left]})")
    finally:
        shutil.rmtree(work, ignore_errors=True)
    failed = results.count(False)
    print(f"\n{len(results) - failed}/{len(results)} checks passed")
    sys.exit(1 if failed else 0)


main()
