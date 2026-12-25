"""blender -b --factory-startup -P src/views/car/model/icecream_top.py -- [near far]
The ice cream truck's top: three scoops, a cherry and the cone they fell out of, measured from the middle of its foot
on the roof (x right, y up, the nose at -z). Each comes off by itself: rig 30 the left scoop, 31 the right, 32 the one
on top with its cherry, 33 the cone."""
import os, sys
here = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, here); sys.dont_write_bytecode = True
from parts import *
import gear, kit
from icecream import strawberry, mint, chocolate, waffle

at = 0, 1.70, 1.62
ICE = 19                                              # the stuff gear.ts gives an icy grain
red = Look((.50, .012, .012), .16)
def scoop_of(b, r, at, look, rig, seed, pale, bits, faces=1490, foot=-.50, many=20):
    """A ball pressed out of a tub: torn in bands where the scoop dragged, and a crumbled skirt pushed out round its foot."""
    look = look.but(rig=rig, code=ICE); fine = kit.detail[0] == 1; n, k = 64, 110; rng = np.random.default_rng(seed); way = unit(V(rng.normal() * .5, 1, rng.normal() * .5)); rows = []
    for i in range(n + 1):
        lat = lerp(foot - .60, math.pi / 2, i / n); row = []
        for j in range(k):
            a = 2 * math.pi * j / k; d = V(math.cos(lat) * math.cos(a), math.sin(lat), math.cos(lat) * math.sin(a))
            #  Each band overhangs the one under it, as a drag does, and none runs the whole way round.
            q = (d @ way) * 4.6 + .30 * math.sin(a * 2 + seed) + .16 * math.sin(a * 5 + seed * 2); band = q % 1; lip = smooth(0, .16, band) * (1 - .75 * band); some = .35 + .65 * smooth(-.4, .7, math.sin(a + math.floor(q) * 2.1 + seed))
            crumb = float(gear.noise(d, 2.1, seed)) * .5 + float(gear.noise(d, 4.3, seed + 2)) * .3
            row.append(d * r * (.935 + .105 * lip * some + .020 * crumb + .012 * float(gear.noise(d, .6, seed))))
        rows.append(row)
    #  Closed underneath, or the melting would take it for a sheet and drop it.
    rows[-1] = [np.mean(rows[-1], 0)] * k; rows.insert(0, [np.mean(rows[0], 0)] * k); m = Bag(); grid(m, rows, look, closed=True); outward(m, V(0, 0, 0))
    for j in range(22):
        a = (j + rng.uniform(-.4, .4)) * 2 * math.pi / 22; big = rng.uniform(.6, 1.45); up = foot + rng.uniform(-.05, .09)
        ball(m, (r * .15 * big, r * .10 * big, r * .17), (math.cos(a) * r * (.90 + .05 * big), up * r, math.sin(a) * r * (.90 + .05 * big)), look, turn("y", -a) @ turn("z", rng.uniform(-.5, .5)), rings=6, sides=10)
    tube(m, [V(math.cos(a) * r * .84, (foot - .06) * r, math.sin(a) * r * .84) for a in np.linspace(0, 6.283, 28, endpoint=False)], r * .13, look, 8, closed=True)
    def tint(p, n_): t = np.clip(.5 + .42 * gear.noise(p, 5.5, seed) + .3 * gear.noise(p, 14, seed), 0, 1)[..., None]; return np.array(look.color) * (1 - .62 * t) + np.array(pale) * .62 * t
    t = Bag(); gear.blob(t, m, look, .0095 if fine else .024, 0 if fine else 1, faces if fine else min(faces, 410), tint)
    #  What is mixed into it, half sunk.
    if fine and bits:
        c, size = bits; q = np.concatenate(t.p).reshape(-1, 3); tree = BVHTree.FromPolygons([Vector(p) for p in q], [(f, f + 1, f + 2) for f in range(0, len(q), 3)], all_triangles=True)
        for _ in range(many):
            d = unit(V(rng.normal(), abs(rng.normal()) * .7 + .05, rng.normal())); hit = tree.ray_cast(Vector(d * r * 2), Vector(-d), r * 2)[0]
            if hit is not None: block(t, (size, size * .5, size * rng.uniform(.7, 1.6)), np.array(hit), Look(c, .35, 0, 0, rig), turn("y", rng.uniform(0, 6)) @ turn("z", rng.uniform(-1, 1)))
    b.extend(t, move=at)

def outward(bag, middle):
    p, n = bag.p[-1], bag.n[-1]; bad = (n.mean(1) * (p.mean(1) - middle)).sum(1) < 0
    p[bad] = p[bad][:, [0, 2, 1]]; n[bad] = -n[bad][:, [0, 2, 1]]

def cherry_of(b, x, y, z, rig=32, rings=8, sides=14):
    ball(b, (.066, .064, .066), (x, y, z), red.but(rig=rig), rings=rings, sides=sides); tube(b, [(x, y + .055, z), (x + .01, y + .085, z + .005), (x + .045, y + .11, z + .02)], .007, Look((.10, .16, .03), .6, 0, 0, rig), 6)
pinks, greens = ((.90, .51, .38), ((.36, .02, .04), .030)), ((.54, .75, .46), ((.035, .014, .008), .034))

def top():
    b = Bag()
    scoop_of(b, .35, (-.345, .25, .20), strawberry, 30, 3, *pinks); scoop_of(b, .34, (.345, .245, .21), mint, 31, 8, *greens); scoop_of(b, .30, (.02, .525, -.07), chocolate, 32, 5, (.17, .07, .034), None); cherry_of(b, .03, .845, -.07)
    #  Stuck in between the left one and the top one, as a wafer is.
    cone_of(b, turn("x", .10) @ turn("z", .93), (-.75, .895, -.06)); return b.join()

def mine():
    """What its own driver sees over the roof: three whole scoops side by side, none higher than the wagon's luggage
    (.46 over the foot). Each stands low in its skirt, so what shows of it is round."""
    b = Bag(); foot = -.33
    scoop_of(b, .262, (-.512, .188, .16), strawberry, 30, 3, *pinks, 690, foot, 13); scoop_of(b, .262, (.512, .188, .16), mint, 31, 8, *greens, 690, foot, 13)
    scoop_of(b, .212, (.0, .168, .16), chocolate, 32, 5, (.17, .07, .034), None, 600, foot)
    c = Bag(); cherry_of(c, 0, 0, 0, 32, 6, 10); b.extend(c, .74 * turn("z", -.9), (.012, .408, .165))
    #  Thrown on, across the strawberry: whole, so that it is a cone on a phone too.
    cone_of(b, .60 * (turn('x', -.10) @ turn('z', .62)), (-.500, .440, .345), 33, (6, 8), .26); return b.join()

def thrown():
    """The four as each flies off, round its own middle. A page may have eight trucks' worth in the air: few triangles."""
    made = {}
    for name, r, look, seed, more in (("scoopLeft", .35, strawberry, 3, (*pinks, 270)), ("scoopRight", .34, mint, 8, (*greens, 270)), ("scoopTop", .30, chocolate, 5, ((.17, .07, .034), None, 170))): made[name] = Bag(); scoop_of(made[name], r, (0, 0, 0), look, 0, seed, *more)
    cherry_of(made["scoopTop"], .01, .30, 0, 0); made["cone"] = Bag(); cone_of(made["cone"], np.eye(3), (0, .40, 0), 0); return {name: bag.join() for name, bag in made.items()}

def cone_of(b, turned, at, rig=33, cut=None, wide=.205):
    fine = kit.detail[0] == 1
    #  Laid out in diamonds: their edges stand, their middles are sunk and baked darker.
    c = Bag(); look = waffle.but(rig=rig); long = .80; n, k = cut or ((13, 11) if fine else (5, 6)); point = lambda i, j, deep=0.0: (lambda f, a: V((lerp(.012, wide, f) - deep * min(1, f * 2.5)) * math.cos(a), -f * long, (lerp(.012, wide, f) - deep * min(1, f * 2.5)) * math.sin(a)))((i / n) ** .8, 2 * math.pi * (j + i / 2) / k)
    tris, dark = [], []
    for i in range(-1, n):
        for j in range(k):
            #  North, east, south and west of a diamond, cut off square at both ends.
            q = [point(max(0, i), j if i >= 0 else j + .5), point(i + 1, j), point(min(n, i + 2), j - 1 if i + 2 <= n else j - .5), point(i + 1, j - 1)]; m = point(i + 1, j - .5, .017 if fine else 0)
            for a in range(4): tris.append([q[a], q[(a + 1) % 4], m]); dark.append([0, 0, 1])
    tris = np.array(tris); face = np.cross(tris[:, 1] - tris[:, 0], tris[:, 2] - tris[:, 0]); ok = np.linalg.norm(face, axis=1) > 1e-7; tris, dark, face = tris[ok], np.array(dark, float)[ok], face[ok]
    bad = (face * (tris.mean(1) * V(1, 0, 1))).sum(1) < 0; tris[bad] = tris[bad][:, [0, 2, 1]]; dark[bad] = dark[bad][:, [0, 2, 1]]
    c.add(tris, facet(tris, 16), look); c.a[-1][..., :3] = np.sqrt(np.array(waffle.color) * (1.25 - .72 * dark[..., None]))
    lathe(c, [(-long - .012, wide - .02), (-long - .008, wide + .016), (-long + .07, wide + .006), (-long + .075, wide * .9)], look, 24, "y")
    b.extend(c, turned, at)

if __name__ == "__main__":
    for name in ("near", "far"):
        kit.detail[0] = 1.0 if name == "near" else .3; made = top(); under = Bag(); rbox(under, (1.7, .02, 2.4), (0, .078, -.75), dull, .002); under.join(); shade([made, under], .45)
        write(f"{here}/icecream-top{'' if name == 'near' else '-far'}.bin", {"gear": made}, {})
    kit.detail[0] = 1.0; made = mine(); under = Bag(); rbox(under, (1.7, .02, 2.4), (0, .078, -.75), dull, .002); under.join(); shade([made, under], .45); write(f"{here}/icecream-top-mine.bin", {"gear": made}, {})
    kit.detail[0] = .3; made = thrown(); [shade([bag], .3) for bag in made.values()]; write(f"{here}/icecream-throw.bin", made, {})
