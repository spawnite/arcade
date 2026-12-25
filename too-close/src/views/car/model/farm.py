"""The farm pickup: the pickup's cab and bed with a cream roof, plank sides, straw to the rails and
a pair of horns on its nose. The cow that rides in it is the top (gear.py, cow)."""
import pickup
from reuse import *

cream = (.6, .53, .4)
plank = [Look(c, .85, .35) for c in ((.33, .2, .1), (.27, .165, .085), (.38, .25, .14))]; post = Look((.2, .125, .065), .9, .3); horn = Look((.5, .43, .31), .4, .2); tip = Look((.05, .035, .025), .35)
galvanized = Look((.3, .31, .31), .45, .6, 1); straw = Look((.47, .29, .1), .97, 0, 13)

def build():
    was = pickup.load; pickup.load = lambda b: None
    try: meshes, extra = pickup.build()
    finally: pickup.load = was
    #  Without the roll bar, its lamps and the roof's rack, whose rails stand higher than the instrument's foot between them.
    keep = lambda c: ~((c[:, 2] > .81) & (c[:, 2] < 2.04) & (c[:, 1] > .70) & (np.abs(c[:, 0]) < .745)) & ~((c[:, 2] > .81) & (c[:, 1] > 1.085)) & ~((c[:, 1] > 1.70) & (c[:, 1] < np.where(np.abs(c[:, 0]) > .3, 1.81, 1.8025)) & (c[:, 2] > -.2) & (c[:, 2] < .66))
    parts = cut(meshes["parts"], keep); meshes["glass"] = cut(meshes["glass"], lambda c: ~((c[:, 1] > 1.72) & (c[:, 2] > .7)))
    skin = meshes["skin"]
    for p, a in zip(skin.p, skin.a):
        #  Whole triangles, so the edge follows the gutter.
        roof = (p[..., 1] > 1.602).all(1) & (p[..., 2] < .8).all(1); a[roof, :, :3] = np.sqrt(cream)
    #  A low hatch in the roof's own cream, from which the instrument rises when it is used.
    rbox(parts, (.50, .07, .46), (0, 1.766, .24), Look(cream, .6, .2), .02)
    sides(parts); bed(parts); nose_horns(parts); cans(parts)
    #  The driver's name, on a board across the tailgate: nothing stands over the cow or behind her.
    rbox(parts, (1.0, .25, .024), (0, .795, 2.108), post, .008); rbox(parts, (.93, .205, .012), (0, .795, 2.118), Look((.035, .055, .03), .6, .3), .003)
    for y in (.683, .907): rbox(parts, (1.02, .028, .034), (0, y, 2.116), plank[0], .006)
    for x in (-.496, .496): rbox(parts, (.028, .25, .034), (x, .795, 2.116), plank[2], .006)
    for x in (-.496, .496):
        for y in (.683, .907): bolt(parts, (x, y, 2.132), 0)
    q = [V(-.455, .695, 2.1255), V(.455, .695, 2.1255), V(.455, .895, 2.1255), V(-.455, .895, 2.1255)]; meshes["glass"].add([[q[0], q[1], q[2]], [q[0], q[2], q[3]]], np.tile([0., 0, 1], (6, 1)), Look((.1, .1, .1), .1, 1, 2), np.array([[[0, 0], [1, 0], [1, 1]], [[0, 0], [1, 1], [0, 1]]], float))
    return {**meshes, "parts": parts}, extra

def board(b, a, c, y, tall, thick, look, sag=0.0, ax="z", x=0.0):
    """One plank from a to c with a bow in it, its ends sawn uneven."""
    n = 5; mid, long = (a + c) / 2, (c - a)
    for k in range(n):
        t0, t1 = a + long * k / n, a + long * (k + 1) / n; m = (t0 + t1) / 2; y0 = y - sag * (1 - ((m - mid) / long * 2) ** 2)
        tilt = sag * 4 * (m - mid) / long ** 2 * 2
        size, at = ((thick, tall, long / n + .004), (x, y0, m)) if ax == "z" else ((long / n + .004, tall, thick), (m, y0, x))
        rbox(b, size, at, look, .006, turn("x", -tilt) if ax == "z" else turn("z", tilt))
def bolt(b, at, way): lathe(b, [(0, .017), (.008, .015), (.012, .001)], steel, 8, "x" if way != 0 else "z", at, turned=turn("y", math.pi) if way < 0 else None)

rows = (1.145, 1.30, 1.455)
def sides(b):
    """Planks on posts that stand in the bed's own pockets."""
    for s in (-1, 1):
        for k, z in enumerate((.95, 1.42, 1.9)):
            rbox(b, (.045, .62, .075), (s * .80, 1.255, z), post, .008); rbox(b, (.052, .02, .082), (s * .80, 1.565, z), steel, .004)
            for y in rows: bolt(b, (s * .853, y, z), s)
        for i, y in enumerate(rows): board(b, .80 + .02 * ((i * 7) % 3), 2.03 - .025 * ((i * 5) % 3), y, .118, .024, plank[(i + (s > 0)) % 3], .006, x=s * .838)
    for x in (-.52, 0, .52): rbox(b, (.075, .62, .04), (x, 1.255, .845), post, .008)
    for i, y in enumerate(rows): board(b, -.80, .80, y, .118, .024, plank[(i * 2) % 3], .005, "x", .873)
    for s in (-1, 1):
        for y in (1.2, 1.5): rbox(b, (.09, .05, .1), (s * .80, y, .87), steel, .008)
        #  A chain with nothing to hold, down along the gate's end.
        tube(b, [(s * .83, 1.44, 2.05), (s * .84, 1.2, 2.075), (s * .82, 1.06, 2.07)], .009, dull, 6)
    rope(b, (-.76, 1.55, .98), .085, 3)

def bed(b):
    """Straw up to the rails, trodden down where she lies."""
    rng = np.random.default_rng(5); zs, xs = np.linspace(.80, 2.055, 19), np.linspace(-.815, .815, 23)
    lump = lambda x, z: .93 + .10 * (abs(x) / .8) ** 3 + .05 * math.sin(x * 7 + z * 5) * math.cos(z * 9 - x * 3) + .035 * math.sin(x * 17 + 2) * math.sin(z * 19) + .05 * smoothstep_(z)
    grid(b, [[V(x, lump(x, z), z) for x in xs] for z in zs[::-1]], straw, angle=70, normals=None)
    k = len(b.p) - 1; n = b.n[k]; bad = n.mean(1)[:, 1] < 0; b.p[k][bad] = b.p[k][bad][:, [0, 2, 1]]; b.n[k][bad] = -n[bad][:, [0, 2, 1]]
    for _ in range(fewer(330, 60)):
        edge = rng.random() < .55; x = rng.uniform(-.84, .84); z = rng.uniform(1.95, 2.1) if edge else rng.uniform(.85, 2.0); a = rng.uniform(0, math.pi * 2) if not edge else rng.uniform(.6, 2.5); long = rng.uniform(.09, .2); y = lump(x, min(z, 2.05)) + .008
        q = V(x, max(y, 1.075 if z > 2.03 else 0), z); e = q + V(math.cos(a) * long, rng.uniform(-.09, .05) if edge else rng.uniform(-.01, .06), math.sin(a) * long)
        blade(b, q, e, .006, Look((.6 + rng.uniform(-.12, .08), .4 + rng.uniform(-.09, .05), .14), .95))
smoothstep_ = lambda z: smooth(1.7, 2.05, z)
def blade(b, q, e, wide, look):
    """One stalk: three thin faces."""
    d = unit(e - q); s = unit(np.cross(d, V(.3, 1, .2))); u = np.cross(s, d); r = [s * wide, (-s * .5 + u * .87) * wide, (-s * .5 - u * .87) * wide]; t, n = [], []
    for i in range(3):
        a, c = r[i], r[(i + 1) % 3]; o = unit(a + c); t += [[q + a, q + c, e + a * .5], [q + c, e + c * .5, e + a * .5]]; n += [[o] * 3] * 2
    b.add(t, n, look)

def nose_horns(b):
    """A steer's horns, wired to the hood's front edge."""
    ball(b, (.13, .07, .075), (0, 1.045, -2.02), Look((.13, .07, .04), .7, .3), rings=8, sides=14)
    for s in (-1, 1):
        way = curve((0, 0), (.35, .26), (.7, .5), (1, .60)); up = curve((0, 0), (.35, -.03), (.7, .06), (1, .24)); path = [V(s * (.09 + way(t)), 1.05 + up(t), -2.03 - .06 * math.sin(t * 3)) for t in np.linspace(0, 1, 15)]
        limb(b, path[:12], [lerp(.056, .03, k / 11) for k in range(12)], horn, 12); limb(b, path[11:], [.03, .024, .016, .005], tip, 10)
        for t in (0, 1): lathe(b, [(-.012, .061 - .004 * t), (.012, .061 - .004 * t)], post, 12, "x", (s * (.12 + .035 * t), 1.05, -2.03))
def cans(b):
    """Two milk cans on the step behind the cab, one lid gone dull."""
    prof = [(0, .001), (0, .105), (.02, .115), (.24, .115), (.27, .108), (.33, .068), (.37, .064), (.385, .082), (.405, .084), (.415, .07), (.42, .001)]
    for x, z, r in ((-.62, .99, .2), (.60, 1.0, -.4)):
        lathe(b, prof, rides(galvanized), 20, "y", (x, .98, z)); 
        for s in (-1, 1): p = turn("y", r) @ V(s * .1, 0, 0); tube(b, [V(x, 1.30, z) + p * .8, V(x, 1.31, z) + p * 1.45, V(x, 1.24, z) + p * 1.5, V(x, 1.2, z) + p * 1.15], .011, rides(steel), 6)
    

lines = pickup.lines
