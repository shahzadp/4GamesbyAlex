"""Renders a preview of the coach pieces for review.

    "D:/Programs/blender-5.2.3-windows-x64/blender.exe" --background \
        --python tools/pieces3d/blender/preview_pieces.py

Writes D:/dev/Scratch/pieces-preview.png (a throwaway render, not an app asset).
"""

import math
import os

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
GLB = os.path.join(REPO, "app", "src", "main", "assets", "models", "pieces.glb")
OUT = "D:/dev/Scratch/pieces-preview.png"

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=GLB)

# Camera
bpy.ops.object.camera_add(location=(0, -10, 2.6), rotation=(math.radians(80), 0, 0))
camera = bpy.context.active_object
camera.data.lens = 50
bpy.context.scene.camera = camera

# Lights
bpy.ops.object.light_add(type="AREA", location=(-3.5, -4.5, 6))
key = bpy.context.active_object
key.data.energy = 900
key.data.size = 6
key.rotation_euler = (math.radians(35), 0, math.radians(-25))

bpy.ops.object.light_add(type="AREA", location=(4, -3, 3))
fill = bpy.context.active_object
fill.data.energy = 250
fill.data.size = 5
fill.rotation_euler = (math.radians(70), 0, math.radians(60))

# World
world = bpy.data.worlds.new("world")
bpy.context.scene.world = world
world.use_nodes = True
world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.015, 0.02, 0.035, 1)
world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.6

# Render
scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.cycles.samples = 12
scene.cycles.use_denoising = True
scene.render.resolution_x = 900
scene.render.resolution_y = 460
scene.render.film_transparent = False
scene.render.filepath = OUT
bpy.ops.render.render(write_still=True)
print("wrote", OUT)

# Hide the tear in previews: the app only shows it for a scared mood.
for obj in bpy.data.objects:
    if obj.name.endswith("_tear"):
        obj.scale = (0, 0, 0)
