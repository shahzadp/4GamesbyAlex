"""Builds the six coach pieces and exports them as one GLB.

Run from the repo root:

    "D:/Programs/blender-5.2.3-windows-x64/blender.exe" --background \
        --python tools/pieces3d/blender/build_pieces.py

Output:
    app/src/main/assets/models/pieces.glb

The Staunton profiles and the knight head are adapted from ChessNova-3D
(https://github.com/roadofriot/ChessNova-3D, MIT): its piece geometry is a
proven Staunton set, and this keeps the same proportions instead of guessing
them again. Small face meshes named <piece>_eye_l, _eye_r, _brow_l, _brow_r,
_mouth and _tear ride on top; the viewer moves them for the expressions, so
nothing is baked.

The horse faces +X in Blender. The viewer's camera sits on -Y, so the player
sees the horse's side profile, with one eye on each side of the head.
"""

import math
import os

import bmesh
import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
OUT = os.path.join(REPO, "app", "src", "main", "assets", "models", "pieces.glb")

bpy.ops.wm.read_factory_settings(use_empty=True)


# --- materials --------------------------------------------------------------

def material(name, color, roughness=0.55, metallic=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    return mat


IVORY = material("ivory", (0.85, 0.82, 0.72), roughness=0.36)
IVORY_DARK = material("ivory_dark", (0.52, 0.48, 0.40), roughness=0.45)
FACE_DARK = material("face_dark", (0.04, 0.05, 0.07), roughness=0.3)
TEAR = material("tear", (0.55, 0.75, 0.95), roughness=0.12, metallic=0.25)
GLINT = material("glint", (1.0, 1.0, 1.0), roughness=0.08)


# --- primitive helpers ------------------------------------------------------

def finish(obj, name, mat):
    obj.name = name
    obj.data.name = name
    obj.data.materials.clear()
    obj.data.materials.append(mat)
    return obj


def smooth(obj):
    for poly in obj.data.polygons:
        poly.use_smooth = True
    return obj


def cylinder(name, radius, depth, z, mat=IVORY, vertices=48, x=0.0, y=0.0):
    bpy.ops.mesh.primitive_cylinder_add(vertices=vertices, radius=radius, depth=depth,
                                       location=(x, y, z))
    return smooth(finish(bpy.context.active_object, name, mat))


def sphere(name, radius, z, mat=IVORY, x=0.0, y=0.0, scale=(1, 1, 1), segments=28):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segments, ring_count=max(8, segments // 2),
                                        radius=radius, location=(x, y, z))
    obj = smooth(finish(bpy.context.active_object, name, mat))
    obj.scale = scale
    return obj


def cube(name, size, z, mat=IVORY, x=0.0, y=0.0, scale=(1, 1, 1), rotation=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=size, location=(x, y, z))
    obj = finish(bpy.context.active_object, name, mat)
    obj.scale = scale
    obj.rotation_euler = rotation
    return obj


def torus(name, major, minor, z, mat=IVORY, x=0.0, y=0.0):
    # Lies flat around Z, like a collar on a turned piece.
    bpy.ops.mesh.primitive_torus_add(major_radius=major, minor_radius=minor,
                                    major_segments=40, minor_segments=12,
                                    location=(x, y, z))
    return smooth(finish(bpy.context.active_object, name, mat))


def cone(name, r1, r2, depth, z, mat=IVORY, vertices=20, x=0.0, y=0.0):
    bpy.ops.mesh.primitive_cone_add(vertices=vertices, radius1=r1, radius2=r2, depth=depth,
                                   location=(x, y, z))
    return smooth(finish(bpy.context.active_object, name, mat))


def lathe(name, profile, mat=IVORY, segments=64):
    """Revolves a (radius, height) profile around Z into a smooth solid.

    A zero radius becomes a single vertex on the axis, so the ends can be
    capped by starting and ending the profile at r = 0.
    """
    points = list(profile)
    if points[0][0] > 1e-5:
        points.insert(0, (0.0, points[0][1]))
    if points[-1][0] > 1e-5:
        points.append((0.0, points[-1][1]))

    verts = []
    rings = []
    for radius, height in points:
        if radius <= 1e-5:
            rings.append((len(verts), 1))
            verts.append((0.0, 0.0, height))
        else:
            start = len(verts)
            for step in range(segments):
                angle = 2 * math.pi * step / segments
                verts.append((radius * math.cos(angle), radius * math.sin(angle), height))
            rings.append((start, segments))

    faces = []
    for i in range(len(rings) - 1):
        (a_start, a_count), (b_start, b_count) = rings[i], rings[i + 1]
        if a_count == 1 and b_count == 1:
            continue
        if a_count == 1:
            for step in range(segments):
                faces.append((a_start, b_start + step, b_start + (step + 1) % segments))
        elif b_count == 1:
            for step in range(segments):
                faces.append((a_start + step, a_start + (step + 1) % segments, b_start))
        else:
            for step in range(segments):
                nxt = (step + 1) % segments
                faces.append((a_start + step, a_start + nxt, b_start + nxt, b_start + step))

    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.validate()
    mesh.update()

    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    return smooth(obj)


def join(parts, name):
    bpy.ops.object.select_all(action="DESELECT")
    for obj in parts:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    joined = bpy.context.active_object
    joined.name = name
    # The glTF exporter names meshes after the mesh data, and a multi-material
    # mesh is split into primitives named from it. Without this the body nodes
    # would be called Cylinder003 instead of the piece.
    joined.data.name = name
    return joined


def rotate_z(obj, angle):
    """Turns an object around the piece axis, keeping it on the same ring."""
    x, y, z = obj.location
    ca, sa = math.cos(angle), math.sin(angle)
    obj.location = (x * ca - y * sa, x * sa + y * ca, z)
    obj.rotation_euler.rotate_axis("Z", angle)
    return obj


# --- profiles (adapted from ChessNova-3D, MIT) ------------------------------

PAWN_BODY = [
    (0.31, 0.02), (0.32, 0.06), (0.27, 0.13), (0.23, 0.18), (0.16, 0.28),
    (0.12, 0.48), (0.14, 0.57), (0.19, 0.61), (0.11, 0.66), (0.09, 0.71),
]

ROOK_BODY = [
    (0.34, 0.02), (0.35, 0.07), (0.30, 0.15), (0.24, 0.22), (0.20, 0.34),
    (0.17, 0.74), (0.22, 0.84), (0.27, 0.89), (0.27, 1.03), (0.20, 1.03),
    (0.19, 0.94),
]

KNIGHT_PEDESTAL = [
    (0.34, 0.02), (0.35, 0.07), (0.30, 0.15), (0.24, 0.23), (0.22, 0.31),
    (0.26, 0.36), (0.20, 0.41),
]

# The horse head centreline: (x, z, half-thickness in Y, half-height across).
# It rises from the neck, arches at the poll, notches at the jaw and tapers
# into a rounded muzzle. The station list is the supervisor-audited shape:
# the neck is no longer fatter than the head and the jaw has a real notch.
KNIGHT_HEAD_STATIONS = [
    (0.00, 0.38, 0.13, 0.115),
    (0.02, 0.55, 0.12, 0.105),
    (0.02, 0.72, 0.115, 0.098),
    (0.07, 0.88, 0.105, 0.090),
    (0.14, 1.03, 0.095, 0.080),   # poll
    (0.20, 1.06, 0.090, 0.075),   # forehead
    (0.24, 1.01, 0.095, 0.070),   # cheek
    (0.26, 0.965, 0.078, 0.042),  # jaw notch
    (0.30, 0.925, 0.072, 0.047),  # jaw line
    (0.325, 0.905, 0.064, 0.044), # muzzle
    (0.34, 0.892, 0.066, 0.048),  # nostril flare
    (0.358, 0.876, 0.05, 0.036),  # rounded tip
    (0.37, 0.864, 0.03, 0.022),
    (0.376, 0.856, 0.012, 0.01),
]

BISHOP_BODY = [
    (0.35, 0.02), (0.36, 0.07), (0.30, 0.15), (0.24, 0.22), (0.17, 0.36),
    (0.13, 0.74), (0.21, 0.82), (0.14, 0.88), (0.20, 1.02), (0.19, 1.15),
    (0.11, 1.27), (0.03, 1.32),
]

QUEEN_BODY = [
    (0.38, 0.02), (0.39, 0.08), (0.33, 0.17), (0.26, 0.25), (0.19, 0.42),
    (0.14, 0.86), (0.24, 0.96), (0.16, 1.04), (0.21, 1.20), (0.27, 1.34),
    (0.23, 1.38), (0.15, 1.36), (0.04, 1.44),
]

KING_BODY = [
    (0.40, 0.02), (0.41, 0.08), (0.35, 0.18), (0.27, 0.26), (0.20, 0.44),
    (0.15, 0.94), (0.26, 1.04), (0.18, 1.12), (0.22, 1.28), (0.27, 1.42),
    (0.21, 1.49), (0.08, 1.52),
]


# --- 2D shapes for the knight ----------------------------------------------

def sample_shape(commands, steps=14):
    """Flattens move/line/cubic commands into a list of 2D points."""
    points = []
    current = (0.0, 0.0)

    def cubic(p0, p1, p2, p3):
        for i in range(1, steps + 1):
            t = i / steps
            u = 1 - t
            x = u**3 * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t**3 * p3[0]
            y = u**3 * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t**3 * p3[1]
            points.append((x, y))

    for command in commands:
        kind = command[0]
        if kind == "M":
            current = command[1]
            points.append(current)
        elif kind == "L":
            current = command[1]
            points.append(current)
        elif kind == "C":
            p1, p2, p3 = command[1], command[2], command[3]
            cubic(current, p1, p2, p3)
            current = p3
    return points


def chaikin(points, iterations=1):
    """Rounds the corners of a closed polygon, one corner at a time."""
    pts = points
    for _ in range(iterations):
        out = []
        count = len(pts)
        for i in range(count):
            p, q = pts[i], pts[(i + 1) % count]
            out.append((0.75 * p[0] + 0.25 * q[0], 0.75 * p[1] + 0.25 * q[1]))
            out.append((0.25 * p[0] + 0.75 * q[0], 0.25 * p[1] + 0.75 * q[1]))
        pts = out
    return pts


def blunt_muzzle(points, limit=0.20, squash=0.55):
    """Shortens the pointed muzzle so the nose reads as rounded, not beaked."""
    return [(limit + (x - limit) * squash if x > limit else x, y) for (x, y) in points]


# ChessNova's knight head and mane outlines, in their 2D shape space.
KNIGHT_HEAD = blunt_muzzle(chaikin(sample_shape([
    ("M", (-0.18, 0.0)),
    ("C", (-0.22, 0.16), (-0.23, 0.36), (-0.17, 0.56)),
    ("C", (-0.14, 0.68), (-0.05, 0.78), (0.03, 0.80)),
    ("L", (0.08, 0.72)),
    ("C", (0.16, 0.67), (0.24, 0.57), (0.27, 0.47)),
    ("C", (0.29, 0.41), (0.25, 0.36), (0.19, 0.37)),
    ("L", (0.09, 0.42)),
    ("C", (0.04, 0.36), (0.12, 0.25), (0.19, 0.14)),
    ("C", (0.21, 0.08), (0.20, 0.02), (0.17, 0.0)),
]), 1))

KNIGHT_MANE = sample_shape([
    ("M", (-0.20, 0.06)),
    ("C", (-0.27, 0.24), (-0.27, 0.46), (-0.20, 0.64)),
    ("C", (-0.14, 0.75), (-0.05, 0.82), (0.02, 0.83)),
    ("L", (-0.02, 0.75)),
    ("C", (-0.10, 0.68), (-0.17, 0.50), (-0.18, 0.28)),
    ("L", (-0.15, 0.06)),
])


def slab(name, points, thickness, mat, bevel=0.03):
    """Extrudes a 2D outline (x -> X, y -> Z) along Y into a rounded slab.

    Viewed from -Y - the viewer's side in both the preview and the app - the
    outline is seen face-on, which is what makes the knight read as a horse.
    """
    verts = [(x, 0.0, y) for (x, y) in points]
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], [list(range(len(verts)))])
    mesh.validate()
    mesh.update()

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)

    solidify = obj.modifiers.new("solidify", "SOLIDIFY")
    solidify.thickness = thickness
    solidify.offset = 0
    bevel_mod = obj.modifiers.new("bevel", "BEVEL")
    bevel_mod.width = bevel
    bevel_mod.segments = 3
    return obj


def loft(name, stations, mat=IVORY, segments=28):
    """Builds a closed tube through stations (x, z, half_width_y, half_height).

    The centreline runs in the XZ plane and each cross-section is an ellipse
    perpendicular to it - a real 3D head instead of a flat extrusion.
    """
    verts = []
    rings = []
    for i, station in enumerate(stations):
        x, z, half_y, half_perp = station
        prev = stations[max(0, i - 1)]
        nxt = stations[min(len(stations) - 1, i + 1)]
        tx = nxt[0] - prev[0]
        tz = nxt[1] - prev[1]
        length = math.hypot(tx, tz) or 1
        tx /= length
        tz /= length
        px, pz = -tz, tx
        start = len(verts)
        for step in range(segments):
            angle = 2 * math.pi * step / segments
            y = half_y * math.cos(angle)
            d = half_perp * math.sin(angle)
            verts.append((x + px * d, y, z + pz * d))
        rings.append(start)

    faces = []
    for i in range(len(rings) - 1):
        a, b = rings[i], rings[i + 1]
        for step in range(segments):
            nxt = (step + 1) % segments
            faces.append((a + step, a + nxt, b + nxt, b + step))

    # Caps: a fan to the centre of the first and last station.
    for ring, station in ((rings[0], stations[0]), (rings[-1], stations[-1])):
        centre = len(verts)
        verts.append((station[0], 0.0, station[1]))
        for step in range(segments):
            nxt = (step + 1) % segments
            faces.append((ring + step, ring + nxt, centre))

    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.validate()
    mesh.update()

    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    return smooth(obj)


def apply_modifiers(obj):
    """Bakes an object's modifiers. join() would silently drop them."""
    bpy.context.view_layer.objects.active = obj
    for mod in list(obj.modifiers):
        bpy.ops.object.modifier_apply(modifier=mod.name)
    return obj


# --- faces ------------------------------------------------------------------

def face(prefix, head_z, head_r, eye_scale=1.0, mouth_z=None, y_offset=0.0, angle=0.0, mouth_x=0.0):
    """Eyes, brows, mouth and a hidden tear on the front (-Y) of a piece."""
    y = -head_r * 0.98 + y_offset
    eye_x = head_r * 0.34
    eye_r = 0.095 * eye_scale
    mouth_z = mouth_z if mouth_z is not None else head_z - 0.14
    parts = [
        sphere(prefix + "_eye_l", eye_r, head_z, FACE_DARK, x=-eye_x, y=y,
               scale=(0.85, 0.28, 1.15), segments=16),
        sphere(prefix + "_eye_r", eye_r, head_z, FACE_DARK, x=eye_x, y=y,
               scale=(0.85, 0.28, 1.15), segments=16),
        cube(prefix + "_brow_l", 0.13, head_z + 0.1, FACE_DARK, x=-eye_x, y=y - 0.01,
             scale=(1.0, 0.16, 0.22)),
        cube(prefix + "_brow_r", 0.13, head_z + 0.1, FACE_DARK, x=eye_x, y=y - 0.01,
             scale=(1.0, 0.16, 0.22)),
        cube(prefix + "_mouth", 0.12, mouth_z,
             FACE_DARK, x=mouth_x, y=y - 0.01, scale=(1.2, 0.16, 0.3)),
        # The corners ride up or down, which is what turns the bar into a
        # smile or a frown.
        cube(prefix + "_mouth_l", 0.05, mouth_z,
             FACE_DARK, x=mouth_x - 0.078, y=y - 0.01, scale=(1.1, 0.16, 0.55)),
        cube(prefix + "_mouth_r", 0.05, mouth_z,
             FACE_DARK, x=mouth_x + 0.078, y=y - 0.01, scale=(1.1, 0.16, 0.55)),
        sphere(prefix + "_tear", 0.04, head_z - 0.05, TEAR, x=-eye_x * 1.7, y=y - 0.03,
               scale=(0.7, 0.5, 1.2), segments=12),
    ]
    if angle:
        for obj in parts:
            rotate_z(obj, angle)
    return parts


# --- pieces -----------------------------------------------------------------

FACES = []


def base_parts(prefix, rim_scale=1.0):
    return [
        cylinder(prefix + "_felt", 0.35 * rim_scale, 0.028, 0.014, IVORY_DARK),
        torus(prefix + "_rim", 0.348 * rim_scale, 0.026, 0.036, IVORY_DARK),
    ]


def build_pawn():
    parts = base_parts("pawn", 0.88) + [
        lathe("pawn_body", PAWN_BODY),
        torus("pawn_collar", 0.165, 0.024, 0.60, IVORY_DARK),
        sphere("pawn_head", 0.165, 0.82, IVORY),
    ]
    join(parts, "pawn")
    return face("pawn", 0.82, 0.15)


def build_rook():
    parts = base_parts("rook") + [
        lathe("rook_body", ROOK_BODY),
        torus("rook_collar", 0.245, 0.024, 0.85, IVORY_DARK),
        cylinder("rook_cap", 0.195, 0.04, 0.94),
    ]
    for i in range(6):
        angle = i * 2 * math.pi / 6
        parts.append(cube("rook_merlon_%d" % i, 0.11, 1.08, IVORY,
                          x=math.cos(angle) * 0.228, y=math.sin(angle) * 0.228,
                          scale=(1, 0.7, 1), rotation=(0, 0, angle)))
    join(parts, "rook")
    return face("rook", 0.55, 0.17)


def build_bishop():
    parts = base_parts("bishop") + [
        lathe("bishop_body", BISHOP_BODY),
        torus("bishop_collar", 0.205, 0.025, 0.82, IVORY_DARK),
        cube("bishop_band", 0.22, 1.12, IVORY_DARK, scale=(1, 1, 0.13),
             rotation=(0, 0, 0.55)),
        sphere("bishop_finial", 0.068, 1.35, IVORY_DARK),
    ]
    join(parts, "bishop")
    return face("bishop", 0.98, 0.19, mouth_z=0.86)


def mane_ridge(name, stations, start, end, mat=IVORY_DARK):
    """One swept triangular ridge along the back of the neck.

    A single connected strip, tapering from the shoulders to the poll -
    not separate plates.
    """
    verts = []
    rings = []
    for i in range(start, end + 1):
        x, z, half_y, half_perp = stations[i]
        prev = stations[max(0, i - 1)]
        nxt = stations[min(len(stations) - 1, i + 1)]
        tx = nxt[0] - prev[0]
        tz = nxt[1] - prev[1]
        length = math.hypot(tx, tz) or 1
        tx /= length
        tz /= length
        px, pz = -tz, tx
        t = (i - start) / max(1, end - start)
        proud = ((0.02 + 0.04 * math.sin(math.pi * min(1, t * 1.2))) * (1 - t * 0.55) + 0.015 * t) * 1.4
        # Alternating depth makes the ridge read as combed, not as a ribbon.
        proud += 0.012 if i % 2 == 0 else -0.006
        half = 0.03 + 0.02 * math.sin(math.pi * t)
        bx = x + px * (half_perp - 0.015)
        bz = z + pz * (half_perp - 0.015)
        ring = len(verts)
        verts.append((bx, half, bz))
        verts.append((bx, -half, bz))
        verts.append((bx + px * proud, 0.0, bz + pz * proud))
        rings.append(ring)

    faces = []
    for i in range(len(rings) - 1):
        a = rings[i]
        b = rings[i + 1]
        faces.append((a, a + 2, b + 2, b))
        faces.append((a + 1, b + 1, b + 2, a + 2))
        faces.append((a, b, b + 1, a + 1))
    first = rings[0]
    last = rings[-1]
    faces.append((first, first + 1, first + 2))
    faces.append((last, last + 2, last + 1))

    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.validate()
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    return smooth(obj)


# --- Knight: traced from the official Cburnett silhouette ------------------
#
# A hand-written loft kept reading as a "worm". This traces the same knight
# outline the app already ships as its 2D piece art
# (tools/pieces3d/reference/knight-silhouette.png, rendered from
# chess-pieces.js) and extrudes it with rounded sides - which is how a real
# Staunton knight is carved anyway.

REFERENCE_KNIGHT = os.path.join(HERE, "..", "reference", "knight-silhouette.png")


def knight_mask():
    image = bpy.data.images.load(REFERENCE_KNIGHT)
    width, height = image.size
    pixels = list(image.pixels)
    mask = [[False] * width for _ in range(height)]
    for y in range(height):
        source_row = height - 1 - y  # image rows run bottom-up
        for x in range(width):
            i = (source_row * width + x) * 4
            r, g, b, a = pixels[i], pixels[i + 1], pixels[i + 2], pixels[i + 3]
            # Background is pure green.
            mask[y][x] = a > 0.5 and not (g > 0.6 and r < 0.35 and b < 0.35)
    bpy.data.images.remove(image)
    return mask, width, height


def knight_cut(mask, width, height):
    """Drops the flat plinth at the bottom: the piece gets our turned base."""
    widths = [sum(1 for x in range(width) if mask[y][x]) for y in range(height)]
    widest = max(widths) if widths else 0
    cut = height
    for y in range(height - 1, -1, -1):
        if widths[y] > widest * 0.55:
            cut = y
        else:
            break
    for y in range(cut, height):
        mask[y] = [False] * width
    return cut


def knight_trace(mask, width, height):
    """Moore-neighbour boundary trace of the largest blob."""
    def inside(x, y):
        return 0 <= x < width and 0 <= y < height and mask[y][x]

    start = None
    for y in range(height):
        for x in range(width):
            if mask[y][x]:
                start = (x, y)
                break
        if start:
            break
    if not start:
        return []

    # 8 neighbours, clockwise from west.
    dirs = [(-1, 0), (-1, -1), (0, -1), (1, -1), (1, 0), (1, 1), (0, 1), (-1, 1)]
    contour = [start]
    current = start
    backtrack = (start[0] - 1, start[1])
    for _ in range(width * height * 2):
        offset = (backtrack[0] - current[0], backtrack[1] - current[1])
        index = dirs.index(offset) if offset in dirs else 0
        found = None
        for step in range(1, 9):
            direction = dirs[(index + step) % 8]
            candidate = (current[0] + direction[0], current[1] + direction[1])
            if inside(*candidate):
                found = candidate
                back = dirs[(index + step - 1) % 8]
                backtrack = (current[0] + back[0], current[1] + back[1])
                break
        if not found:
            break
        current = found
        if current == start:
            break
        contour.append(current)
    return contour


def knight_face_nodes(eye, brow, mouth, tear):
    """One eye per side of the head, plus brow, mouth and tear."""
    parts = []
    for side, y in (("l", 0.105), ("r", -0.105)):
        eye_node = sphere("knight_eye_" + side, 0.03, 0, FACE_DARK, segments=16)
        eye_node.location = (eye[0], y, eye[1])
        eye_node.scale = (1.1, 0.3, 0.8)
        parts.append(eye_node)

        glint = sphere("knight_glint_" + side, 0.007, 0, GLINT)
        glint.location = (eye[0] + 0.008, y - 0.004, eye[1] + 0.008)
        parts.append(glint)

        brow_node = cube("knight_brow_" + side, 0.05, 0, FACE_DARK)
        brow_node.location = (brow[0], y, brow[1])
        brow_node.scale = (1.0, 0.18, 0.22)
        brow_node.rotation_euler = (0, math.radians(-14), 0)
        parts.append(brow_node)

    mouth_node = cube("knight_mouth", 0.06, 0, FACE_DARK)
    mouth_node.location = (mouth[0], 0, mouth[1])
    mouth_node.scale = (1.1, 0.7, 0.16)
    parts.append(mouth_node)

    for side, dx in (("l", -0.035), ("r", 0.035)):
        corner = cube("knight_mouth_" + side, 0.04, 0, FACE_DARK)
        corner.location = (mouth[0] + dx, 0, mouth[1])
        corner.scale = (1.0, 0.7, 0.3)
        parts.append(corner)

    tear_node = sphere("knight_tear", 0.018, 0, TEAR, segments=12)
    tear_node.location = (tear[0], -0.105, tear[1])
    tear_node.scale = (0.7, 0.4, 1.1)
    parts.append(tear_node)
    return parts


def build_knight():
    prefix = "knight"
    mask, width, height = knight_mask()
    knight_cut(mask, width, height)
    contour = knight_trace(mask, width, height)
    if not contour:
        raise RuntimeError("knight silhouette could not be traced")

    xs = [p[0] for p in contour]
    ys = [p[1] for p in contour]
    min_x, max_x = min(xs), max(xs)
    min_y, max_y = min(ys), max(ys)
    scale = 0.72 / max(1, max_y - min_y)
    # The artwork is drawn wide; squeeze it to the head width of this set.
    width_scale = 0.66
    # Centre on the neck that meets the base, not on the bounding box: the
    # horse leans forward and the box would push it off the pedestal axis.
    bottom = [p for p in contour if p[1] >= max_y - 0.03 * (max_y - min_y)]
    centre_x = sum(p[0] for p in bottom) / max(1, len(bottom))
    # Starts inside the pedestal so the remesh fuses them into one body.
    base_z = 0.35

    def place(point):
        return ((point[0] - centre_x) * scale * width_scale, base_z + (max_y - point[1]) * scale)

    points = [place(p) for p in chaikin(contour, 2)]

    mesh = bpy.data.meshes.new(prefix + "_head")
    mesh.from_pydata([(x, 0.0, z) for (x, z) in points], [], [list(range(len(points)))])
    mesh.validate()
    mesh.update()
    head = bpy.data.objects.new(prefix + "_head", mesh)
    bpy.context.collection.objects.link(head)
    head.data.materials.append(IVORY)

    tri = head.modifiers.new("triangulate", "TRIANGULATE")
    solidify = head.modifiers.new("solidify", "SOLIDIFY")
    solidify.thickness = 0.22
    solidify.offset = 0
    bevel_mod = head.modifiers.new("bevel", "BEVEL")
    bevel_mod.width = 0.03
    bevel_mod.segments = 3
    apply_modifiers(head)

    # Fatten the lower half so the neck is a solid volume flowing into the base.
    for vertex in head.data.vertices:
        z = vertex.co.z
        t = max(0.0, min(1.0, (0.62 - z) / 0.27))
        vertex.co.y *= 1 + 1.2 * t

    body = join(
        [lathe(prefix + "_pedestal", KNIGHT_PEDESTAL),
         torus(prefix + "_collar", 0.245, 0.025, 0.36, IVORY_DARK),
         head],
        prefix + "_body"
    )

    # One continuous carved surface: no seam between head and base.
    remesh = body.modifiers.new("remesh", "REMESH")
    remesh.mode = "VOXEL"
    remesh.voxel_size = 0.011
    relax = body.modifiers.new("relax", "SMOOTH")
    relax.factor = 0.6
    decimate = body.modifiers.new("decimate", "DECIMATE")
    decimate.ratio = 0.32
    apply_modifiers(body)
    smooth(body)

    join(base_parts(prefix) + [body], prefix)

    # Face landmarks, as fractions of the traced head box.
    def landmark(fx, fy):
        return place((min_x + fx * (max_x - min_x), min_y + fy * (max_y - min_y)))

    return knight_face_nodes(
        landmark(0.30, 0.30),  # eye
        landmark(0.30, 0.23),  # brow
        landmark(0.17, 0.72),  # mouth
        landmark(0.27, 0.40)   # tear
    )


def knight_face():
    """One eye per side of the head, like a real horse."""
    parts = []
    eye_x = 0.19
    eye_z = 1.00
    for side, y in (("l", 0.085), ("r", -0.085)):
        # A bone ridge under the brow gives the face structure.
        ridge = sphere("knight_ridge_" + side, 0.03, 0, IVORY)
        ridge.location = (eye_x - 0.005, y - 0.005, eye_z + 0.045)
        ridge.scale = (1.7, 0.5, 0.7)
        parts.append(ridge)

        eye = sphere("knight_eye_" + side, 0.03, 0, FACE_DARK, segments=16)
        eye.location = (eye_x, y, eye_z)
        eye.scale = (1.1, 0.3, 0.75)
        parts.append(eye)

        glint = sphere("knight_glint_" + side, 0.007, 0, GLINT)
        glint.location = (eye_x + 0.007, y - 0.004, eye_z + 0.008)
        parts.append(glint)

        brow = cube("knight_brow_" + side, 0.05, 0, FACE_DARK)
        brow.location = (eye_x + 0.01, y + 0.002, eye_z + 0.055)
        brow.scale = (1.0, 0.18, 0.22)
        brow.rotation_euler = (0, math.radians(-12), 0)
        parts.append(brow)

    # Nostrils on the sides of the muzzle.
    for side, y in (("l", 0.046), ("r", -0.046)):
        nostril = sphere("knight_nostril_" + side, 0.014, 0, FACE_DARK)
        nostril.location = (0.345, y, 0.884)
        nostril.scale = (1.2, 0.6, 0.8)
        parts.append(nostril)

    # Mouth: a thin inset wedge on the muzzle underside.
    mouth = cube("knight_mouth", 0.06, 0, FACE_DARK)
    mouth.location = (0.265, 0, 0.885)
    mouth.scale = (1.0, 0.5, 0.16)
    mouth.rotation_euler = (0, math.radians(-40), 0)
    parts.append(mouth)

    tear = sphere("knight_tear", 0.018, 0, TEAR, segments=12)
    tear.location = (0.175, -0.075, 0.955)
    tear.scale = (0.7, 0.4, 1.1)
    parts.append(tear)
    return parts


def build_queen():
    parts = base_parts("queen") + [
        lathe("queen_body", QUEEN_BODY),
        torus("queen_collar", 0.235, 0.026, 0.96, IVORY_DARK),
        sphere("queen_orb", 0.085, 1.49, IVORY_DARK),
    ]
    for i in range(8):
        angle = i * 2 * math.pi / 8
        parts.append(sphere("queen_pearl_%d" % i, 0.044, 1.38, IVORY,
                            x=math.cos(angle) * 0.24, y=math.sin(angle) * 0.24, segments=14))
    join(parts, "queen")
    return face("queen", 0.72, 0.17, mouth_z=0.60)


def build_king():
    parts = base_parts("king") + [
        lathe("king_body", KING_BODY),
        torus("king_collar", 0.255, 0.028, 1.04, IVORY_DARK),
        torus("king_crown", 0.245, 0.022, 1.41, IVORY_DARK),
        cube("king_cross_v", 0.068, 1.62, IVORY_DARK, scale=(1, 1, 3.7)),
        cube("king_cross_h", 0.20, 1.66, IVORY_DARK, scale=(1, 1, 0.32)),
    ]
    join(parts, "king")
    return face("king", 0.82, 0.17, mouth_z=0.70)


FACES.extend(build_pawn())
FACES.extend(build_rook())
FACES.extend(build_bishop())
FACES.extend(build_knight())
FACES.extend(build_queen())
FACES.extend(build_king())

# Spread the pieces along X, facing the camera.
SPACING = 1.0
PIECES = ["pawn", "knight", "bishop", "rook", "queen", "king"]
for index, prefix in enumerate(PIECES):
    x = (index - (len(PIECES) - 1) / 2) * SPACING
    bpy.data.objects[prefix].location.x += x
    for obj in FACES:
        if obj.name.startswith(prefix + "_"):
            obj.location.x += x

bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(
    filepath=OUT,
    export_format="GLB",
    export_apply=True,
    export_yup=True,
    export_animations=False,
)
print("wrote", OUT)
