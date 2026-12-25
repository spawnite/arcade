"""A truck beside the free one, on the processor, in about 40 s:
  env -u DISPLAY CUDA_VISIBLE_DEVICES= nice -n 10 blender -b --factory-startup -t 4 -P src/views/car/model/look.py -- house /abs/out.png [back|front|far] [r,g,b]
Reads model/<name>.py and, where there is one, model/<name>_top.py. The game's dirt, panel lines and
glass are not in it: it shows shape, color and proportion only."""
import sys, os, math, importlib, bpy, numpy as np
from mathutils import Vector
here = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, here); sys.dont_write_bytecode = True
from parts import *; from reuse import cut
given = sys.argv[sys.argv.index("--") + 1:]; name, out = given[:2]; view = given[2] if len(given) > 2 else "back"; more = given[3:]
own = [float(x) for x in (more[0] if more else ".03,.22,.5").split(",")]
bpy.ops.wm.read_factory_settings(use_empty=True); s = bpy.context.scene
m = bpy.data.materials.new("m"); m.use_nodes = True; nt = m.node_tree; a = nt.nodes.new("ShaderNodeVertexColor"); a.layer_name = "c"; nt.links.new(a.outputs[0], nt.nodes["Principled BSDF"].inputs[0]); nt.nodes["Principled BSDF"].inputs["Roughness"].default_value = .5
#  As the game does: a face that looks away is not drawn.
m.use_backface_culling = True; geo = nt.nodes.new("ShaderNodeNewGeometry"); mix = nt.nodes.new("ShaderNodeMixShader"); clear = nt.nodes.new("ShaderNodeBsdfTransparent"); nt.links.new(geo.outputs["Backfacing"], mix.inputs[0]); nt.links.new(nt.nodes["Principled BSDF"].outputs[0], mix.inputs[1]); nt.links.new(clear.outputs[0], mix.inputs[2]); nt.links.new(mix.outputs[0], nt.nodes["Material Output"].inputs[0])
def put(bag, kind, x, y=0.0):
    if not bag.p: return
    p = np.concatenate(bag.p).reshape(-1, 3); a = np.concatenate(bag.a).reshape(-1, 8); c = a[:, :3] ** 2; code = np.round(a[:, 4] * 255).astype(int); rig = np.round(a[:, 6] * 255).astype(int)
    if kind == "skin": c[(c > .98).all(1)] = own
    elif kind == "top":
        c[code == 14] = own; u = np.concatenate(bag.uv).reshape(-1, 2); hide = code == 18
        c[hide] = np.where(u[hide][:, 1:] > .5, (.42, .2, .17), np.where(u[hide][:, :1] > .5, (.022, .02, .019), (.56, .53, .45)))
    else: c[code == 7] = own; c[code == 4] = (.6, .02, .01); c[code == 5] = (.7, .25, .02); c[code == 13] *= .8
    if kind == "glass": c[:] = (.03, .04, .05)
    q = np.stack([p[:, 0] + x, -p[:, 2], p[:, 1] + y], 1); me = bpy.data.meshes.new(kind); me.from_pydata(q.tolist(), [], [(j, j + 1, j + 2) for j in range(0, len(q), 3)])
    me.color_attributes.new("c", "FLOAT_COLOR", "CORNER").data.foreach_set("color", np.concatenate([c, np.ones((len(c), 1))], 1).astype("f").ravel()); me.materials.append(m); s.collection.objects.link(bpy.data.objects.new(kind, me))
def stand(which, x):
    made = importlib.import_module(which); meshes, _ = made.build()
    for kind, bag in meshes.items():
        #  A lamp's lens is clear in the game.
        #  NOMAST=1.81 leaves out what stands higher: a folded instrument that the game hides.
        if os.environ.get("NOMAST") and which == name: bag = cut(bag, lambda c: c[:, 1] < float(os.environ["NOMAST"]))
        if kind == "glass": bag = cut(bag, lambda c: c[:, 2] > -1.85)
        if kind != "glass" or which != "wagon": put(bag, kind, x)
    w = Bag(); one = tyre().extend(steelie())
    for z in axle: w.extend(one, move=(track, hub, z)); w.extend(one, move=(track, hub, z), mirror=True)
    put(w, "wheels", x)
    if os.path.exists(f"{here}/{which}_top.py"): top = importlib.import_module(f"{which}_top"); b = Bag(); b.extend(top.top(), move=top.at); put(b, "top", x)
    print(which, "triangles:", {k: sum(len(p) for p in b.p) for k, b in meshes.items()})
stand("wagon", -1.45); stand(name, 1.45)
ground = Bag(); ground.add([[(-90, 0, -90), (-90, 0, 90), (90, 0, 90)], [(-90, 0, -90), (90, 0, 90), (90, 0, -90)]], None, Look((.1, .085, .07), 1)); put(ground, "ground", 0)
s.render.engine = "CYCLES"; s.cycles.device = "CPU"; s.cycles.samples = 24; s.cycles.use_denoising = True; s.cycles.denoising_use_gpu = False; s.render.threads_mode = "FIXED"; s.render.threads = 4
w = bpy.data.worlds.new("w"); s.world = w; w.use_nodes = True; w.node_tree.nodes["Background"].inputs[0].default_value = (.42, .47, .54, 1); w.node_tree.nodes["Background"].inputs[1].default_value = .75
l = bpy.data.lights.new("sun", "SUN"); l.energy = 3.4; l.angle = .06; l.color = (1, .84, .66); lo = bpy.data.objects.new("sun", l); lo.rotation_euler = (math.radians(48), 0, math.radians(35)); s.collection.objects.link(lo)
spot = {"back": ((3.0, -10.5, 3.3), 46, 1400, 700), "front": ((5.5, 9.5, 2.6), 46, 1400, 700), "far": ((6, -60, 5), 60, 1400, 700)}[view]
cam = bpy.data.cameras.new("c"); cam.lens = spot[1]; co = bpy.data.objects.new("c", cam); s.collection.objects.link(co); s.camera = co; co.location = spot[0]; co.rotation_euler = (Vector(spot[0]) - Vector((0, 0, 1.1))).to_track_quat("Z", "Y").to_euler()
s.view_settings.view_transform = "AgX"; s.view_settings.look = "AgX - Medium High Contrast"; s.render.resolution_x, s.render.resolution_y = spot[2:]; s.render.filepath = out; bpy.ops.render.render(write_still=True)
