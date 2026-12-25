"""blender -b --factory-startup -P src/views/car/model/bus_top.py
The bus's raised roof, whole and light, and the paper a fall throws out of its back door."""
import os, sys
here = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, here); sys.dont_write_bytecode = True
from bus import *
from kit import BVHTree, Vector
import kit

at = (0, 1.742, 0)                   # behind the lip of the gutter, so the wall runs on into the roof
paint = Look((1, 1, 1), .4, .3, 14)
tall = .365
chalk = Look((.60, .585, .52), .85, .45)      # old white paint, against the sun
seams = (.12, 1.78)                 # where the white ends, fore and aft
z0, z1 = float(box(0, 1.74)[2]) + .004, float(box(box.all, 1.74)[2]) - .004
def ring(c):
    """The roof at one height, `c` of the box's own width: one long curve across, both ends rounded down."""
    n = 60 if kit.detail[0] == 1 else 26; u0, u1, u2, u3 = box.at[1], box.at[2], box.at[3], box.at[4]
    us = [*np.linspace(0, u0, n // 7, endpoint=False), *np.linspace(u0, u1, 6 if n > 30 else 3, endpoint=False), *np.linspace(u1, u2, n // 3, endpoint=False), *np.linspace(u2, u3, 6 if n > 30 else 3, endpoint=False), *np.linspace(u3, box.all, n // 7)]
    y = tall * (1 - c ** 2.35) ** (1 / 2.35); ahead, behind = .50 * (1 - c) ** 1.15, .30 * (1 - c) ** 1.15; out = []
    for u in us:
        p = box(u, 1.74); t = (p[2] - z0) / (z1 - z0); out.append(V(p[0] * .995 * c, y, lerp(z0 + ahead, z1 - behind, t)))
    out[0][0] = out[-1][0] = 0; return out
def sliced(p, n, z):
    """Triangles cut in two where they cross the plane at `z`: those ahead of it, those behind."""
    out = ([], []), ([], [])
    for t, m in zip(p, n):
        for side, (ps, ns) in zip((1, -1), out):
            d = (z - t[:, 2]) * side; q, w = [], []
            for i in range(3):
                j = (i + 1) % 3
                if d[i] >= 0: q.append(t[i]); w.append(m[i])
                if d[i] * d[j] < 0: k = d[i] / (d[i] - d[j]); q.append(lerp(t[i], t[j], k)); w.append(unit(lerp(m[i], m[j], k)))
            for k in range(1, len(q) - 1): ps.append([q[0], q[k], q[k + 1]]); ns.append([w[0], w[k], w[k + 1]])
    return [(np.array(a).reshape(-1, 3, 3), np.array(b).reshape(-1, 3, 3)) for a, b in out]
def top():
    b, half, bare = Bag(), Bag(), Bag(); fine = kit.detail[0] == 1; cove = .94
    rows = [ring(c) for c in ((1, .995, .975, cove, .885, .81, .70, .56, .40, .22, .0) if fine else (1, .985, cove, .74, .4, 0))]; rows.insert(0, [q - V(0, .02, 0) for q in rows[0]])
    grid(bare, rows, paint, angle=60)
    c = V(0, -.6, .8); p, n = bare.p[0], bare.n[0]; bad = ((p.mean(1) - c) * n.mean(1)).sum(1) < 0; p[bad] = p[bad][:, [0, 2, 1]]; n[bad] = -n[bad][:, [0, 2, 1]]
    #  White over the middle, as the sun-side of a bus is; the paint keeps the cove and both rounded ends.
    high = p[..., 1].min(1) > tall * (1 - cove ** 2.35) ** (1 / 2.35) - 1e-6; half.add(p[~high], n[~high], paint)
    ahead, rest = sliced(p[high], n[high], seams[0]); mid_, behind = sliced(*rest, seams[1])
    for (q, m), look in ((ahead, paint), (mid_, chalk), (behind, paint)): half.add(q, m, look)
    b.both(half)
    #  Its underside, seen once it has flown.
    foot = rows[0]; loop = [*foot, *[q * V(-1, 1, 1) for q in foot[-2:0:-1]]]; hub_ = V(0, .06, .8)
    b.add([[hub_, loop[i], loop[(i + 1) % len(loop)]] for i in range(len(loop))], np.tile([0., -1, 0], (len(loop) * 3, 1)), Look((.12, .11, .09), .9))
    #  The rest is laid on the finished shell, wherever that is.
    pts = np.concatenate(b.p).reshape(-1, 3); tree = BVHTree.FromPolygons([Vector(p) for p in pts], [(i, i + 1, i + 2) for i in range(0, len(pts), 3)], all_triangles=True)
    def under(x, z):
        hit, n, *_ = tree.ray_cast(Vector((x, 2, z)), Vector((0, -1, 0)), 4); n = V(*n); return V(*hit), n if n[1] > 0 else -n
    if fine:
        for z in (seams[0], .68, 1.24, seams[1]):
            at_ = [under(x, z) for x in .812 * np.sin(np.linspace(-math.pi / 2, math.pi / 2, 19))]; sweep(b, [q for q, _ in at_], [n for _, n in at_], [(-.026, -.006), (-.017, .011), (.017, .011), (.026, -.006)], chalk)
    #  A bead where the white meets the paint.
    for s in (-1, 1): at_ = [under(s * .806, z) for z in np.linspace(*seams, 9 if fine else 3)]; sweep(b, [q for q, _ in at_], [n for _, n in at_], [(-.012, -.005), (-.008, .009), (.008, .009), (.012, -.005)], chalk)
    q, _ = under(0, .96); y = q[1]; rbox(b, (.60, .05, .50), (0, y + .006, .96), ink, .02); rbox(b, (.52, .035, .42), (0, y + .032, .96), Look((.36, .35, .32), .5, .5), .015)
    if not fine: return b
    for x in (-.17, .17): rbox(b, (.05, .025, .08), (x, y + .042, .75), steel, .006)
    for way, look in ((-1, Look((.75, .28, .02), .3)), (1, Look((.5, .015, .01), .3))):
        for x in (-.15, 0, .15, *((-.62, .62) if way < 0 else ())):
            hit, n, *_ = tree.ray_cast(Vector((x, .15, .8 + way * 3)), Vector((0, 0, -way)), 4); z = hit.z; t = turn("x", way * .30); rbox(b, (.092, .036, .034), (x, .15, z), ink, .008, t); rbox(b, (.066, .022, .02), (x, .152, z + way * .016), look, .006, t)
    return b

#  ---- what flies out of the back: ruled sheets, a folded dart, a ball of paper, an exercise book
page = Look((.70, .69, .62), .85); rule = Look((.22, .34, .55), .85); margin = Look((.6, .12, .1), .85); cover = Look((.05, .16, .22), .7, .2)
def twofold(b, rows, look, uv=None):
    """A thin skin seen from both sides."""
    for s in (1, -1):
        t = Bag(); grid(t, rows, look, angle=70); up = t.n[0].sum() if False else (t.n[0].mean((0, 1)) @ V(0, 1, 0)); 
        if up * s < 0: t.p[0] = t.p[0][:, [0, 2, 1]]; t.n[0] = -t.n[0][:, [0, 2, 1]]; t.a[0] = t.a[0][:, [0, 2, 1]]
        b.extend(t)
def sheet():
    b = Bag(); w, l = .30, .40; dip = lambda x, z: .05 * math.cos(z * 9 + .4) + .22 * x * x + .06 * x * z
    twofold(b, [[V(x, dip(x, z), z) for x in np.linspace(-w / 2, w / 2, 4)] for z in np.linspace(-l / 2, l / 2, 7)], page)
    for s in (1, -1):
        for k in range(6):
            z = -.13 + .055 * k; t = Bag(); r = [[V(x, dip(x, z + d) + .004 * s, z + d) for x in (-.13, -.045, .045, .13 - .05 * (k % 3))] for d in (0, .007)]; grid(t, r, rule); 
            if t.n[0].mean((0, 1))[1] * s < 0: t.p[0] = t.p[0][:, [0, 2, 1]]; t.n[0] = -t.n[0][:, [0, 2, 1]]
            b.extend(t)
    return b
def dart():
    b = Bag(); nose_, keel = V(0, .0, -.22), V(0, -.06, .17)
    for s in (-1, 1):
        for a in ([nose_, V(s * .015, .0, .17), V(s * .15, .035, .17)], [nose_, keel, V(s * .015, 0, .17)]): t = np.array([a]); f = unit(np.cross(t[0, 1] - t[0, 0], t[0, 2] - t[0, 0])); b.add(t + f * .001, np.tile(f, (3, 1)), page); b.add(t[:, [0, 2, 1]] - f * .001, np.tile(-f, (3, 1)), page.but(color=(.6, .59, .53)))
    return b
def crumple():
    b = Bag(); rng = np.random.default_rng(3); ball(b, (.055, .05, .055), (0, 0, 0), page, rings=5, sides=8); b.join(); q = np.round(b.p[0].reshape(-1, 3), 4); same, back = np.unique(q, axis=0, return_inverse=True); same = same * (1 + rng.uniform(-.22, .16, (len(same), 1))); b.p[0] = same[back.reshape(-1)].reshape(-1, 3, 3); b.n[0] = facet(b.p[0], 5); return b
def book():
    b = Bag(); 
    for s in (-1, 1): rows = [[V(s * x, .085 - .03 * math.cos(x * 9) + .24 * x, z) for x in (0, .05, .1, .16)] for z in (-.12, .12)]; twofold(b, rows, page); twofold(b, [[q - V(0, .012, 0) + V(s * .006, 0, 0) for q in r] for r in rows], cover)
    return b
if __name__ == "__main__":
    for name, much in (("bus-top", 1.0), ("bus-top-far", .3)):
        kit.detail[0] = much; made = top(); floor_ = Bag(); rbox(floor_, (1.7, .02, 2.6), (0, -.03, .65), dull, .002); made.join(); shade([made, floor_], .45); write(f"{here}/{name}.bin", {"gear": made}, {}); print(name, "done")
    kit.detail[0] = 1.0; thrown = {"sheet": sheet(), "dart": dart(), "crumple": crumple(), "book": book()}
    for b in thrown.values(): b.join()
    write(f"{here}/bus-throw.bin", thrown, {})
