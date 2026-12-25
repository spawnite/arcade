"""What stands above the little house's walls: roof, gables, porch roof, chimney. Its foot is the walls' top."""
import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); sys.dont_write_bytecode = True
import kit
from parts import *
from house import Wall, boards, frames, lit, wide, fore, aft, eave, paint, sill_wood
at = (0.0, eave, .45)
tile = Look((1, 1, 1), .85, .3, 14); shade_wood = Look((.05, .035, .025), .95); brick = Look((.3, .075, .042), .9, .4, 0, 31); mortar = Look((.33, .3, .25), .95, 0, 0, 31); clay = Look((.42, .15, .07), .8, .3, 0, 30)
rise, over = .66, .115                     # the ridge over the walls, and how far the eaves reach
z0, z1 = fore - .13, aft + .10             # the roof's two ends
peak = lambda x: rise * (1 - abs(x) / wide)
light = [1.0]

def shingles(b, o, u, v, n, long, down, courses, tabs, seed=1, thick=.016, gone=()):
    """Tiles in rows from the eave `o` up along `v`, `u` along the eave: every row lies over the one under it. The sun
    has been at each for as long as it lay there: four tones, a few crooked, one slipped, and `gone` (row, place) are missing."""
    rng = np.random.default_rng(seed); tris, ns, tone = [], [], []; high = down / courses; full = light[0] == 1
    if not full: courses, tabs = max(2, courses // 2), 1; high = down / courses
    for c in range(courses):
        edge = np.linspace(0, long, tabs + 1) + (long / tabs / 2 * (c % 2) if full else 0); edge = np.clip(np.concatenate([[0], edge]) if c % 2 and full else edge, 0, long)
        for j, (a, e) in enumerate(zip(edge, edge[1:])):
            if e - a < 1e-3 or (c, j) in gone: continue
            d = rng.uniform(-.006, .006) if full else 0; lift = thick * (1 + (rng.uniform(-.2, .35) if full else 0)); gap = .003 if full else 0; t = rng.choice((1, .84, .69, .52), p=(.34, .32, .24, .10)) * rng.uniform(.94, 1) if full else .82
            tip = rng.choice((-1, 1)) * rng.uniform(.05, .11) if full and rng.random() < .06 else (rng.normal(0, .008) if full else 0); d -= .03 if full and rng.random() < .012 else 0; mid = (a + e) / 2
            at = lambda x, y, up: o + u * (mid + (x - mid) * math.cos(tip) - (y - c * high) * math.sin(tip)) + v * (y + (x - mid) * math.sin(tip)) + n * up
            y0, y1 = c * high - .02 + d, (c + 1) * high + .01; lo0, lo1, hi0, hi1 = at(a + gap, y0, lift), at(e - gap, y0, lift), at(a + gap, y1, .002), at(e - gap, y1, .002)
            m = unit(n * high - v * lift); m = n if m @ n < 0 else m
            for tri, way, shine in (([lo0, lo1, hi1], m, (1, 1, .8)), ([lo0, hi1, hi0], m, (1, .8, .8)), ([lo0 - n * lift, lo1 - n * lift, lo1], -v, (.35, .35, .6)), ([lo0 - n * lift, lo1, lo0], -v, (.35, .6, .6))): tris.append(tri); ns.append([way] * 3); tone.append([[t * w] * 3 for w in shine])
    tris = np.array(tris); b.add(tris.copy(), np.array(ns), tile); tone = np.array(tone); turned = np.abs(b.p[-1] - tris).sum((1, 2)) > 1e-9; tone[turned] = tone[turned][:, [0, 2, 1]]; b.a[-1][..., :3] = np.sqrt(tone)

def top():
    b = Bag(); full = light[0] == 1; run = math.hypot(wide, rise); k = (wide + over) / wide; down = run * k
    for s in (-1, 1):
        foot = V(s * wide * k, rise * (1 - k), z0); v = unit(V(-s * wide, rise, 0)); n = unit(V(s * rise, wide, 0)); shingles(b, foot, V(0, 0, 1), v, n, z1 - z0, down, 11, 17, 3 + s, gone=((6, 5),) if s > 0 else ((3, 12), (8, 4)))
        #  The boards under the tiles, and the ones along the gable's edge.
        under = Bag(); q = [foot - n * .004, foot + V(0, 0, z1 - z0) - n * .004, V(0, rise, z1) - n * .004, V(0, rise, z0) - n * .004]; under.add([[q[0], q[1], q[2]], [q[0], q[2], q[3]]], np.tile(-n, (6, 1)), sill_wood); q = [p + n * .003 for p in q]; under.add([[q[0], q[1], q[2]], [q[0], q[2], q[3]]], np.tile(n, (6, 1)), shade_wood); b.extend(under)
        t = turn("z", -s * math.atan2(rise, wide))
        for z in (z0 + .012, z1 - .012): rbox(b, (down + .01, .085, .028), V(s * wide * k / 2, rise * (1 - k / 2), z) - n * .054, frames, .006, t)
        rbox(b, (.02, .07, z1 - z0 - .03), foot + V(-s * .012, -.046, (z1 - z0) / 2), frames, .005)
        # a gutter along the eave
        if full: tube(b, [foot + V(s * .014, -.034, .02), foot + V(s * .014, -.038, z1 - z0 - .02)], .02, frames, 7)
    #  The ridge: caps one over the other.
    m = 13 if full else 1
    for j in range(m):
        z = lerp(z0, z1, (j + .5) / m); w = (z1 - z0) / m
        for s in (-1, 1): block(b, (.10, .014, w + .02), V(s * .036, rise + .004 + .003 * (j % 2), z), tile, turn("z", -s * .62) @ turn("x", .05 if full else 0))
    # ---- the gables: lapped boards under the slope, a round window with the lamp on
    for wall, y in ((Wall("back", aft), 1), (Wall("front", fore), -1)):
        c = 9 if full else 4
        for j in range(c):
            a, e = rise * j / c, rise * (j + 1) / c; w0, w1 = wide * (1 - a / rise), wide * (1 - e / rise); q = [wall(-w0, a, .017), wall(w0, a, .017), wall(w1, e, .003), wall(-w1, e, .003)]
            g = np.random.default_rng((5, j, y + 1)); c1 = np.array(boards.color) * g.uniform(.82, 1.06) * (1 + g.uniform(-.03, .03) * V(1, 0, -1.6)); face = np.array([[q[0], q[1], q[2]], [q[0], q[2], q[3]]]); b.add(face.copy(), np.tile(wall.out(), (6, 1)), boards); paint(b, face, [[c1, c1, c1 * .74], [c1, c1 * .74, c1 * .74]])
            if full: b.add([[wall(-w0, a, 0), wall(w0, a, 0), q[1]], [wall(-w0, a, 0), q[1], q[0]]], np.tile(V(0, -1, 0), (6, 1)), boards)
        c = wall(0, rise * .53, 0); r = .14; m = 22 if full else 10; ring = [c + wall.out() * .021 + V(math.cos(a) * r, math.sin(a) * r, 0) for a in np.linspace(0, 2 * math.pi, m, endpoint=False)]
        disc = np.array([[c + wall.out() * .021, p, q] for p, q in zip(ring, ring[1:] + ring[:1])]); warm = lambda p: lerp(V(.64, .36, .12), V(.60, .45, .26), (p[1] - c[1]) / r / 2 + .5)
        b.add(disc.copy(), np.tile(wall.out(), (m * 3, 1)), lit); paint(b, disc, [[warm(p) for p in each] for each in disc], 1)
        for x in (-1, 1) if full else ():
            arc = [c + wall.out() * .0245 + V(x * math.cos(a) * r * .99, math.sin(a) * r * .99, 0) for a in np.linspace(-.75, 1.25, 8)]; hub_ = c + wall.out() * .0245 + V(x * r * .80, -r * .1, 0); drape = np.array([[hub_, p, q] for p, q in zip(arc, arc[1:])]); b.add(drape.copy(), np.tile(wall.out(), (len(drape) * 3, 1)), lit); paint(b, drape, [[(.24, .03, .01), (.34, .075, .028), (.29, .05, .018)]] * len(drape))
        lathe(b, [(-.01, r + .032), (.034, r + .029), (.04, r), (-.01, r - .004)] if y > 0 else [(-.04, r - .004), (-.04, r), (-.034, r + .029), (.01, r + .032)], frames, 22, "z", c + wall.out() * .012 * (y > 0))
        for size in ((r * 2, .014, .012), (.014, r * 2, .012)): rbox(b, size, c + wall.out() * .028, frames, .003)
    # ---- the porch roof, let in under the gable
    y1, y0, zz0, zz1 = .185, .062, aft, 2.16; w = .955; v = unit(V(0, y1 - y0, zz0 - zz1)); n = unit(V(0, zz1 - zz0, y1 - y0)); long = math.hypot(y1 - y0, zz1 - zz0)
    shingles(b, V(-w, y0, zz1), V(1, 0, 0), v, n, w * 2, long, 6, 14, 9, gone=((2, 10),))
    q = [V(-w, y0, zz1) - n * .004, V(w, y0, zz1) - n * .004, V(w, y1, zz0) - n * .004, V(-w, y1, zz0) - n * .004]; b.add([[q[0], q[1], q[2]], [q[0], q[2], q[3]]], np.tile(-n, (6, 1)), frames); q = [p + n * .003 for p in q]; b.add([[q[0], q[1], q[2]], [q[0], q[2], q[3]]], np.tile(n, (6, 1)), shade_wood)
    rbox(b, (w * 2 + .01, .05, .024), (0, y0 - .034, zz1 - .008), frames, .006)
    if full:
        #  Scallops cut into the board, as a careful carpenter does it.
        for x in np.linspace(-w + .034, w - .034, 28):
            c = V(x, y0 - .055, zz1 + .003); ring = [c + V(.034 * math.cos(a), .034 * math.sin(a), 0) for a in np.linspace(math.pi, 2 * math.pi, 11)]; back = V(0, 0, -.014)
            b.add([[c, p, q] for p, q in zip(ring, ring[1:])], np.tile(V(0, 0, 1), (30, 1)), frames); b.add([t for p, q in zip(ring, ring[1:]) for t in ([p, q, q + back], [p, q + back, p + back])], [n_ for p, q in zip(ring, ring[1:]) for n_ in [unit(p - c), unit(q - c), unit(q - c), unit(p - c), unit(q - c), unit(p - c)]], frames)
    for s in (-1, 1):
        c = .882; p = [V(s * c, .012, zz1 - .03), V(s * c, y0 - .004, zz1 - .03), V(s * c, y1 - .006, zz0), V(s * c, .012, zz0)]; b.add([[p[0], p[1], p[2]], [p[0], p[2], p[3]]], np.tile(V(s, 0, 0), (6, 1)), boards)
        rbox(b, (.022, .036, long - .02), V(s * (c + .006), (y0 + y1) / 2 - .026, (zz0 + zz1) / 2 - .01), frames, .004, turn("x", math.atan2(y1 - y0, zz1 - zz0)))
        b.add([[V(s * c, .012, zz0), V(s * c, y1 - .006, zz0), V(s * .5, y1 - .006, zz0)], [V(s * c, .012, zz0), V(s * .5, y1 - .006, zz0), V(s * .5, .012, zz0)]], np.tile(V(0, 0, -1), (6, 1)), boards)
    #  Behind it the porch roof runs back into the big one: a small slope of its own, so no bare end shows from the front.
    for s in (-1, 1):
        flat_y = rise * (1 - w / wide); a, m, c = V(s * w, y1, zz0), V(s * wide * (1 - y1 / rise), y1, zz0), V(s * w, flat_y, zz0 - .34); rows = 5 if full else 1; up = unit(np.cross(m - a, c - a)); up = up if up[1] > 0 else -up; face, tone = [], []
        for j in range(rows):
            k0, k1 = j / rows, min(1, (j + 1) / rows + (.03 if j < rows - 1 else 0)); q = [lerp(a, c, k0) + up * .004, lerp(m, c, k0) + up * .004, lerp(m, c, k1) + up * .016, lerp(a, c, k1) + up * .016]; g = (.84, .69, 1, .8, .9)[j]; face += [[q[0], q[1], q[2]], [q[0], q[2], q[3]]]; tone += [[(g * .8,) * 3, (g * .8,) * 3, (g,) * 3], [(g * .8,) * 3, (g,) * 3, (g,) * 3]]
        face = np.array(face); b.add(face.copy(), np.tile(up, (len(face) * 3, 1)), tile); paint(b, face, tone, 1); b.add([[a, m, c]], np.tile(-up, (3, 1)), frames)
        #  A cap over the line where the two slopes meet.
        block(b, (abs(m[0] - a[0]) + .04, .014, .10), (a + m) / 2 + V(0, .012, -.03), tile.but(color=(.8, .8, .8)), turn("x", .05))
        #  Its side stands on the wall and goes on where the porch's cheek ends.
        x = s * .882; ya = y1 - .008; yc = flat_y - .008; b.add([[V(x, ya, zz0), V(x, yc, zz0 - .34), V(x, yc, zz0)]], np.tile(V(s, 0, 0), (3, 1)), boards)
        if full: rbox(b, (.022, .036, math.hypot(ya - yc, .34) - .03), V(x + s * .006, (ya + yc) / 2 - .014, zz0 - .17), frames, .004, turn("x", -math.atan2(ya - yc, .34)))
    # ---- the chimney: rows of brick, a slab, a clay pot
    cx, cz, half, y = -.43, .95, .125, .22
    if full:
        rng = np.random.default_rng(6); high = .062; row = 0; rbox(b, (half * 2 - .02, .42, half * 2 - .02), (cx, y + .19, cz), mortar, .004)
        while y < .60:
            for f in range(4):
                t = turn("y", f * math.pi / 2)
                for a in ((-.0625, .0625) if row % 2 else (-.094, 0.031)):
                    c = V(a if row % 2 else a + (.0 if a < 0 else .0), 0, half - .03); size = (.118, high - .010, .062); size = (.056, *size[1:]) if not row % 2 and a < 0 else size; c[0] = c[0] if row % 2 else (-.094 if a < 0 else .0)
                    block(b, size, V(cx, y + high / 2, cz) + t @ c + rng.normal(0, .0015, 3), brick.but(color=tuple(np.array(brick.color) * rng.uniform(.62, 1.5) * (1 - .55 * smooth(.42, .62, y)))), t)
            y += high; row += 1
        rbox(b, (half * 2 + .07, .035, half * 2 + .07), (cx, y + .012, cz), mortar, .01)
    else: y = .592; block(b, (half * 2, .42, half * 2), (cx, y - .21, cz), brick); block(b, (half * 2 + .07, .035, half * 2 + .07), (cx, y + .012, cz), mortar)
    pot(b, cx, y + .03, cz)
    #  From here on it is measured from its own foot.
    for p in b.p: p[..., 2] -= at[2]
    return b

def pot(b, x, y, z): lathe(b, [(0, .075), (.03, .07), (.09, .058), (.1, .07), (.118, .07), (.118, .05), (.02, .045)], clay, 14 if light[0] == 1 else 7, "y", (x, y, z))

def thrown():
    """What the funnel pulls off it, each round its own middle: a shutter, a box of geraniums, the clay pot, the chimney."""
    from house import Wall, flowers, shut, low_edge, high_edge
    out = {}; tall = high_edge - low_edge + .03; w = .024; paint_of = Look((1, 1, 1), .5, .4, 14); b = Bag()
    for s in (-1, 1): block(b, (w, tall, .024), (s * (shut - w) / 2, 0, 0), paint_of); block(b, (shut - w * 2, .036, .02), (0, s * (tall - .036) / 2, 0), paint_of)
    block(b, (shut - w * 2, .03, .02), (0, 0, 0), paint_of); block(b, (shut - w * 2, tall - .04, .004), (0, 0, 0), paint_of.but(color=(.7, .7, .7)))
    for y in np.arange(-tall / 2 + .055, tall / 2 - .04, .034):
        if abs(y) > .028: block(b, (shut - w * 2, .026, .006), (0, y, 0), paint_of, turn("x", -.6))
    out["shutter"] = b; b = Bag(); kit.detail[0] = .5; flowers(b, Wall("back", -.05), (-.16, .16), .02, 0, 3, hump=False); kit.detail[0] = 1.0; out["box"] = b
    b = Bag(); pot(b, 0, -.06, 0); out["pot"] = b; b = Bag(); rng = np.random.default_rng(4); block(b, (.22, .37, .22), (0, 0, 0), mortar); block(b, (.31, .035, .31), (0, .2, 0), mortar)
    for row in range(5):
        for f in range(4):
            t = turn("y", f * math.pi / 2)
            for x, wide_ in ((.046 if row % 2 else -.046, .15),): block(b, (wide_, .06, .062), t @ V(x, 0, .094) + V(0, -.155 + row * .07, 0), brick.but(color=tuple(np.array(brick.color) * rng.uniform(.6, 1.4))), t)
    out["chimney"] = b
    for name, b in out.items():
        b.join(); b.a[0][..., 6] = 0; print(name, len(b.p[0]), "triangles"); assert len(b.p[0]) <= 300; shade([b], .2)
    return out

if __name__ == "__main__":
    here = os.path.dirname(os.path.abspath(__file__))
    for name, little in (("house-top", 1.0), ("house-top-far", .16)):
        light[0] = little; kit.detail[0] = 1.0 if little == 1 else .3; made = top().join(); under = Bag(); rbox(under, (wide * 2, .02, aft - fore), (0, -.03, (fore + aft) / 2 - at[2]), boards, .002); shade([made, under], .45); write(f"{here}/{name}.bin", {"gear": made}, {})
    light[0] = kit.detail[0] = 1.0; write(f"{here}/house-throw.bin", thrown(), {})
