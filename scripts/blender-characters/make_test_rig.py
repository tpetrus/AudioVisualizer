# Builds synthetic Mixamo-style humanoids for testing convert.py (see test_convert.py). Each is a single skinned mesh of
# cylinders, one per bone and weighted fully to it, on an armature named after the Mixamo skeleton.
#
#   blender --factory-startup --disable-autoexec --background --python scripts/blender-characters/make_test_rig.py -- <out-dir>
#
# It writes into <out-dir>:
#   a_tpose.fbx      T-pose, "mixamorig:" prefix, FBX with Blender's default Y-up export
#   b_apose.glb      arms hang 40 degrees below horizontal
#   c_facing_y.glb   T-pose, facing +Y in Blender (the importer must turn it)
#   d_nofingers.glb  no finger bones
#   e_texture.glb    one material with a 2048 px image as its base color
#   f_unprefixed.glb names without the prefix
#   g_legacy.blend   the plain T-pose rig saved as a .blend (convert.py's legacy path, no --input)
#   h_keyed.glb      the A-pose rig with a keyed action: the left arm bone rotated 50 degrees at frame 1
#   i_numbered.glb   Sketchfab-style numbered names ("mixamorig:Hips_01") and no pinky
# The character is 1.8 m tall, +Z up, facing -Y, its left at +X, as the converted pipeline expects.

import math
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Matrix, Vector

FINGERS = ["Thumb", "Index", "Middle", "Ring", "Pinky"]


def build_skeleton(arm_degrees, fingers, pinky=True):
    """Returns [(name, parent or None, head, tail, radius)] for the whole rig, left side at +X, facing -Y."""
    bones = []

    def add(name, parent, head, tail, radius):
        bones.append((name, parent, Vector(head), Vector(tail), radius))

    add("Hips", None, (0, 0, 1.0), (0, 0, 1.1), 0.09)
    add("Spine", "Hips", (0, 0, 1.1), (0, 0, 1.22), 0.085)
    add("Spine1", "Spine", (0, 0, 1.22), (0, 0, 1.36), 0.09)
    add("Spine2", "Spine1", (0, 0, 1.36), (0, 0, 1.5), 0.09)
    add("Neck", "Spine2", (0, 0, 1.5), (0, 0, 1.58), 0.04)
    add("Head", "Neck", (0, 0, 1.58), (0, 0, 1.78), 0.09)
    add("HeadTop_End", "Head", (0, 0, 1.78), (0, 0, 1.8), 0.01)
    drop = Vector((math.cos(math.radians(arm_degrees)), 0.0, -math.sin(math.radians(arm_degrees))))
    for side, sign in (("Left", 1.0), ("Right", -1.0)):
        flip = Vector((sign, 1.0, 1.0))

        def mirror(v):
            return Vector((v.x * flip.x, v.y, v.z))

        add(f"{side}Shoulder", "Spine2", (sign * 0.03, 0, 1.46), (sign * 0.14, 0, 1.46), 0.04)
        shoulder = mirror(Vector((0.14, 0, 1.46)))
        elbow = shoulder + mirror(drop) * 0.28
        wrist = elbow + mirror(drop) * 0.26
        add(f"{side}Arm", f"{side}Shoulder", shoulder, elbow, 0.04)
        add(f"{side}ForeArm", f"{side}Arm", elbow, wrist, 0.035)
        add(f"{side}Hand", f"{side}ForeArm", wrist, wrist + mirror(drop) * 0.08, 0.03)
        if fingers:
            along = mirror(drop)
            across = Vector((0.0, -1.0, 0.0))
            base = wrist + along * 0.08
            for k, finger in enumerate(FINGERS):
                if finger == "Pinky" and not pinky:
                    continue
                start = base + across * (0.025 - 0.0125 * k)
                parent = f"{side}Hand"
                for joint in range(1, 5):
                    head = start + along * 0.03 * (joint - 1)
                    add(f"{side}Hand{finger}{joint}", parent, head, head + along * 0.03, 0.007)
                    parent = f"{side}Hand{finger}{joint}"
        hip = Vector((sign * 0.09, 0, 0.98))
        knee = Vector((sign * 0.09, 0, 0.52))
        ankle = Vector((sign * 0.09, 0, 0.09))
        ball = Vector((sign * 0.09, -0.13, 0.03))
        tip = Vector((sign * 0.09, -0.2, 0.02))
        add(f"{side}UpLeg", "Hips", hip, knee, 0.06)
        add(f"{side}Leg", f"{side}UpLeg", knee, ankle, 0.045)
        add(f"{side}Foot", f"{side}Leg", ankle, ball, 0.04)
        add(f"{side}ToeBase", f"{side}Foot", ball, tip, 0.03)
        add(f"{side}Toe_End", f"{side}ToeBase", tip, tip + Vector((0, -0.02, 0)), 0.01)
    return bones


def build_character(name_for, arm_degrees=0.0, fingers=True, texture=False, face_plus_y=False, pinky=True):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bones = build_skeleton(arm_degrees, fingers, pinky)
    armature_data = bpy.data.armatures.new("Armature")
    armature = bpy.data.objects.new("Armature", armature_data)
    bpy.context.scene.collection.objects.link(armature)
    bpy.context.view_layer.objects.active = armature
    armature.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    edit = {}
    for name, parent, head, tail, _ in bones:
        bone = armature_data.edit_bones.new(name_for(name))
        bone.head, bone.tail = head, tail
        edit[name] = bone
    for name, parent, *_ in bones:
        if parent:
            edit[name].parent = edit[parent]
    bpy.ops.object.mode_set(mode="OBJECT")

    mesh = bpy.data.meshes.new("Body")
    body = bpy.data.objects.new("Body", mesh)
    bpy.context.scene.collection.objects.link(body)
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    owner = []
    for name, _, head, tail, radius in bones:
        axis = tail - head
        length = axis.length
        rotation = Vector((0, 0, 1)).rotation_difference(axis).to_matrix().to_4x4()
        matrix = Matrix.Translation((head + tail) / 2) @ rotation
        # A segment slightly longer than its bone, so neighbors overlap and the character has no gaps.
        before = len(bm.verts)
        bmesh.ops.create_cone(bm, cap_ends=True, segments=10 if radius > 0.02 else 6, radius1=radius, radius2=radius * 0.85, depth=length * 1.05, matrix=matrix)
        bm.verts.ensure_lookup_table()
        owner.extend([name] * (len(bm.verts) - before))
    for face in bm.faces:
        for loop in face.loops:
            co = loop.vert.co
            loop[uv].uv = (co.x * 0.5 + 0.5, co.z / 1.8)
    bm.to_mesh(mesh)
    bm.free()
    body.parent = armature
    for name, *_ in bones:
        body.vertex_groups.new(name=name_for(name))
    groups = {g.name: g for g in body.vertex_groups}
    for index, name in enumerate(owner):
        groups[name_for(name)].add([index], 1.0, "REPLACE")
    modifier = body.modifiers.new("Armature", "ARMATURE")
    modifier.object = armature
    material = bpy.data.materials.new("Skin")
    material.diffuse_color = (0.8, 0.5, 0.4, 1.0)
    material.use_nodes = True
    if texture:
        size = 2048
        image = bpy.data.images.new("skin_tex", size, size)
        import numpy

        ramp = numpy.linspace(0.0, 1.0, size, dtype=numpy.float32)
        pixels = numpy.ones((size, size, 4), dtype=numpy.float32)
        pixels[..., 0] = ramp[None, :]
        pixels[..., 1] = ramp[:, None]
        pixels[..., 2] = 0.4
        image.pixels.foreach_set(pixels.ravel())
        image.pack()
        node = material.node_tree.nodes.new("ShaderNodeTexImage")
        node.image = image
        shader = next(n for n in material.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
        material.node_tree.links.new(node.outputs["Color"], shader.inputs["Base Color"])
    mesh.materials.append(material)
    if face_plus_y:
        for obj in (armature,):
            obj.rotation_euler = (0.0, 0.0, math.pi)
    bpy.context.view_layer.update()
    for obj in bpy.data.objects:
        obj.select_set(True)


def export_glb(path, animations=False):
    bpy.ops.export_scene.gltf(filepath=str(path), export_format="GLB", use_selection=True, export_animations=animations)


def key_left_arm(degrees):
    """Keys the left upper arm bone rotated by `degrees` (about its local Z) at frames 1 and 10."""
    armature = bpy.data.objects["Armature"]
    bpy.context.view_layer.objects.active = armature
    bone = armature.pose.bones["mixamorig:LeftArm"]
    bone.rotation_mode = "QUATERNION"
    bone.rotation_quaternion = (math.cos(math.radians(degrees) / 2), 0.0, 0.0, math.sin(math.radians(degrees) / 2))
    for frame in (1, 10):
        bone.keyframe_insert("rotation_quaternion", frame=frame)


def main():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    if len(argv) != 1:
        sys.exit("usage: blender --background --python make_test_rig.py -- <out-dir>")
    out = Path(argv[0])
    out.mkdir(parents=True, exist_ok=True)
    prefixed = lambda n: f"mixamorig:{n}"
    plain = lambda n: n

    build_character(prefixed)
    bpy.ops.export_scene.fbx(filepath=str(out / "a_tpose.fbx"), use_selection=True, object_types={"ARMATURE", "MESH"}, add_leaf_bones=False, bake_anim=False)
    build_character(prefixed, arm_degrees=40.0)
    export_glb(out / "b_apose.glb")
    build_character(prefixed, face_plus_y=True)
    export_glb(out / "c_facing_y.glb")
    build_character(prefixed, fingers=False)
    export_glb(out / "d_nofingers.glb")
    build_character(prefixed, texture=True)
    export_glb(out / "e_texture.glb")
    build_character(plain)
    export_glb(out / "f_unprefixed.glb")
    build_character(prefixed)
    bpy.ops.wm.save_as_mainfile(filepath=str(out / "g_legacy.blend"), compress=False)
    build_character(prefixed, arm_degrees=40.0)
    key_left_arm(50.0)
    export_glb(out / "h_keyed.glb", animations=True)
    # Sketchfab appends a running number to each bone name.
    order = [bone[0] for bone in build_skeleton(0.0, True, False)]
    numbered = lambda n: f"mixamorig:{n}_{order.index(n):02d}"
    build_character(numbered, pinky=False)
    export_glb(out / "i_numbered.glb")
    print(f"wrote test rigs to {out}")


main()
