# Converts a rigged Blender character into a GLB with a MakeHuman-named skeleton (contracts C-BONES, C-MAP, C-CLI).
#
# Run (from the repository root; Blender is not on the PATH on Windows, use its full path). Two kinds of input:
#
#   A .blend, opened by Blender's own command line, so --disable-autoexec must be there: .blend files can embed Python and
#   this script never runs anything stored in one.
#     blender --factory-startup --disable-autoexec --background <file.blend> --python scripts/blender-characters/convert.py \
#         -- --map <bone-map.json> --out <model.glb> --max-mb 3
#
#   A humanoid auto-rigged to a Mixamo-style skeleton (what Meshy, Tripo and Mixamo export), as FBX, GLB or glTF. Start
#   Blender without a .blend and pass the file with --input; the shared preset maps/mixamo.json then needs no map of its own:
#     blender --factory-startup --disable-autoexec --background --python scripts/blender-characters/convert.py \
#         -- --input <file.fbx|file.glb|file.gltf> --map-preset mixamo --out <model.glb> --keep-textures --decimate 0.5
#
# Options after "--":
#   --map <json>          the character's bone map (shape of wario/bone-map.json). At least one of --map and --map-preset.
#   --map-preset <name>   a shared map from scripts/blender-characters/maps/<name>.json. With both, the --map file wins:
#                         its top-level keys replace the preset's and its "map" entries replace the preset's per target bone.
#                         Without "armature" (or with "auto") the scene's only armature is used.
#   --input <file>        import an FBX/GLB/glTF instead of using the opened .blend (see above)
#   --out <glb>           the output
#   --max-mb 3            size limit; --height 1.68 meters; --subdiv 2,1,0 levels tried (with --input only the first: an
#                         imported mesh has no Subdivision or Multires, so every level would give the same file);
#                         --fallback-bone spine01
#   --keep-textures       keep each material's Base Color image (downscaled to at most --texture-px on its longest side)
#                         instead of a flat color
#   --texture-px N        the longest side kept textures may have, 64 to 4096 (default 1024)
#   --decimate <ratio>    collapse-decimate each mesh to this share of its triangles (0 < ratio <= 1), vertex groups kept
#
# Source bone names in a map: an exact name wins; otherwise the one bone whose name, with any prefix up to the last ":"
# removed (or a "mixamorig" prefix removed, which exporters write with the colon dropped), equals the name. A list value is
# [required first, more...]; a name written with a leading "?" is optional and skipped (listed as "optional_missing" in
# the report) when the rig has no such bone. One trailing "_<digits>" (Sketchfab's "mixamorig:Hips_01") is ignored the same
# way, as long as it leaves a single bone. When the rig has no pinky chain, finger5-1 takes the ring chain (Ring1 required).
#
# What it does:
#   0. Imports the file (--input), clears its animation and resets the pose so it converts from the rest pose, then turns the character to stand +Z up and face -Y with its left at +X (decided from the
#      hips and head, the toes and the legs), and levels an A-pose's arms to horizontal, skinning kept.
#   1. Reads the joint positions of the source bones in the rest pose.
#   2. Builds a new armature with exactly the C-BONES bones (MakeHuman names and hierarchy). A bone whose map value is a
#      source bone (or a list of them) sits at the head of the first listed source bone; a "dummy" bone is placed on
#      the line between its mapped neighbors and carries no weights.
#   3. Applies the Subdivision modifier (the highest level that keeps the GLB under --max-mb), decimates (--decimate), joins
#      the skinned meshes, merges the source vertex groups into the new bones (sum, keep the 4 largest, normalize) and
#      drops all other groups.
#   4. Scales the character to --height meters from the floor to the top of the head, with the feet on y = 0 after the
#      glTF Y-up conversion (Blender +Z up and -Y forward become glTF +Y up and +Z forward).
#   5. Rebuilds every material as a Principled BSDF with a flat base color (the source material's diffuse color), or with
#      the downscaled base color image under --keep-textures. A material named "skin" (or the map's "skin_material") is
#      renamed "Skin"; a character with one atlas material has no "Skin", and the report says so.
#   6. Exports a GLB without animation, cameras or lights.
# It exits non-zero (an "ERROR: ..." line) on missing names (all of them are listed at once), an ambiguous name, a mapping
# that is not distinct, an orientation or rest pose it cannot fix, a bone-name collision, a mesh without the armature, or a
# GLB over --max-mb.

import json
import math
import re
import shutil
import sys
import tempfile
from pathlib import Path

import bpy
from mathutils import Matrix, Vector

# Parent of every C-BONES bone (sides are written out below). The order is parent first.
SPINE = ["spine05", "spine04", "spine03", "spine02", "spine01"]
NECK = ["neck01", "neck02", "neck03", "head"]
SIDES = ["L", "R"]


def hierarchy():
    parents = {"root": None}
    prev = "root"
    for name in SPINE:
        parents[name] = prev
        prev = name
    for name, parent in zip(NECK, ["spine01", "neck01", "neck02", "neck03"]):
        parents[name] = parent
    for s in SIDES:
        chain = [
            ("clavicle", "spine01"),
            ("shoulder01", f"clavicle{s}"),
            ("upperarm01", f"shoulder01{s}"),
            ("upperarm02", f"upperarm01{s}"),
            ("lowerarm01", f"upperarm02{s}"),
            ("lowerarm02", f"lowerarm01{s}"),
            ("wrist", f"lowerarm02{s}"),
            ("finger2-1", f"wrist{s}"),
            ("finger3-1", f"wrist{s}"),
            ("finger5-1", f"wrist{s}"),
            ("pelvis", "root"),
            ("upperleg01", f"pelvis{s}"),
            ("upperleg02", f"upperleg01{s}"),
            ("lowerleg01", f"upperleg02{s}"),
            ("lowerleg02", f"lowerleg01{s}"),
            ("foot", f"lowerleg02{s}"),
            ("toe1-1", f"foot{s}"),
        ]
        for base, parent in chain:
            parents[f"{base}{s}"] = parent
    return parents


PARENTS = hierarchy()
BONE_ORDER = list(PARENTS)
# The child a bone's tail points at (a Blender bone needs a tail; roll does not matter to the retarget).
PRIMARY_CHILD = {"pelvisL": "upperleg01L", "pelvisR": "upperleg01R", "root": "spine05", "spine01": "neck01", "neck01": "neck02", "neck02": "neck03", "neck03": "head"}
for _name in SPINE[:-1]:
    PRIMARY_CHILD[_name] = SPINE[SPINE.index(_name) + 1]
for _s in SIDES:
    PRIMARY_CHILD.update(
        {
            f"clavicle{_s}": f"shoulder01{_s}",
            f"shoulder01{_s}": f"upperarm01{_s}",
            f"upperarm01{_s}": f"upperarm02{_s}",
            f"upperarm02{_s}": f"lowerarm01{_s}",
            f"lowerarm01{_s}": f"lowerarm02{_s}",
            f"lowerarm02{_s}": f"wrist{_s}",
            f"wrist{_s}": f"finger3-1{_s}",
            f"upperleg01{_s}": f"upperleg02{_s}",
            f"upperleg02{_s}": f"lowerleg01{_s}",
            f"lowerleg01{_s}": f"lowerleg02{_s}",
            f"lowerleg02{_s}": f"foot{_s}",
            f"foot{_s}": f"toe1-1{_s}",
        }
    )

# Bones that must stand on a real source bone: a dummy there would leave the pose with nothing to move.
MUST_BE_REAL = {"head"} | {
    f"{base}{s}"
    for s in SIDES
    for base in ("clavicle", "upperarm01", "lowerarm01", "wrist", "finger2-1", "finger3-1", "finger5-1", "upperleg01", "lowerleg01", "foot", "toe1-1")
}


def blender_name(name):
    # The glTF node name carries the dot MakeHuman's own file has ("upperarm01.L"); GLTFLoader drops it on load, so the
    # bone loads as the C-BONES name "upperarm01L".
    return f"{name[:-1]}.{name[-1]}" if name[-1] in SIDES and name not in ("root", "head") else name


def loaded_name(name):
    return re.sub(r"[\[\].:/]", "", re.sub(r"\s", "_", name))


def fail(message):
    print(f"ERROR: {message}")
    sys.exit(1)


def script_dir():
    # Blender runs the script with __file__ set; the --python argument is the fallback.
    if "__file__" in globals():
        return Path(__file__).resolve().parent
    return Path(sys.argv[sys.argv.index("--python") + 1]).resolve().parent


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []

    def option(flag, default=None):
        return argv[argv.index(flag) + 1] if flag in argv and argv.index(flag) + 1 < len(argv) else default

    map_path, preset, out_path, source = option("--map"), option("--map-preset"), option("--out"), option("--input")
    if (not map_path and not preset) or not out_path:
        fail(
            "usage: blender --factory-startup --disable-autoexec --background [<file.blend>] --python convert.py -- "
            "(--map <bone-map.json> | --map-preset <name>) [--map <bone-map.json>] --out <model.glb> [--input <file.fbx|file.glb|file.gltf>] "
            "[--max-mb 3] [--height 1.68] [--subdiv 2,1,0] [--fallback-bone spine01] [--keep-textures] [--texture-px 1024] [--decimate <ratio>]"
        )
    preset_path = None
    if preset:
        if not re.fullmatch(r"[A-Za-z0-9_-]+", preset):
            fail(f"--map-preset {preset!r} is not a preset name")
        preset_path = script_dir() / "maps" / f"{preset}.json"
        if not preset_path.is_file():
            fail(f"bone map preset {preset} not found at {preset_path}")
    decimate = option("--decimate")
    if decimate is not None:
        decimate = float(decimate)
        if not 0 < decimate <= 1:
            fail(f"--decimate {decimate} must be above 0 and at most 1")
    texture_px = int(option("--texture-px", "1024"))
    if not 64 <= texture_px <= 4096:
        fail(f"--texture-px {texture_px} must be between 64 and 4096")
    return {
        "texture_px": texture_px,
        "map": Path(map_path) if map_path else None,
        "preset": preset_path,
        "input": Path(source) if source else None,
        "out": Path(out_path),
        "max_mb": float(option("--max-mb", "3")),
        "height": float(option("--height", "1.68")),
        "subdiv": [int(v) for v in option("--subdiv", "2,1,0").split(",")],
        "fallback": option("--fallback-bone", "spine01"),
        "keep_textures": "--keep-textures" in argv,
        "decimate": decimate,
    }


# The source material the app's body color control should tint, from the bone map's optional "skin_material" (the
# default is a material already named "skin" in any case).
SKIN_MATERIAL = {"name": None}
# Optional "arm_scale" in the bone map: shortens the arms (shoulder to wrist) by this factor, hands kept at full size.
ARM_SCALE = {"value": 1.0}


def read_map_file(path):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as error:
        fail(f"cannot read bone map {path}: {error}")


def load_map(args):
    """Merges the preset and the character's own map (top-level keys replace, "map" entries replace per target bone) and
    returns the merged data and, per target bone, the declared source names as (name, optional) pairs."""
    data = {}
    mapping = {}
    for path in (args["preset"], args["map"]):
        if path is None:
            continue
        part = read_map_file(path)
        data.update({k: v for k, v in part.items() if k != "map"})
        mapping.update(part.get("map", {}))
    data["map"] = mapping
    SKIN_MATERIAL["name"] = data.get("skin_material")
    ARM_SCALE["value"] = float(data.get("arm_scale", 1.0))
    for key in ("id", "source", "map"):
        if key not in data:
            fail(f"bone map has no '{key}'")
    missing = [n for n in BONE_ORDER if n not in mapping]
    if missing:
        fail(f"bone map misses C-BONES names: {missing}")
    extra = [n for n in mapping if n not in PARENTS]
    if extra:
        fail(f"bone map has names that are not in C-BONES: {extra}")
    declared = {}
    seen = {}
    dummies = []
    for target in BONE_ORDER:
        value = mapping[target]
        if value == "dummy":
            declared[target] = []
            if target in MUST_BE_REAL:
                dummies.append(target)
            continue
        names = [value] if isinstance(value, str) else list(value)
        if not names or not all(isinstance(n, str) and n.lstrip("?") for n in names):
            fail(f"{target}: expected a source bone name, a list of them, or 'dummy'")
        if names[0].startswith("?"):
            fail(f"{target}: the first source bone ({names[0]}) cannot be optional")
        pairs = [(n[1:], True) if n.startswith("?") else (n, False) for n in names]
        for n, _ in pairs:
            if n in seen:
                fail(f"source bone {n} feeds both {seen[n]} and {target}: the mapping is not distinct")
            seen[n] = target
        declared[target] = pairs
    if dummies:
        fail(f"these bones cannot be a dummy, they need a real source bone: {dummies}")
    return data, declared


def find_armature(info):
    wanted = info.get("armature", "auto")
    if wanted != "auto":
        armature = bpy.data.objects.get(wanted)
        if armature is None or armature.type != "ARMATURE":
            fail(f"armature {wanted} not found")
        return armature
    found = [o for o in bpy.data.objects if o.type == "ARMATURE"]
    if len(found) != 1:
        fail(f"the bone map has no armature name and the scene has {len(found)} armatures ({[o.name for o in found]}); expected exactly one")
    return found[0]


def bone_aliases(name):
    """The names a source bone answers to: itself without any prefix up to its last ':' (Mixamo's 'mixamorig:Hips',
    'mixamorig1:Hips'), and without a 'mixamorig' prefix whose separator an exporter dropped or replaced (three.js and some
    converters write 'mixamorigHips' or 'mixamorig_Hips'). Each of those also answers without one trailing '_<digits>'
    (Sketchfab numbers its bones: 'mixamorig:Hips_01')."""
    base = {name[name.rfind(":") + 1 :], re.sub(r"^mixamorig\d*[:_.]?", "", name)}
    return base | {re.sub(r"_\d+$", "", alias) for alias in base}


def resolve_sources(armature, declared):
    """Replaces the declared names by the armature's own bone names, and lists the optional names it does not have. Every
    problem is collected, so a curator sees all missing bones in one run."""
    names = [b.name for b in armature.data.bones]
    exact = set(names)
    aliases = {}
    for name in names:
        for key in bone_aliases(name):
            aliases.setdefault(key, set()).add(name)
    problems = []
    optional_missing = []
    sources = {}
    for target in BONE_ORDER:
        resolved = []
        pairs = declared[target]
        # A rig without a pinky has its fifth finger on the ring chain: the same names with "Ring" for "Pinky", Ring1 required.
        if target.startswith("finger5-1") and pairs and "Pinky" in pairs[0][0] and pairs[0][0] not in exact and not aliases.get(pairs[0][0]):
            pairs = [(n.replace("Pinky", "Ring"), optional) for n, optional in pairs if "Ring" not in n]
        for name, optional in pairs:
            candidates = sorted(aliases.get(name, ()))
            if name in exact:
                resolved.append(name)
            elif len(candidates) == 1:
                resolved.append(candidates[0])
            elif candidates:
                problems.append(f"{name} (for {target}) is ambiguous, it could be any of {candidates}")
            elif optional:
                optional_missing.append(name)
            else:
                problems.append(f"{name} (for {target}) is not in armature {armature.name}")
        sources[target] = resolved
    if problems:
        fail(f"{len(problems)} source bone(s) cannot be used: " + "; ".join(problems))
    seen = {}
    for target, resolved in sources.items():
        for n in resolved:
            if n in seen:
                fail(f"source bone {n} feeds both {seen[n]} and {target} once the names are resolved: the mapping is not distinct")
            seen[n] = target
    return sources, optional_missing


def source_joints(armature, sources):
    """World head and tail of every mapped source bone in the rest pose."""
    armature.data.pose_position = "REST"
    bpy.context.view_layer.update()
    bones = armature.data.bones
    joints = {}
    for target, names in sources.items():
        for n in names:
            bone = bones.get(n)
            if bone is None:
                fail(f"source bone {n} (for {target}) is not in armature {armature.name}")
            joints[n] = (armature.matrix_world @ bone.head_local, armature.matrix_world @ bone.tail_local)
    return joints


def rest_point(armature, sources, target, tail=False):
    bone = armature.data.bones[sources[target][0]]
    return armature.matrix_world @ (bone.tail_local if tail else bone.head_local)


def snap_axis(vector, flat):
    """The signed axis a vector mostly points along (its x, y and, unless `flat`, z), or None when no axis carries at least
    80 % of its length."""
    axes = (0, 1) if flat else (0, 1, 2)
    index = max(axes, key=lambda i: abs(vector[i]))
    if vector.length < 1e-9 or abs(vector[index]) < 0.8 * vector.length:
        return None
    axis = Vector((0.0, 0.0, 0.0))
    axis[index] = 1.0 if vector[index] > 0 else -1.0
    return axis


def normalize_orientation(armature, sources):
    """Turns the whole scene so the character stands +Z up and faces -Y with its left side at +X, the pipeline's
    assumption. Up is hips to head; the facing comes from the foot-to-toe direction and from the legs' left-right
    axis, which must agree when both are readable."""
    armature.data.pose_position = "REST"
    bpy.context.view_layer.update()
    up = rest_point(armature, sources, "head") - rest_point(armature, sources, "spine05")
    up_axis = snap_axis(up, flat=False)
    if up_axis is None:
        fail(f"orientation: cannot tell which way is up, the hips-to-head direction {tuple(round(c, 3) for c in up)} follows no axis")
    to_up = up_axis.rotation_difference(Vector((0.0, 0.0, 1.0))).to_matrix()

    left = to_up @ (rest_point(armature, sources, "upperleg01L") - rest_point(armature, sources, "upperleg01R"))
    left.z = 0.0
    toes = Vector((0.0, 0.0, 0.0))
    for s in SIDES:
        toes += to_up @ (rest_point(armature, sources, f"toe1-1{s}") - rest_point(armature, sources, f"foot{s}"))
    toes.z = 0.0
    z_axis = Vector((0.0, 0.0, 1.0))
    # Left x up = forward (left at +X, up +Z gives -Y).
    from_legs = snap_axis(left.cross(z_axis), flat=True) if left.length > 0.02 * up.length else None
    from_toes = snap_axis(toes, flat=True) if toes.length > 0.01 * up.length else None
    if from_legs is not None and from_toes is not None and (from_legs - from_toes).length > 1e-6:
        fail("orientation: the toes point one way and the legs' left and right say another (a mirrored rig?), cannot tell which way the character faces")
    forward = from_toes if from_toes is not None else from_legs
    if forward is None:
        fail("orientation: cannot tell which way the character faces, neither the toes nor the legs give a clear direction")
    # A turn about Z by the angle between the two directions; a vector difference would pick any axis for a 180 degree turn.
    to_front = Matrix.Rotation(math.atan2(-1.0, 0.0) - math.atan2(forward.y, forward.x), 3, "Z")
    turn = (to_front @ to_up).to_4x4()
    if turn != Matrix.Identity(4):
        # Only objects without a parent move: the rest follow, and the later bake of every mesh applies the transform.
        for obj in bpy.data.objects:
            if obj.parent is None:
                obj.matrix_world = turn @ obj.matrix_world
        bpy.context.view_layer.update()
    return turn


# An upper arm within this many degrees of horizontal is a T-pose; down to ARM_LIMIT_DEG is an A-pose that is leveled.
ARM_TOLERANCE_DEG = 15.0
ARM_LIMIT_DEG = 60.0


def arm_angles(armature, sources):
    """Degrees each upper arm hangs below horizontal in the front plane (negative: raised), by side."""
    angles = {}
    for s in SIDES:
        d = rest_point(armature, sources, f"lowerarm01{s}") - rest_point(armature, sources, f"upperarm01{s}")
        angles[s] = math.degrees(math.atan2(-d.z, abs(d.x)))
    return angles


def check_rest_pose(armature, sources):
    angles = arm_angles(armature, sources)
    bad = {s: round(a, 1) for s, a in angles.items() if a < -ARM_TOLERANCE_DEG or a > ARM_LIMIT_DEG}
    if bad:
        fail(
            f"rest pose: the arms must be near horizontal (a T-pose) or hang down at most {ARM_LIMIT_DEG:.0f} degrees (an A-pose); "
            f"measured below horizontal: left {angles['L']:.1f}, right {angles['R']:.1f} degrees"
        )
    return angles


def level_arms(armature, sources, meshes, angles):
    """Turns an A-pose into a T-pose: poses each too-low upper arm bone up to horizontal in the front plane, bakes that
    deformation into the meshes and makes the pose the new rest pose, so the skinning stays valid."""
    world = armature.matrix_world.copy()
    inverse = world.inverted()
    bpy.ops.object.mode_set(mode="OBJECT")
    bpy.context.view_layer.objects.active = armature
    armature.select_set(True)
    armature.data.pose_position = "POSE"
    for s, angle in angles.items():
        if abs(angle) <= ARM_TOLERANCE_DEG:
            continue
        name = sources[f"upperarm01{s}"][0]
        pivot = world @ armature.data.bones[name].head_local
        d = rest_point(armature, sources, f"lowerarm01{s}") - pivot
        slanted = Vector((d.x, 0.0, d.z))
        level = Vector((math.copysign(slanted.length, d.x), 0.0, 0.0))
        turn = Matrix.Translation(pivot) @ slanted.rotation_difference(level).to_matrix().to_4x4() @ Matrix.Translation(-pivot)
        pose_bone = armature.pose.bones[name]
        pose_bone.matrix = inverse @ turn @ world @ pose_bone.matrix
    bpy.context.view_layer.update()
    for obj in meshes:
        # Only the armature deformation counts here; any Subdivision modifier is applied later at its own level.
        others = [(m, m.show_viewport) for m in obj.modifiers if m.type != "ARMATURE"]
        for modifier, _ in others:
            modifier.show_viewport = False
        bpy.context.view_layer.update()
        evaluated = obj.evaluated_get(bpy.context.evaluated_depsgraph_get())
        posed = evaluated.to_mesh()
        if len(posed.vertices) != len(obj.data.vertices):
            fail(f"{obj.name}: the posed mesh has a different vertex count, cannot bake the A-pose fix")
        coordinates = [0.0] * (3 * len(posed.vertices))
        posed.vertices.foreach_get("co", coordinates)
        evaluated.to_mesh_clear()
        obj.data.vertices.foreach_set("co", coordinates)
        obj.data.update()
        for modifier, shown in others:
            modifier.show_viewport = shown
    bpy.ops.object.mode_set(mode="POSE")
    bpy.ops.pose.select_all(action="SELECT")
    bpy.ops.pose.armature_apply(selected=False)
    bpy.ops.object.mode_set(mode="OBJECT")
    armature.data.pose_position = "REST"
    bpy.context.view_layer.update()
    after = arm_angles(armature, sources)
    if any(abs(a) > 5.0 for a in after.values()):
        fail(f"rest pose: leveling the arms left them at left {after['L']:.1f}, right {after['R']:.1f} degrees below horizontal")


def place_bones(sources, joints):
    """Head position of every target bone. Real bones take the head of their first source bone; a dummy is
    interpolated: the spine and neck dummies along their chain, the root at the middle of the thighs, shoulder01 near
    the end of the clavicle, and the 02 twist bones halfway between their 01 bone and the next joint."""
    head = {t: joints[names[0]][0].copy() for t, names in sources.items() if names}

    def lerp(a, b, t):
        return head[a].lerp(head[b], t)

    def chain(members):
        real = [i for i, n in enumerate(members) if n in head]
        if not real:
            fail(f"nothing to interpolate {members} from")
        for i, name in enumerate(members):
            if name in head:
                continue
            before = max((j for j in real if j < i), default=None)
            after = min((j for j in real if j > i), default=None)
            if before is None or after is None:
                fail(f"{name} is a dummy at the end of its chain; it needs a real bone on both sides")
            head[name] = lerp(members[before], members[after], (i - before) / (after - before))

    chain(SPINE)
    chain(NECK)
    for s in SIDES:
        # The dance reads the elbow's bend axis from the rest pose, which a perfectly straight arm does not have. Nudge such
        # an elbow back (+Y in Blender, since the sources face -Y) by 3 % of the arm, a bend the forearm then bends forward from.
        shoulder, elbow, wrist = head[f"upperarm01{s}"], head[f"lowerarm01{s}"], head[f"wrist{s}"]
        upper, fore = elbow - shoulder, wrist - elbow
        if upper.cross(fore).length < 0.02 * upper.length * fore.length:
            elbow.y += 0.03 * (wrist - shoulder).length
        if f"shoulder01{s}" not in head:
            head[f"shoulder01{s}"] = lerp(f"clavicle{s}", f"upperarm01{s}", 0.85)
        for twist, a, b in (("upperarm02", "upperarm01", "lowerarm01"), ("lowerarm02", "lowerarm01", "wrist"), ("upperleg02", "upperleg01", "lowerleg01"), ("lowerleg02", "lowerleg01", "foot")):
            if f"{twist}{s}" not in head:
                head[f"{twist}{s}"] = lerp(f"{a}{s}", f"{b}{s}", 0.5)
    if "root" not in head:
        head["root"] = lerp("upperleg01L", "upperleg01R", 0.5)
        # A rig whose lowest spine bone starts at the hips would leave the root bone with no length; drop the root a little.
        if (head["root"] - head["spine05"]).length < 1e-3:
            head["root"].z -= 0.03 * (head["head"].z - head["root"].z)
    # The pipeline reads the pelvis center from pelvisL (MakeHuman's pelvis bones start there and end at the hip joints).
    for s in SIDES:
        if f"pelvis{s}" not in head:
            head[f"pelvis{s}"] = head["root"].copy()
    for name in BONE_ORDER:
        if name not in head:
            fail(f"no position for {name}")
    return head


def tails(head, sources, joints):
    tail = {}
    for name in BONE_ORDER:
        child = PRIMARY_CHILD.get(name)
        if child:
            tail[name] = head[child].copy()
        elif sources[name]:
            # A leaf (fingers, toe, head) ends where its last source bone ends.
            tail[name] = joints[sources[name][-1]][1].copy()
        else:
            fail(f"{name} is a leaf dummy")
    for name in BONE_ORDER:
        if (tail[name] - head[name]).length < 1e-4:
            fail(f"{name} has a zero-length bone")
    return tail


def shorten_arms(points, head, factor):
    """Returns a function that moves a point so each arm, from the shoulder joint to the wrist, is `factor` as long and
    everything beyond the wrist (the hand) slides in with it at full size. The arms of these sources run along X, so
    this works on the distance from the shoulder along X; nothing inside the shoulder joint moves."""
    center = head["root"].x
    sides = []
    for s in SIDES:
        sign = 1.0 if head[f"wrist{s}"].x > center else -1.0
        shoulder = head[f"upperarm01{s}"].x * sign
        wrist = head[f"wrist{s}"].x * sign
        sides.append((sign, shoulder, wrist - shoulder))

    def move(co):
        for sign, shoulder, length in sides:
            u = co.x * sign - shoulder
            if u <= 0 or co.x * sign < 0:
                continue
            co.x = (shoulder + (factor * u if u <= length else factor * length + (u - length))) * sign
            return co
        return co

    return move


def mesh_objects(armature):
    meshes = []
    for obj in bpy.data.objects:
        if obj.type != "MESH" or obj.name.startswith("WGT"):
            continue
        if any(m.type == "ARMATURE" and m.object == armature for m in obj.modifiers):
            meshes.append(obj)
    return meshes


def bake_mesh(obj, levels):
    """Bakes the object's world transform into the mesh, drops the armature modifier and applies the Subdivision
    modifier at `levels` (capped by the modifier's own render level)."""
    world = obj.matrix_world.copy()
    for modifier in list(obj.modifiers):
        if modifier.type == "ARMATURE":
            obj.modifiers.remove(modifier)
    obj.parent = None
    obj.matrix_basis = Matrix.Identity(4)
    obj.data.transform(world)
    for modifier in list(obj.modifiers):
        if modifier.type == "SOLIDIFY":
            with bpy.context.temp_override(object=obj, active_object=obj):
                bpy.ops.object.modifier_apply(modifier=modifier.name)
        elif modifier.type == "SUBSURF":
            modifier.show_viewport = True
            modifier.levels = min(levels, modifier.render_levels)
            if modifier.levels == 0:
                obj.modifiers.remove(modifier)
                continue
            with bpy.context.temp_override(object=obj, active_object=obj):
                bpy.ops.object.modifier_apply(modifier=modifier.name)
        elif modifier.type == "MULTIRES":
            # A Multires modifier stores its own subdivision levels; apply it at the requested level, capped by what exists.
            modifier.show_viewport = True
            modifier.levels = min(levels, modifier.total_levels)
            if modifier.total_levels == 0:
                obj.modifiers.remove(modifier)
                continue
            with bpy.context.temp_override(object=obj, active_object=obj):
                bpy.ops.object.modifier_apply(modifier=modifier.name)
        else:
            fail(f"{obj.name} has an unsupported modifier {modifier.type}")
    for polygon in obj.data.polygons:
        polygon.use_smooth = True


def decimate_mesh(obj, ratio):
    """Collapse-decimates the baked mesh; Blender interpolates the vertex groups across the merged vertices."""
    # Shape keys make modifier_apply fail, and the export drops morphs anyway.
    obj.shape_key_clear()
    modifier = obj.modifiers.new("Decimate", "DECIMATE")
    modifier.decimate_type = "COLLAPSE"
    modifier.ratio = ratio
    with bpy.context.temp_override(object=obj, active_object=obj):
        bpy.ops.object.modifier_apply(modifier=modifier.name)


def join_meshes(meshes):
    if len(meshes) == 1:
        return meshes[0]
    target = meshes[0]
    with bpy.context.temp_override(object=target, active_object=target, selected_editable_objects=meshes, selected_objects=meshes):
        bpy.ops.object.join()
    return target


def reweight(obj, sources, fallback_target):
    """Replaces the source vertex groups by the target bones' groups: sum, keep the 4 largest, normalize."""
    group_to_target = {}
    for target, names in sources.items():
        for n in names:
            group_to_target[n] = target
    index_to_target = {g.index: group_to_target.get(g.name) for g in obj.vertex_groups}
    dropped = sorted(g.name for g in obj.vertex_groups if g.name not in group_to_target)
    mesh = obj.data
    rows = []
    unweighted = 0
    for vertex in mesh.vertices:
        sums = {}
        for entry in vertex.groups:
            target = index_to_target.get(entry.group)
            if target and entry.weight > 0:
                sums[target] = sums.get(target, 0.0) + entry.weight
        if not sums:
            unweighted += 1
            sums = {fallback_target: 1.0}
        top = sorted(sums.items(), key=lambda kv: -kv[1])[:4]
        total = sum(w for _, w in top)
        rows.append([(t, w / total) for t, w in top])
    obj.vertex_groups.clear()
    groups = {}
    for i, row in enumerate(rows):
        for target, weight in row:
            if target not in groups:
                groups[target] = obj.vertex_groups.new(name=blender_name(target))
            groups[target].add([i], weight, "REPLACE")
    return dropped, unweighted, sorted(groups)


TEXTURE_MAX_SIDE = 1024


def base_color_image(material):
    """The image feeding the Principled BSDF's Base Color, directly or through simple nodes (a Mix, a Hue/Saturation, a
    Color Ramp), or None."""
    if not material.use_nodes or material.node_tree is None:
        return None
    shader = next((n for n in material.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if shader is None:
        return None
    pending = [link.from_node for link in shader.inputs["Base Color"].links]
    visited = set()
    while pending:
        node = pending.pop(0)
        if node.name in visited:
            continue
        visited.add(node.name)
        if node.type == "TEX_IMAGE" and node.image is not None and node.image.size[0] > 0 and node.image.size[1] > 0:
            return node.image
        for socket in node.inputs:
            pending.extend(link.from_node for link in socket.links)
    return None


def downscale_image(image, limit=TEXTURE_MAX_SIDE):
    width, height = image.size
    longest = max(width, height)
    if longest > limit:
        factor = limit / longest
        image.scale(max(1, round(width * factor)), max(1, round(height * factor)))
        # Pack the scaled pixels, or the exporter would embed the file as it was loaded.
        image.pack()
    return list(image.size)


def rebuild_materials(obj, keep_textures=False, report=None, texture_px=TEXTURE_MAX_SIDE):
    names = []
    for slot in obj.material_slots:
        material = slot.material
        if material is None:
            fail(f"{obj.name} has an empty material slot")
        color = tuple(material.diffuse_color)
        image = base_color_image(material) if keep_textures else None
        # The app's body color control tints the material named "Skin", so a source's "skin" becomes that name.
        if (material.name.lower() == "skin" or material.name == SKIN_MATERIAL["name"]) and material.name != "Skin" and "Skin" not in bpy.data.materials:
            material.name = "Skin"
        material.use_nodes = True
        tree = material.node_tree
        tree.nodes.clear()
        output = tree.nodes.new("ShaderNodeOutputMaterial")
        shader = tree.nodes.new("ShaderNodeBsdfPrincipled")
        shader.inputs["Base Color"].default_value = (color[0], color[1], color[2], 1.0)
        shader.inputs["Metallic"].default_value = 0.0
        shader.inputs["Roughness"].default_value = 0.7
        tree.links.new(shader.outputs["BSDF"], output.inputs["Surface"])
        if image is not None:
            size = downscale_image(image, texture_px)
            texture = tree.nodes.new("ShaderNodeTexImage")
            texture.image = image
            uv_layers = obj.data.uv_layers
            if len(uv_layers) > 0:
                uv = tree.nodes.new("ShaderNodeUVMap")
                uv.uv_map = uv_layers[0].name
                tree.links.new(uv.outputs["UV"], texture.inputs["Vector"])
            tree.links.new(texture.outputs["Color"], shader.inputs["Base Color"])
            if report is not None:
                report.setdefault("textures", {})[material.name] = {"image": image.name, "size": size}
        # The source materials use hashed blending; the flat colors here are opaque.
        if hasattr(material, "blend_method"):
            material.blend_method = "OPAQUE"
        names.append(material.name)
    return names


def build_armature(head, tail, transform):
    data = bpy.data.armatures.new("Armature")
    armature = bpy.data.objects.new("Armature", data)
    bpy.context.scene.collection.objects.link(armature)
    bpy.context.view_layer.objects.active = armature
    armature.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    edit = data.edit_bones
    # Two passes: create every bone under a temporary name, then rename, so a Blender ".001" suffix can never land on
    # a final name.
    created = {}
    for i, name in enumerate(BONE_ORDER):
        bone = edit.new(f"__tmp{i}")
        bone.head = transform @ head[name]
        bone.tail = transform @ tail[name]
        bone.roll = 0.0
        created[name] = bone
    for name, bone in created.items():
        bone.name = blender_name(name)
        if bone.name != blender_name(name):
            fail(f"bone name collision: wanted {blender_name(name)}, got {bone.name}")
        if PARENTS[name]:
            bone.parent = created[PARENTS[name]]
    bpy.ops.object.mode_set(mode="OBJECT")
    loaded = [loaded_name(b.name) for b in data.bones]
    if sorted(loaded) != sorted(BONE_ORDER) or len(set(loaded)) != len(loaded):
        fail("loaded bone names do not match C-BONES")
    return armature


def run(args, levels, first):
    if not first:
        bpy.ops.wm.open_mainfile(filepath=bpy.data.filepath, load_ui=False)
        if bpy.context.preferences.filepaths.use_scripts_auto_execute:
            fail("auto-run of Python scripts is on after reloading the file")
    info, declared = load_map(args)
    armature = find_armature(info)
    sources, optional_missing = resolve_sources(armature, declared)
    meshes = mesh_objects(armature)
    if not meshes:
        fail("no mesh is skinned to the armature")
    report = {"meshes": [m.name for m in meshes], "subdivision_level": levels, "optional_missing": optional_missing}
    if args["input"] is not None:
        # A converted-from-FBX/GLB rig can lie on its side, face +Y or hang its arms; the .blend path is trusted as it is.
        normalize_orientation(armature, sources)
        angles = check_rest_pose(armature, sources)
        report["arm_angles_below_horizontal"] = {s: round(a, 1) for s, a in angles.items()}
        if any(abs(a) > ARM_TOLERANCE_DEG for a in angles.values()):
            level_arms(armature, sources, meshes, angles)
            report["arms_leveled"] = True
    joints = source_joints(armature, sources)
    head = place_bones(sources, joints)
    tail = tails(head, sources, joints)
    for obj in meshes:
        bake_mesh(obj, levels)
        if args["decimate"] is not None:
            decimate_mesh(obj, args["decimate"])
    obj = join_meshes(meshes)
    obj.name = "Body"
    obj.data.name = "Body"
    if ARM_SCALE["value"] != 1.0:
        move = shorten_arms(None, head, ARM_SCALE["value"])
        for vertex in obj.data.vertices:
            move(vertex.co)
        for points in (head, tail):
            for name in points:
                move(points[name])

    # Scale so the character is --height tall from the floor to the top of the head, feet on z = 0 (y = 0 once exported).
    zs = [v.co.z for v in obj.data.vertices]
    low, high = min(zs), max(zs)
    scale = args["height"] / (high - low)
    transform = Matrix.Diagonal((scale, scale, scale, 1.0)) @ Matrix.Translation((0.0, 0.0, -low))
    obj.data.transform(transform)
    report["source_height"] = high - low
    report["scale"] = scale

    report["dropped_groups"], report["unweighted_vertices"], report["weighted_bones"] = reweight(obj, sources, args["fallback"])
    report["materials"] = rebuild_materials(obj, args["keep_textures"], report, args["texture_px"])
    report["has_skin_material"] = "Skin" in report["materials"]

    new_armature = build_armature(head, tail, transform)
    obj.parent = new_armature
    obj.matrix_parent_inverse = Matrix.Identity(4)
    modifier = obj.modifiers.new("Armature", "ARMATURE")
    modifier.object = new_armature
    for other in list(bpy.data.objects):
        if other not in (obj, new_armature):
            bpy.data.objects.remove(other, do_unlink=True)
    # A skinned mesh must carry the armature, or the viewer cannot pose it.
    for mesh in (o for o in bpy.data.objects if o.type == "MESH"):
        if not any(m.type == "ARMATURE" and m.object == new_armature for m in mesh.modifiers) or mesh.parent != new_armature:
            fail(f"mesh {mesh.name} is not skinned to the new armature")

    for o in bpy.data.objects:
        o.select_set(True)
    out = args["out"]
    out.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=str(out),
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=False,
        export_animations=False,
        export_cameras=False,
        export_lights=False,
        export_skins=True,
        export_def_bones=False,
        export_influence_nb=4,
        export_morph=False,
        export_materials="EXPORT",
        export_extras=False,
    )
    report["bytes"] = out.stat().st_size
    return report


def import_input(path, folder):
    """Clears the factory scene, imports the FBX/GLB/glTF and saves it as a .blend in `folder`, so run() can reopen it for
    each subdivision retry exactly as it reopens an opened .blend."""
    if not path.is_file():
        fail(f"input file {path} not found")
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    bpy.data.orphans_purge(do_recursive=True)
    kind = path.suffix.lower()
    if kind in (".glb", ".gltf"):
        bpy.ops.import_scene.gltf(filepath=str(path))
    elif kind == ".fbx":
        if not hasattr(bpy.ops.import_scene, "fbx"):
            fail("this Blender has no FBX importer (import_scene.fbx)")
        bpy.ops.import_scene.fbx(filepath=str(path))
    else:
        fail(f"--input {path.name}: expected .fbx, .glb or .gltf")
    if not any(o.type == "ARMATURE" for o in bpy.data.objects):
        fail(f"{path.name} has no armature")
    # A file saved with a keyed action would otherwise convert from whatever pose the action holds at the current frame.
    for obj in bpy.data.objects:
        if obj.type != "ARMATURE":
            continue
        obj.animation_data_clear()
        for bone in obj.pose.bones:
            bone.location = (0.0, 0.0, 0.0)
            bone.rotation_quaternion = (1.0, 0.0, 0.0, 0.0)
            bone.rotation_euler = (0.0, 0.0, 0.0)
            bone.rotation_axis_angle = (0.0, 0.0, 1.0, 0.0)
            bone.scale = (1.0, 1.0, 1.0)
    bpy.context.view_layer.update()
    # Texture files next to the import would be gone with the temp folder; keep their pixels inside the .blend.
    for image in bpy.data.images:
        if image.source == "FILE" and image.packed_file is None and image.size[0] > 0:
            try:
                image.pack()
            except RuntimeError:
                pass
    saved = folder / "input.blend"
    bpy.ops.wm.save_as_mainfile(filepath=str(saved), compress=False)


def main():
    print(f"Blender {bpy.app.version_string}")
    if bpy.context.preferences.filepaths.use_scripts_auto_execute:
        fail("auto-run of Python scripts is on (start Blender with --disable-autoexec)")
    args = parse_args()
    folder = None
    try:
        if args["input"] is not None:
            if bpy.data.filepath:
                fail("--input needs Blender started without a .blend")
            folder = Path(tempfile.mkdtemp(prefix="convert-input-"))
            import_input(args["input"], folder)
        elif not bpy.data.filepath:
            fail("no .blend file loaded: pass it before --python, or use --input")
        limit = args["max_mb"] * 1024 * 1024
        report = None
        # An imported mesh has no Subdivision or Multires modifier, so retrying lower levels would write the same file.
        for i, levels in enumerate([0] if args["input"] is not None else args["subdiv"]):
            report = run(args, levels, first=i == 0)
            print(f"subdivision level {levels}: {report['bytes'] / 1024 / 1024:.2f} MB")
            if report["bytes"] <= limit:
                break
        if report["bytes"] > limit:
            args["out"].unlink(missing_ok=True)
            fail(f"GLB is {report['bytes'] / 1024 / 1024:.2f} MB at the lowest subdivision level; the limit is {args['max_mb']} MB")
        print(json.dumps(report, indent=2))
        print(f"wrote {args['out']} ({report['bytes'] / 1024 / 1024:.2f} MB)")
    finally:
        if folder is not None:
            shutil.rmtree(folder, ignore_errors=True)


main()
