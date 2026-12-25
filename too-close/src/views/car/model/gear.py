"""blender -b --factory-startup -P src/views/car/model/gear.py -- [name ...]
What a driver straps to the roof, for the shop's drawings: one shape each, measured from the middle of
its foot (x right, y up, the nose at -z), into gear.bin. gear.ts stands them on each body's rack."""
import os, sys
here = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, here); sys.dont_write_bytecode = True
import bpy
from parts import *
import kit

CLOTH, PLAID, BOARD, FACE, HIDE = 14, 15, 16, 17, 18
web = Look((.42, .17, .03), .85, .1)          # a ratchet strap, sun-bleached orange
pink = Look((.62, .2, .2), .55, .25); wire = Look((.16, .155, .15), .5, .5, 1)

#  How much of a melted skin is kept.
light = [1.0]
def tris_of(bag): return np.concatenate(bag.p)
def blob(bag, made, look, voxel=.016, rounds=4, faces=2600, paint=None):
    """Melts a bag of balls and limbs into one skin, as a mould would."""
    t = tris_of(made); pts, back = np.unique(np.round(t.reshape(-1, 3), 5), axis=0, return_inverse=True)
    f = back.reshape(-1, 3); f = f[(f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])]
    mesh = bpy.data.meshes.new("m"); mesh.from_pydata(pts.tolist(), [], f.tolist()); ob = bpy.data.objects.new("m", mesh); bpy.context.collection.objects.link(ob)
    m = ob.modifiers.new("r", "REMESH"); m.mode = "VOXEL"; m.voxel_size = voxel
    m = ob.modifiers.new("s", "SMOOTH"); m.factor = .6; m.iterations = rounds
    m = ob.modifiers.new("d", "DECIMATE"); m.ratio = .5
    done = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()); n = sum(len(p.vertices) - 2 for p in done.data.polygons)
    m.ratio = min(1, .5 * faces * light[0] / max(1, n)); bpy.context.view_layer.update()
    done = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).data; done.calc_loop_triangles()
    co = np.array([v.co[:] for v in done.vertices]); no = np.array([v.normal[:] for v in done.vertices]); f = np.array([l.vertices[:] for l in done.loop_triangles])
    k = len(bag.p); bag.add(co[f], no[f], look)
    if paint: bag.a[k][..., :3] = np.sqrt(np.clip(paint(bag.p[k], bag.n[k]), 0, 1))
    bpy.data.objects.remove(ob); return k

def over(bag, solid, x, half, wide=.022, look=web, foot=0.0):
    """A strap across z at one x, drawn tight over what stands there."""
    pts = solid.reshape(-1, 3); tree = BVHTree.FromPolygons([Vector(p) for p in pts], [(i, i + 1, i + 2) for i in range(0, len(pts), 3)], all_triangles=True)
    top = [(-half, foot), (half, foot)]
    for z in np.linspace(-half, half, 60):
        hit = tree.ray_cast(Vector((x, 3, z)), Vector((0, -1, 0)), 3)[0]
        if hit is not None: top.append((z, hit.y))
    #  Only what stands out holds it up.
    top.sort(); hull = []
    for p in top:
        while len(hull) > 1 and (hull[-1][0] - hull[-2][0]) * (p[1] - hull[-2][1]) - (hull[-1][1] - hull[-2][1]) * (p[0] - hull[-2][0]) >= 0: hull.pop()
        hull.append(p)
    line = dense([(z, y) for z, y in hull], .06, False); path = [V(x, y + .004, z) for z, y in line]; c = V(x, .15, 0)
    sweep(bag, path, [unit(p - c) for p in path], [(-wide, 0), (-wide, .006), (wide, .006), (wide, 0)], look)
    z, y = lerp(np.array(hull[-1]), np.array(hull[-2]), .35); rbox(bag, (.06, .1, .035), (x, y, z + .012), steel, .008, turn("x", .25))

def noise(p, s=1.0, k=0.0):
    x, y, z = p[..., 0] * s, p[..., 1] * s, p[..., 2] * s
    return (np.sin(x * 5.1 + 1.3 + k) * np.cos(y * 6.3 - z * 2.2 + k * 2) + np.sin(z * 7.7 + y * 3.1 + k) * np.cos(x * 8.9 + .6) * .8 + np.sin(x * 13 + z * 11 + y * 9) * .3)

def cow():
    """A dairy's fiberglass cow, at rest, looking back at whoever follows."""
    b, m = Bag(), Bag(); hide = Look((1, 1, 1), .45, .3, HIDE)
    for r, at in (((.50, .27, .26), (.06, .30, 0)), ((.25, .26, .25), (.42, .30, 0)), ((.25, .28, .235), (-.30, .33, 0)), ((.2, .07, .06), (-.2, .56, 0)), ((.3, .05, .05), (.2, .555, 0)), ((.06, .07, .16), (.44, .5, 0)), ((.15, .15, .14), (-.44, .3, 0))): ball(m, r, at, hide, rings=14, sides=24)
    limb(m, [(-.34, .42, 0), (-.47, .56, .01), (-.55, .69, .04)], [.19, .14, .115], hide, 16)
    ball(m, (.098, .1, .11), (-.56, .755, .085), hide, rings=10, sides=16); limb(m, [(-.56, .745, .12), (-.565, .69, .24), (-.57, .635, .335)], [.092, .074, .076], hide, 14); ball(m, (.082, .066, .055), (-.57, .628, .36), hide, rings=8, sides=14)
    for s in (1, -1):
        ball(m, (.21, .19, .1), (.36, .22, s * .22), hide, turn("z", .5), rings=9, sides=16); limb(m, [(.25, .13, s * .29), (.1, .075, s * .345), (.28, .055, s * .36), (.4, .05, s * .355)], [.085, .06, .046, .042], hide, 12)
        limb(m, [(-.32, .22, s * .19), (-.52, .1, s * .27), (-.6, .085, s * .27)], [.1, .068, .06], hide, 12); limb(m, [(-.6, .07, s * .28), (-.42, .05, s * .32), (-.34, .05, s * .325)], [.055, .045, .042], hide, 10)
    k = blob(b, m, hide, .0115, 5, 4200); solid = tris_of(b)
    #  How deep inside a dark patch a corner lies, and how far down the pink nose: gear.ts draws the edges at .5.
    p = b.p[k]; dark = np.full(p.shape[:2], -1.0)
    for at, r in (((.5, .42, .12), .2), ((.03, .56, .1), .17), ((-.24, .3, .27), .1), ((.12, .42, -.27), .2), ((-.3, .34, -.24), .15), ((.52, .2, -.2), .13), ((-.67, .78, .03), .08), ((-.45, .78, .03), .08)): dark = np.maximum(dark, r - np.linalg.norm(p - np.array(at), axis=-1))
    nose = np.where((p[..., 0] < -.42) & (p[..., 1] > .5), p[..., 2] - .325, -1)
    b.uv[k] = np.stack([np.clip(.5 + dark * 3 + .05 * np.sin(p[..., 0] * 31 + p[..., 1] * 23) * np.cos(p[..., 2] * 27), 0, 1), np.clip(.5 + nose * 5, 0, 1)], -1)
    for z, x in ((-.33, -.31), (.33, -.31), (-.36, .43), (.36, .43)): rbox(b, (.1, .075, .085), (x, .042, z), Look((.03, .024, .02), .5), .02)
    tube(b, [(-.625, .612, .392), (-.6, .598, .41), (-.57, .594, .417), (-.54, .598, .41), (-.515, .612, .392)], .005, black, 6)
    for s in (-1, 1):
        ear = Bag(); ball(ear, (.092, .02, .042), (0, 0, 0), Look((.022, .02, .019), .5), rings=6, sides=12); ball(ear, (.06, .012, .028), (0, -.006, .018), Look((.38, .19, .16), .6), rings=5, sides=10); b.extend(ear, turn("z", s * -.28), (-.56 + s * .16, .775, .055))
        ball(b, (.024, .031, .029), (-.561 + s * .077, .738, .168), Look((.01, .008, .007), .06), rings=8, sides=14); ball(b, (.007, .008, .007), (-.561 + s * .096, .751, .185), Look((.8, .8, .78), .3), rings=5, sides=7); ball(b, (.013, .012, .01), (-.57 + s * .036, .645, .408), black, rings=4, sides=8)
        lathe(b, [(0, .02), (.05, .015), (.075, .006), (.08, .001)], Look((.4, .34, .22), .5, .3), 10, "y", (-.56 + s * .072, .83, .05), turned=turn("z", s * -.5))
    rbox(b, (.045, .055, .006), (-.745, .72, .075), Look((.6, .36, .03), .5), .006, turn("z", .3))        # a blank ear tag
    ball(b, (.12, .07, .09), (.17, .1, .24), Look((.42, .21, .18), .55), rings=7, sides=14)
    for x in (.1, .23): limb(b, [(x, .075, .31), (x - .005, .035, .345)], [.017, .012], Look((.42, .2, .17), .55), 7)
    tail_at = [(.655, .46, .0), (.7, .38, .06), (.69, .24, .16), (.63, .13, .25)]; tube(b, tail_at, [.026, .02, .016, .014], Look((.5, .47, .4), .5), 8); limb(b, [(.63, .13, .25), (.585, .07, .3), (.54, .055, .33)], [.02, .034, .012], Look((.02, .018, .017), .9), 8)
    for z in (-.2, .2): rbox(b, (1.15, .035, .05), (0, .012, z), dull, .008)
    over(b, solid, .27, .43); over(b, solid, -.16, .42); return b

def couch():
    """On two pallets, or the luggage behind it hides that it is a couch."""
    b = Bag(); plaid = Look((1, 1, 1), .95, .1, PLAID); seat = Look((.2, .075, .022), .95, .1); off = Look((.2, .075, .022), .95, .1, rig=23); wood = Look((.07, .035, .018), .6, .5)
    rbox(b, (1.42, .17, .62), (0, .145, .02), plaid, .035); s = Bag()
    for i, x in enumerate((-.405, 0, .405)):
        rbox(b, (.40, .13, .5), (x, .285 + (.015 if i == 2 else 0), .1), off if i == 2 else seat, .05, turn("z", (.0, .02, -.05)[i]) @ turn("y", (0, 0, .07)[i])); rbox(b, (.40, .36, .15), (x, .46, -.17), seat, .06, turn("x", -.2) @ turn("z", (.03, 0, -.03)[i]))
    rbox(b, (1.42, .5, .13), (0, .38, -.28), plaid, .055, turn("x", -.12))
    for x in (-1, 1): rbox(b, (.17, .37, .66), (x * .67, .27, .03), plaid, .075); ball(b, (.092, .07, .33), (x * .672, .455, .03), plaid, rings=8, sides=14); [rbox(b, (.05, .06, .05), (x * .64, .03, z), wood, .01) for z in (-.24, .3)]
    solid = tris_of(b)
    lathe(b, [(0, .034), (.1, .043), (.102, .04), (.02, .032), (.02, .001)], Look((.42, .05, .03), .6), 14, "y", (-.67, .522, .16)); pine = Look((.24, .15, .07), .9, .5); out = Bag()
    for y in (0, .15):
        for x in (-.6, 0, .6): rbox(out, (.09, .09, .66), (x, y + .055, .02), pine, .004)
        for z in (-.27, -.08, .12, .31): rbox(out, (1.36, .022, .11), (0, y + .118, z), pine, .003)
    out.extend(b, turn("y", 0), (0, .28, 0)); solid = solid + np.array((0, .28, 0)); over(out, solid, -.2, .42); over(out, solid, .47, .42); return out

def ring_at(y, a, c, n=40, power=2.5): return [V(x, y, z) for x, z in ellipse(0, 0, a, c, power, n)]
def tub():
    b = Bag(); enamel = Look((.62, .6, .53), .22, .35); shell = Look((.55, .53, .46), .35, .45); prof = [(.085, .3, .1), (.09, .42, .17), (.13, .5, .22), (.22, .56, .26), (.34, .6, .285), (.46, .63, .305)]
    grid(b, [ring_at(y, a, c) for y, a, c in prof][::-1], shell, closed=True, angle=60); grid(b, [ring_at(.085, .3, .1), [V(0, .085, 0)] * 40], shell, closed=True)
    k = len(b.p); grid(b, [ring_at(y + .012, a - .018, c - .018) for y, a, c in prof][::-1], enamel, closed=True, angle=60); n = b.n[k]; p = b.p[k]; bad = ((n.mean(1) * (V(0, .4, 0) - p.mean(1)) * V(1, 1, 1)).sum(1) < 0); n[bad] *= -1; p[bad] = p[bad][:, [0, 2, 1]]; n[bad] = n[bad][:, [0, 2, 1]]
    k = len(b.p); grid(b, [ring_at(.1, .3, .1), [V(0, .098, 0)] * 40], enamel, closed=True, normals=np.tile([0., 1, 0], (2, 40, 1)))
    tube(b, [p + V(0, .008, 0) for p in ring_at(.46, .645, .32)], .03, enamel, 10, closed=True); solid = tris_of(b)
    for x in (-1, 1):
        for z in (-1, 1): limb(b, [(x * .41, .17, z * .185), (x * .49, .09, z * .235), (x * .5, .03, z * .25)], [.045, .032, .026], steel, 9); ball(b, (.045, .028, .045), (x * .505, .022, z * .26), steel, rings=6, sides=10)
    pipe = Look((.33, .26, .14), .3, .4, 1); tube(b, bend([(.55, .1, -.1), (.68, .16, -.1), (.68, .62, -.1), (.52, .62, -.1), (.52, .56, -.1)], .05), .016, pipe, 9); [lathe(b, [(0, .008), (.0, .03), (.02, .034), (.03, .01)], chrome, 10, "x", (.7, .5, z)) for z in (-.17, -.03)]; tube(b, [(.7, .5, -.18), (.7, .5, -.02)], .014, pipe, 8)
    tube(b, bend([(.68, .6, -.1), (.68, 1.0, -.1), (.36, 1.02, -.06)], .1), .011, pipe, 8); lathe(b, [(-.05, .018), (-.02, .02), (0, .075), (.012, .075), (.012, .001)], chrome, 18, "y", (.36, .975, -.06), turned=turn("x", math.pi))
    yel = Look((.75, .47, .02), .35, .1); m = Bag(); ball(m, (.075, .05, .1), (0, .05, 0), yel, rings=8, sides=14); ball(m, (.05, .05, .05), (0, .13, .055), yel, rings=8, sides=12); ball(m, (.03, .02, .04), (0, .085, -.095), yel, turn("x", .7), rings=6, sides=8); d = Bag(); blob(d, m, yel, .009, 3, 700)
    ball(d, (.026, .01, .03), (0, .122, .108), Look((.6, .16, .02), .4), rings=5, sides=8); [ball(d, (.008, .009, .006), (s * .026, .148, .095), black, rings=4, sides=6) for s in (-1, 1)]; b.extend(d, turn("y", .5) * 1.25, (-.33, .465, .33), rig=22)
    tube(b, [(-.1, .3, -.05), (-.3, .62, .1)], .012, Look((.2, .11, .05), .8), 7); rbox(b, (.06, .13, .045), (-.32, .66, .11), Look((.5, .43, .28), .95), .02, turn("z", .5))
    over(b, solid, -.12, .42); over(b, solid, .3, .42); return b

def flamingo():
    m, b = Bag(), Bag(); ball(m, (.082, .085, .17), (0, .42, .0), pink, turn("x", .16), rings=10, sides=16); ball(m, (.05, .04, .1), (0, .4, .16), pink, turn("x", -.35), rings=7, sides=10)
    neck = [(0, .46, -.13), (0, .53, -.19), (0, .62, -.185), (0, .69, -.13), (0, .75, -.12), (0, .775, -.165)]; limb(m, neck, [.045, .034, .028, .027, .028, .034], pink, 10); limb(m, [(0, .775, -.17), (0, .75, -.215), (0, .7, -.235)], [.032, .022, .012], pink, 8)
    fade = lambda p, n: np.where((p[..., 1] > .66)[..., None] & (p[..., 2] < -.205)[..., None], np.array((.03, .025, .025)), np.array((.66, .2, .2)) + (np.clip(n[..., 1:2], 0, 1) ** 1.5) * np.array((.02, .16, .14))); blob(b, m, pink, .0105, 3, 900, fade)
    for s in (-1, 1): ball(b, (.012, .075, .125), (s * .078, .435, .02), Look((.58, .16, .17), .55, .3), turn("x", .22), rings=6, sides=12); ball(b, (.005, .007, .007), (s * .03, .782, -.185), black, rings=4, sides=6); tube(b, [(s * .022, .37, .01), (s * .024, .02, .015)], .0062, wire, 5)
    return b
def flock():
    b = Bag(); one = flamingo(); rod = Look((.12, .05, .03), .8, .7, 1)
    for x, z, y, r, k in ((-.46, .2, 2.7, -.14, .95), (-.13, .26, -2.6, .1, 1.05), (.2, .2, 2.95, .02, .92), (.5, .25, -2.2, .16, 1.0), (-.3, -.2, .5, .08, .9), (.05, -.22, 2.9, -.1, 1.0), (.36, -.18, -.4, -.05, .95)):
        b.extend(one, turn("z", r) @ turn("y", y) * k, (x, .0, z)); rbox(b, (.05, .025, .035), (x, .035, z), Look((.5, .5, .48), .6), .005)
    for z in (-.2, .22): rbox(b, (1.2, .02, .04), (0, .015, z), rod, .005)
    return b

def closed():
    """The road's own barrier. The road is behind you, and it is closed."""
    b = Bag(); face_uv = lambda x0, x1, y0, y1, v0, v1: (lambda p, n: np.stack([np.where(n[..., 2] > .5, (p[..., 0] - x0) / (x1 - x0), .002), v0 + (v1 - v0) * np.where(n[..., 2] > .5, np.clip((p[..., 1] - y0) / (y1 - y0), 0, 1), .004)], -1))
    back = Look((.3, .295, .28), .5, .4, 1); board = Look((1, 1, 1), .5, .2, BOARD); lean = turn("x", -.06)
    t = Bag(); rbox(t, (1.12, .36, .018), (0, .5, -.012), back, .006); q = [V(-.555, .325, .0), V(.555, .325, .0), V(.555, .675, .0), V(-.555, .675, .0)]; tri = np.array([[q[0], q[1], q[2]], [q[0], q[2], q[3]]]); n = np.tile([0., 0, 1], (6, 1)).reshape(2, 3, 3); t.add(tri, n, board, face_uv(-.555, .555, .325, .675, .4, 1)(tri, n))
    rbox(t, (1.3, .2, .028), (0, .19, -.012), Look((.4, .38, .33), .7, .4), .006); q = [V(-.645, .095, .004), V(.645, .095, .004), V(.645, .285, .004), V(-.645, .285, .004)]; tri = np.array([[q[0], q[1], q[2]], [q[0], q[2], q[3]]]); t.add(tri, n, board, face_uv(-.645, .645, .095, .285, 0, .36)(tri, n))
    for x in (-.42, .42): rbox(t, (.05, .72, .03), (x, .35, -.045), dull, .006); [lathe(t, [(0, .016), (.008, .014), (.01, .001)], steel, 8, "z", (x, y, .004)) for y in (.19, .38, .62)]
    b.extend(t, lean)
    for x in (-.42, .42): tube(b, [(x, .55, -.08), (x, .02, -.42)], .014, dull, 7); rbox(b, (.06, .03, .5), (x, .015, -.2), dull, .006)
    return b

def rooster():
    """The weather vane off somebody's barn. It still turns."""
    b = Bag(); copper = Look((.14, .25, .19), .6, .5, 1); bare = Look((.3, .14, .06), .45, .5, 1)
    shape = [(-.30, .30), (-.26, .42), (-.22, .50), (-.25, .54), (-.31, .53), (-.25, .575), (-.255, .63), (-.225, .60), (-.205, .65), (-.18, .605), (-.15, .625), (-.145, .56), (-.10, .46), (-.02, .39), (.08, .38), (.14, .46), (.16, .58), (.22, .66), (.32, .67), (.40, .60), (.33, .61), (.38, .53), (.31, .55), (.35, .46), (.28, .49), (.29, .38), (.23, .31), (.14, .235), (.05, .20), (.045, .13), (.09, .125), (-.03, .125), (.0, .20), (-.12, .205), (-.23, .24)]
    for s in (-1, 1): patch(b, lambda u, v, s=s: V(s * (.012 + .03 * max(0, 1 - ((u + .02) / .26) ** 2 - ((v - .33) / .13) ** 2)), v, u), shape, copper, us=np.arange(-.3, .42, .05), vs=np.arange(.12, .7, .05), step=.05, out=lambda p, s=s: (s, 0, 0), lip=.014 if s > 0 else 0, lip_look=bare)
    tube(b, [(0, .12, -.62), (0, .12, .5)], .013, bare, 8); lathe(b, [(-.76, .001), (-.62, .06), (-.62, .001)], bare, 4, "z", (0, .12, 0)); rbox(b, (.008, .17, .2), (0, .12, .52), copper, .003); base = Bag()
    tube(base, [(0, .0, 0), (0, .13, 0)], .02, dull, 8); ball(base, (.05, .05, .05), (0, .06, 0), copper, rings=7, sides=12)
    for a in (0, 1): tube(base, [(0, .02, 0), (.32 * (1 - 2 * a), 0, .22)], .012, dull, 6); tube(base, [(0, .02, 0), (.32 * (1 - 2 * a), 0, -.22)], .012, dull, 6)
    out = Bag(); out.extend(b, turn("y", -.95) * 1.12, rig=20); return out.extend(base)

def dancer():
    """A car lot's air dancer, sewn in the driver's own paint. gear.ts bends it."""
    b = Bag(); cloth = Look((1, 1, 1), .8, 0, CLOTH, 21); n, tall = (18, 44) if light[0] == 1 else (9, 14); rows = []
    r = curve((.26, .1), (.34, .125), (1.2, .125), (1.32, .11), (1.42, .125), (1.72, .125), (1.8, .1), (1.84, .03))
    for y in np.concatenate([np.linspace(.26, 1.72, tall), np.linspace(1.75, 1.84, 5)]): rows.append([V(r(y) * math.sin(a), y, r(y) * math.cos(a)) for a in np.linspace(0, 2 * math.pi, n, endpoint=False)])
    k = len(b.p); grid(b, rows, cloth, closed=True, angle=80); p = b.p[k]; b.uv[k] = np.stack([np.clip(np.abs(p[..., 0]) / .13, 0, 1), np.clip((p[..., 1] - 1.36) / .42, 0, 1)], -1); b.a[k][..., 4] = np.where((p.mean(1)[:, 1] > 1.36) & (p.mean(1)[:, 1] < 1.79), FACE, CLOTH)[:, None] / 255
    for s in (-1, 1):
        fine = 16 if light[0] == 1 else 6; path = [(s * (.1 + .11 * i), 1.14 + (.02 * i if s > 0 else .055 * i - .008 * i * i), 0) for i in np.linspace(0, 5, fine)]; limb(b, path, list(np.linspace(.065, .048, fine)), cloth, 12 if fine > 6 else 8)
        for j in range(5): e = V(*path[-1]); block(b, (.15, .002, .02), e + V(s * .09, (j - 2) * .021, 0), cloth, turn("z", s * (j - 2) * .2))
    for j in range(9): a = 2 * math.pi * j / 9; block(b, (.022, .2, .002), V(.045 * math.cos(a), 1.92, .045 * math.sin(a)), cloth, turn("y", -a) @ turn("z", -.25))
    box = Look((.09, .085, .075), .6, .5, 1); rbox(b, (.36, .22, .34), (0, .13, 0), box, .04); lathe(b, [(0, .115), (.02, .12), (.03, .1), (.0, .09)], dull, 20, "z", (0, .13, .165))
    for y in np.linspace(.06, .2, 5): rbox(b, (.2, .008, .012), (0, y, .182), dull, .002)
    lathe(b, [(0, .13), (.045, .115), (.05, .1)], dull, 20, "y", (0, .235, 0)); rbox(b, (.5, .02, .05), (0, .01, 0), dull, .005); return b

def crate():
    """A shallow crate of bottle rockets: what is set off, and used up."""
    b = Bag(); pine = Look((.24, .15, .07), .9, .5); paper = [Look(c, .8, .1) for c in ((.45, .05, .03), (.5, .4, .24), (.04, .09, .2))]; stick = Look((.4, .28, .14), .9)
    for z in (-.17, .17): rbox(b, (.62, .16, .018), (0, .09, z), pine, .004); rbox(b, (.62, .03, .02), (0, .19, z), pine, .004)
    for x in (-.31, .31): rbox(b, (.018, .2, .34), (x, .1, 0), pine, .004)
    for i in range(14):
        x, z = -.26 + .04 * i, -.09 + .18 * ((i * 5) % 7) / 6; t = turn("z", ((i * 3) % 5 - 2) * .05) @ turn("x", ((i * 7) % 5 - 2) * .06); tube(b, [V(x, .02, z), V(x, .02, z) + t @ V(0, .42, 0)], .005, stick, 5); q = Bag(); lathe(q, [(.26, .018), (.40, .018), (.44, .002)], paper[i % 3], 9, "y"); b.extend(q, t, (x, .02, z))
    return b

every = {"cow": cow, "couch": couch, "tub": tub, "flamingos": flock, "closed": closed, "rooster": rooster, "dancer": dancer, "crate": crate}
if __name__ == "__main__":
    names = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    #  Each whole, and light for the plainest level: name-far.
    for name in names or every:
        plain = name.endswith("-far"); light[0] = .16 if plain else 1.0; kit.detail[0] = .3 if plain else 1.0
        made = every[name.removesuffix("-far")](); floor_ = Bag(); rbox(floor_, (1.4, .02, 1.2), (0, -.03, 0), dull, .002); made.join(); shade([made, floor_], .45); write(f"{here}/gear-{name}.bin", {"gear": made}, {}); print(name, "done")
