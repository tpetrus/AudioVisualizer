# Lists the bones, materials and images of a rigged FBX/GLB/glTF as JSON, so `npm run character:add` can write a bone map
# without the curator reading the rig by hand. Read only: it changes nothing and exports nothing.
#
#   blender --factory-startup --disable-autoexec --background --python scripts/blender-characters/list_rig.py \
#       -- --input <file.fbx|file.glb|file.gltf> --out <rig.json>
#
# The JSON is {"blender": "5.3.0", "bones": [{"name", "parent"}], "materials": [name], "images": [{"name", "w", "h"}]}.
# It is written to --out, not stdout, because Blender's importers print their own lines there.

import json
import sys
from pathlib import Path

import bpy


def option(flag):
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    return argv[argv.index(flag) + 1] if flag in argv and argv.index(flag) + 1 < len(argv) else None


def fail(message):
    print(f"ERROR: {message}")
    sys.exit(1)


def main():
    source, out = option("--input"), option("--out")
    if not source or not out:
        fail("usage: blender ... --python list_rig.py -- --input <file.fbx|file.glb|file.gltf> --out <rig.json>")
    path = Path(source)
    suffix = path.suffix.lower()
    if suffix in (".glb", ".gltf"):
        bpy.ops.import_scene.gltf(filepath=str(path))
    elif suffix == ".fbx":
        if not hasattr(bpy.ops.import_scene, "fbx"):
            fail("this Blender has no FBX importer (import_scene.fbx)")
        bpy.ops.import_scene.fbx(filepath=str(path))
    else:
        fail(f"{path.name}: expected .glb, .gltf or .fbx")

    bones = []
    for armature in (o for o in bpy.data.objects if o.type == "ARMATURE"):
        for bone in armature.data.bones:
            bones.append({"name": bone.name, "parent": bone.parent.name if bone.parent else None})
    # Only materials a mesh actually uses count: an importer can leave unused ones behind.
    used = []
    for obj in bpy.data.objects:
        if obj.type == "MESH":
            for slot in obj.material_slots:
                if slot.material and slot.material.name not in used:
                    used.append(slot.material.name)
    images = [{"name": i.name, "w": i.size[0], "h": i.size[1]} for i in bpy.data.images if i.name != "Render Result"]
    Path(out).write_text(
        json.dumps({"blender": bpy.app.version_string, "bones": bones, "materials": used, "images": images}),
        encoding="utf-8",
    )
    print(f"listed {len(bones)} bones, {len(used)} materials")


main()
