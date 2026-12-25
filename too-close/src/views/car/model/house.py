"""The little house: a white cottage on the old wagon's frame, its porch and its door at the back.
What stands above its walls is house_top.py. Rigs 14 and 15 are the shutters before and behind the second window (trucks/house.ts swings them)."""
from parts import *
from instrument import instrument

boards, frames = Look((.68, .64, .55), .62, .35), Look((.76, .73, .65), .5, .3)      # the walls, and the trim round everything
planks, sill_wood = Look((.27, .165, .085), .85, .5), Look((.33, .19, .09), .8, .4)
lit = Look((1, .80, .50), .3, 0, 20); curtain = Look((.62, .16, .11), .95); lace = Look((.72, .68, .58), .95)
brass = Look((.55, .33, .07), .35, .3, 1); leaf = Look((.05, .13, .025), .9); gown = body.but(rig=0)
petals = [Look(c, .8) for c in ((.72, .04, .03), (.85, .5, .03), (.8, .72, .62))]
#  The walls: half the width, the front, the back, where they begin and end, and the front door's two edges.
wide, fore, aft, foot, eave = .855, -.69, 1.60, 1.04, 1.735
hung = (-.64, .56)
#  Its side windows by the middle, half the width; how wide a shutter is.
panes = ((-.05, .235), (1.03, .2)); shut = .165; low_edge, high_edge = 1.19, 1.585; screen = 1.625

class Wall:
    """A flat wall: `s` along it, `y` up, `o` out of it."""
    def __init__(self, way, at): self.way, self.at = way, at
    def __call__(self, s, y, o=0.0): return {"side": lambda: V(self.at + o, y, s), "back": lambda: V(s, y, self.at + o), "front": lambda: V(s, y, self.at - o)}[self.way]()
    def out(self): return {"side": V(1, 0, 0), "back": V(0, 0, 1), "front": V(0, 0, -1)}[self.way]
    def box(self, bag, s, y, o, look, r=.008, t=None):
        """A board between two places each along, up and out."""
        size = (s[1] - s[0], y[1] - y[0], o[1] - o[0]); size = (size[2], size[1], size[0]) if self.way == "side" else size
        rbox(bag, size, self(sum(s) / 2, sum(y) / 2, sum(o) / 2), look, r, t)
side, back, front = Wall("side", wide), Wall("back", aft), Wall("front", fore)

def low_uv(p, n):
    """The sheet's side ends at 1.75."""
    q = p.copy(); q[..., 1] = np.minimum(q[..., 1], 1.72); return spread(q, n)
def seams(way, k, s):
    """Where the boards of one row meet."""
    rng = np.random.default_rng((41, "side back front".split().index(way), k)); return [v for v in rng.uniform(s[0] + .12, s[1] - .12, 2 if s[1] - s[0] > 1.2 else 1)]
rows_of = lambda y, course=.076: max(1, round((y[1] - y[0]) / course))
def siding(bag, wall, s, y, holes=(), look=boards, step=.3, whole=None):
    """Lapped boards, each a little proud of the one over it, cut round the holes (s0, s1, y0, y1).
    No two are the same white; one or two were replaced and never painted, and a few hang a little crooked."""
    whole = whole or s; n = rows_of(y); high = (y[1] - y[0]) / n; tris, ns, tone, rub = [], [], [], []
    def quad(a, b, c, d, way, lo, hi, w): tris.extend([[a, b, c], [a, c, d]]); ns.extend([[way] * 3] * 2); tone.extend([[lo, lo, hi], [lo, hi, hi]]); rub.extend([[w[0], w[0], w[1]], [w[0], w[1], w[1]]])
    lean = unit(wall.out() * high + V(0, .019, 0)); base = np.array(look.color)
    for k in range(n):
        y0 = y[0] + k * high; y1 = y0 + high; ends = [whole[0], *sorted(seams(wall.way, k, whole)), whole[1]]
        for j, (e0, e1) in enumerate(zip(ends, ends[1:])):
            rng = np.random.default_rng((7, len(wall.way), k, j)); new = rng.random() < .045; tip = rng.choice((-1, 1)) * .009 if rng.random() < .1 else rng.normal(0, .0012)
            c = np.array((.40, .29, .165)) * rng.uniform(.8, 1.1) if new else base * rng.uniform(.72, 1.08) * (1 + rng.uniform(-.045, .045) * V(1, 0, -1.6))
            soil = (.55, .32, .16, .06, 0)[min(k, 4)] * rng.uniform(.6, 1.2); lo = lerp(c, V(.27, .2, .13), soil); hi = lerp(c, V(.27, .2, .13), soil * .5) * .74
            o = lambda v: .022 - .019 * (v - y0) / high; drop = lambda u: tip * (2 * (u - e0) / (e1 - e0) - 1)
            cuts = sorted({y0, y1, *[h for hole in holes for h in hole[2:] if y0 < h < y1]}); a0, a1 = max(e0, s[0]), min(e1, s[1])
            if a1 - a0 < 1e-3: continue
            for a, b in zip(cuts, cuts[1:]):
                free = [(a0 + (.0012 if a0 == e0 else 0), a1 - (.0012 if a1 == e1 else 0))]
                for h in holes:
                    if h[2] < (a + b) / 2 < h[3]: free = [q for f in free for q in ((f[0], min(f[1], h[0])), (max(f[0], h[1]), f[1])) if q[1] - q[0] > 1e-4]
                for f in free:
                    m = max(1, round((f[1] - f[0]) / step)); at = np.linspace(f[0], f[1], m + 1)
                    for u, v in zip(at, at[1:]):
                        du, dv = (drop(u), drop(v)) if a == y0 else (0, 0); ka, kb = (a - y0) / high, (b - y0) / high; ca, cb = lerp(lo, hi, ka ** 2), lerp(lo, hi, kb ** 2); w = (look.wear + (.3 if k < 2 else 0) + (.12 if a == y0 else 0), look.wear * .5)
                        quad(wall(u, a + du, o(a)), wall(v, a + dv, o(a)), wall(v, b, o(b)), wall(u, b, o(b)), lean, ca, cb, w)
                        if a == y0: quad(wall(u, a + du, 0), wall(v, a + dv, 0), wall(v, a + dv, o(a)), wall(u, a + du, o(a)), V(0, -1, 0), lo * .5, lo * .8, w)
    tris, ns = np.array(tris), np.array(ns); bag.add(tris.copy(), ns.copy(), look, low_uv(tris, ns), np.array(rub)); paint(bag, tris, tone)
def paint(bag, tris, tone, most=.9):
    """Gives the triangles just added a color at each corner."""
    tone = np.array(tone, float); turned = np.abs(bag.p[-1] - tris).sum((1, 2)) > 1e-9; tone[turned] = tone[turned][:, [0, 2, 1]]; bag.a[-1][..., :3] = np.sqrt(np.clip(tone, 0, most))
def cloth_at(bag, wall, s, y, o, look, folds=3, deep=.012):
    """A curtain, hung in folds."""
    m = fewer(folds * 6, folds * 2); at = np.linspace(0, 1, m + 1); rows = [[wall(lerp(s[0], s[1], t), v, o + deep * math.sin(t * folds * 2 * math.pi)) for t in at] for v in y]
    k = len(bag.p); grid(bag, rows, look, angle=80); facing(bag, k, wall.out())
def facing(bag, k, way):
    p, n = bag.p[k], bag.n[k]; bad = (n.mean(1) @ way) < 0; p[bad] = p[bad][:, [0, 2, 1]]; bag.a[k][bad] = bag.a[k][bad][:, [0, 2, 1]]; bag.uv[k][bad] = bag.uv[k][bad][:, [0, 2, 1]]; n[bad] = -n[bad][:, [0, 2, 1]]
def flat(bag, wall, s, y, o, look, uv=None):
    q = [wall(s[0], y[0], o), wall(s[1], y[0], o), wall(s[1], y[1], o), wall(s[0], y[1], o)]; bag.add([[q[0], q[1], q[2]], [q[0], q[2], q[3]]], np.tile(wall.out(), (6, 1)), look, uv)

red = [V(.20, .024, .008), V(.30, .048, .016), V(.32, .07, .026)]
def glowing(bag, wall, s, y, o, look, c=(V(.62, .33, .10), V(.66, .43, .19), V(.56, .42, .25))):
    """Lamplight behind a pane: pale at the ceiling, deep and warm by the floor."""
    at = [y[0], lerp(*y, .45), y[1]]; tris, tone = [], []
    for a, b, lo, hi in zip(at, at[1:], c, c[1:]): q = [wall(s[0], a, o), wall(s[1], a, o), wall(s[1], b, o), wall(s[0], b, o)]; tris += [[q[0], q[1], q[2]], [q[0], q[2], q[3]]]; tone += [[lo, lo, hi], [lo, hi, hi]]
    tris = np.array(tris); bag.add(tris.copy(), np.tile(wall.out(), (12, 1)), look); paint(bag, tris, tone, 1)
def furnish(bag, wall, s, y, o, hang, kind):
    """What stands before the lamp in there: a dresser, a table lamp, a picture."""
    w, h = s[1] - s[0], y[1] - y[0]; wood = hang(Look((.10, .045, .018), .8)); u = lambda k: lerp(*s, k); v = lambda k: lerp(*y, k); piece = lambda a, b, c, d, look, z=0: bag_block(bag, wall, (u(a), u(b)), (v(c), v(d)), (o + z, o + z + .008), look)
    if kind == round(panes[1][0] * 100): piece(.0, 1, .0, .13, wood); piece(.30, .44, .60, .80, wood); piece(.32, .42, .63, .77, hang(Look((.35, .30, .18), .8)), .003); return
    piece(.0, 1, .0, .22, wood); piece(.62, .66, .22, .42, wood); piece(.57, .71, .22, .25, wood); shade_ = hang(Look((.95, .50, .16), .9, 0, 20)); q = [wall(u(.52), v(.40), o + .006), wall(u(.76), v(.40), o + .006), wall(u(.70), v(.58), o + .006), wall(u(.58), v(.58), o + .006)]; bag.add([[q[0], q[1], q[2]], [q[0], q[2], q[3]]], np.tile(wall.out(), (6, 1)), shade_)
    piece(.25, .41, .62, .80, wood); piece(.275, .385, .65, .77, hang(Look((.34, .30, .20), .8)), .003)
def bag_block(bag, wall, s, y, o, look):
    size = (s[1] - s[0], y[1] - y[0], o[1] - o[0]); block(bag, size[::-1] if wall.way == "side" else size, wall(sum(s) / 2, sum(y) / 2, sum(o) / 2), look)

def window(bag, wall, mid, half, y=(low_edge, high_edge), hang=lambda look: look, is_lit=True, bars=(1, 1), casing=.042):
    """A sash window: its casing, a sill, its bars, and behind it a lamp and curtains."""
    s, trimmed = (mid - half, mid + half), hang(frames)
    for a, b in ((s[0] - casing, s[0]), (s[1], s[1] + casing)): wall.box(bag, (a, b), (y[0] - .01, y[1] + .008), (-.07, .036), trimmed)
    wall.box(bag, (s[0] - casing - .012, s[1] + casing + .012), (y[1], y[1] + .044), (-.07, .046), trimmed); wall.box(bag, (s[0] - casing - .022, s[1] + casing + .022), (y[1] + .044, y[1] + .056), (-.01, .062), trimmed, .004); wall.box(bag, (s[0] - casing - .02, s[1] + casing + .02), (y[0] - .034, y[0]), (-.07, .068), trimmed, .01)
    for k in range(bars[0]): c = lerp(s[0], s[1], (k + 1) / (bars[0] + 1)); wall.box(bag, (c - .008, c + .008), y, (-.012, .012), trimmed, .003)
    for k in range(bars[1]): c = lerp(y[0], y[1], (k + 1) / (bars[1] + 1)); wall.box(bag, s, (c - .010, c + .010), (-.012, .016), trimmed, .003)
    if not is_lit: return
    glowing(bag, wall, s, y, -.072, hang(lit)); w = 2 * half; furnish(bag, wall, s, y, -.062, hang, round(mid * 100))
    for a, b in ((s[0], s[0] + w * .2), (s[1] - w * .2, s[1])): cloth_at(bag, wall, (a, b), (y[0], y[1]), -.036, hang(curtain), 2, .009)
    cloth_at(bag, wall, s, (y[1] - .06, y[1]), -.026, hang(lace), 5, .006)
def sheet(bag, xs, ys, z, look, wear=None):
    """A flat piece that looks back, with a corner at every x and y given."""
    grid(bag, [[V(x, y, z) for x in xs] for y in ys], look, normals=np.tile(V(0, 0, 1), (len(ys), len(xs), 1)), uv=low_uv, wear=None if wear is None else [[wear(x, y) for x in xs] for y in ys])
def shutter(bag, wall, s, y, look):
    """Two rails, two posts, and slats between them, in the driver's paint."""
    k = len(bag.p); w = .024
    for a, b in ((s[0], s[0] + w), (s[1] - w, s[1])): wall.box(bag, (a, b), y, (.022, .044), look, .005)
    for a, b in ((y[0], y[0] + .035), (y[1] - .035, y[1]), (sum(y) / 2 - .015, sum(y) / 2 + .015)): wall.box(bag, (s[0] + w, s[1] - w), (a, b), (.024, .042), look, .004)
    flat(bag, wall, s, y, .026, look)
    for v in np.arange(y[0] + .052, y[1] - .04, .026 if detail[0] == 1 else .06):
        if abs(v - sum(y) / 2) > .025: a = wall((s[0] + s[1]) / 2, v, .033); block(bag, (.006, .022, s[1] - s[0] - 2 * w), a, look, turn("z", -.5)) if wall.way == "side" else None
    #  Paint wears first at the edges.
    for p, n, uv, a in zip(bag.p[k:], bag.n[k:], bag.uv[k:], bag.a[k:]): uv[:] = low_uv(p, n); a[..., 5] = .45
    #  Seen from behind too, once it swings.
    b = Bag(); b.add([[wall(s[0], y[0], .024), wall(s[1], y[0], .024), wall(s[1], y[1], .024)], [wall(s[0], y[0], .024), wall(s[1], y[1], .024), wall(s[0], y[1], .024)]], np.tile(-wall.out(), (6, 1)), look, None); b.uv[0][:] = low_uv(b.p[0], b.n[0]); bag.extend(b)
def flowers(bag, wall, s, y, o, seed, hump=None):
    """A box of geraniums, never quite even: leaves on every side, a few hanging over the edge, the heads above."""
    rng = np.random.default_rng(seed); wall.box(bag, s, (y - .10, y), (o, o + .1), sill_wood, .008); wall.box(bag, (s[0] - .008, s[1] + .008), (y - .022, y - .004), (o - .006, o + .108), sill_wood, .004)
    wall.box(bag, (s[0] + .006, s[1] - .006), (y - .01, y + .004), (o + .006, o + .094), Look((.03, .02, .012), .98), .002)
    n = max(3, round((s[1] - s[0]) / .058)); full = detail[0] == 1; tris, ns, tone = [], [], []
    if (not full) if hump is None else hump:
        #  Far off, and on a phone: an uneven bank of leaves and six heads, big enough that no thinning takes them away.
        at = np.linspace(s[0] - .004, s[1] + .004, 8); high = y + .026 + .022 * (np.arange(8) % 2) + .026 * rng.random(8); rows = [[wall(u, v, d) for u, v in zip(at, line)] for d, line in ((o + .114, y - .004 - .03 * rng.random(8)), (o + .088, high), (o + .02, high + .012 * rng.random(8)), (o, np.full(8, y - .004)))]
        m = Bag(); grid(m, rows, leaf, angle=20); facing(m, 0, wall.out() + V(0, 1, 0)); g = np.array(leaf.color); paint(m, m.p[0], [[g * (.75 + 1.7 * min(1, max(0, (c[1] - y) / .07)) + .5 * math.sin(c @ V(97, 41, 89))) for c in t] for t in m.p[0]]); bag.extend(m)
        for j, way in ((0, -1), (-1, 1)): q = [line[j] for line in rows]; bag.add([[q[0], q[1], q[2]], [q[0], q[2], q[3]]], np.tile(way * (wall(1, 0) - wall(0, 0)), (6, 1)), leaf.but(color=tuple(np.array(leaf.color) * 1.3)))
        #  The phone's thinning merges what is smooth and drops small loose pieces: each head has hard facets and stands on a corner of the leaves.
        for j, row, c, r in ((0, 1, 0, .036), (1, 2, 1, .031), (3, 1, 2, .030), (4, 2, 0, .037), (6, 1, 1, .034), (7, 2, 0, .032)):
            m = Bag(); ball(m, (r, r * .84, r), rows[row][j] + V(0, r * .84, 0), Look(((.60, .025, .03), (.86, .11, .04), (.88, .55, .04))[c], .8), rings=3, sides=6); m.n[0] = facet(m.p[0], 1); bag.extend(m)
        return
    for k in range(n):
        at = lerp(s[0], s[1], (k + .5) / n) + rng.normal(0, .006); tall = .045 + .03 * rng.random(); root = wall(at, y - .004, o + .05)
        for j in range(9 if full else 4):
            a = j * 2.4 + rng.random(); hang = j == 0 and k % 2 == 0; way = V(math.cos(a), 0, math.sin(a)); out = max(0, way @ wall.out()); reach = .038 + .016 * rng.random() + (.03 * out if hang else 0)
            c = root + way * reach + V(0, (-.028 * out if hang else tall * rng.uniform(.4, .95)), 0); up = unit(way * rng.uniform(.3, .9) + V(0, 1, 0)); side_way = unit(np.cross(up, way)); on_way = np.cross(side_way, up); r = .021 + .009 * rng.random()
            q = [c - on_way * r, c + side_way * r * .95, c + on_way * r * .9 + up * -.006, c - side_way * r * .95]; g = np.array(leaf.color) * rng.uniform(.8, 2.1) * V(rng.uniform(.8, 1.7), 1, 1)
            for tri in ([q[0], q[1], q[2]], [q[0], q[2], q[3]]): tris += [tri, tri[::-1]]; ns += [[up] * 3, [-up] * 3]; tone += [[g * .7, g, g * 1.2]] * 2
        for j in range(3 if full else 1):
            c = petals[rng.choice(3, p=(.78, .08, .14))]; ball(bag, (.0185, .014, .0185), root + V(0, tall + rng.uniform(.004, .03), 0) + wall(at + rng.uniform(-.03, .03), 0, o) - wall(at, 0, o) + wall.out() * rng.uniform(-.03, .05), c.but(color=tuple(np.array(c.color) * rng.uniform(.65, 1.1))), rings=3, sides=6)
    tris = np.array(tris); bag.add(tris.copy(), np.array(ns), leaf); paint(bag, tris, tone)
def cat(bag, wall, s, y, o):
    """Sits in the lamp's light and looks out."""
    fur = Look((.022, .018, .015), .95); ball(bag, (.012, .055, .042) if wall.way == "side" else (.042, .055, .012), wall(s, y + .05, o), fur, rings=6, sides=10); ball(bag, (.012, .027, .029) if wall.way == "side" else (.029, .027, .012), wall(s + .012, y + .118, o + .004), fur, rings=5, sides=10)
    for d in (-.017, .017): a = [wall(s + .012 + d - .011, y + .134, o + .004), wall(s + .012 + d + .011, y + .134, o + .004), wall(s + .012 + d * 1.25, y + .162, o + .004)]; bag.add([a], np.tile(wall.out(), (3, 1)), fur)
    tube(bag, [wall(s - .035, y + .012, o + .006), wall(s - .062, y + .014, o + .008), wall(s - .078, y + .035, o + .008), wall(s - .07, y + .055, o + .008)], .007, fur, 5)

def build():
    skin, parts, glass = Bag(), Bag(), Bag(); hs, hp, hg = Bag(), Bag(), Bag()
    # ---- the old wagon under it: hood, wings, tail
    belt = 1.045; fold = .045
    width = curve((.38, .845), (.55, .885), (.74, .9), (.9, .893), (1.0, .872), (1.08, .862))
    top = curve((-2.2, .985), (-2.0, 1.0), (-1.4, 1.035), (-.7, 1.055), (.6, 1.06), (2.2, 1.06))
    low = Shell(curve((.4, -2.0), (.6, -2.03), (.9, -2.03), (1.05, -2.0)), curve((.4, 2.03), (.6, 2.06), (.9, 2.06), (1.08, 2.045)), width, .75, r=.085, swell=(.035, .025))
    arches = [arch_line(low, z, .47, .455, low=.5) for z in axle]
    mouth = [(0, .925), (low.nose(.745, .925), .925), (low.nose(.745, .655), .655), (0, .655)]
    door = [(low.side(z, y), y) for z, y in ((hung[0], .625), (hung[0], 1.03), (hung[1], 1.03), (hung[1], .625))]
    patch(hs, low, walls(low, lambda u: .58 if low.side(axle[0], .6) < u < low.side(axle[1], .6) else .5, rim(low, top, fold), [("nose", mouth)], arches), body, us=low.columns(), vs=[.47, .53, .59, .65, .71, .77, .83, .88, .92, .96, 1.0], step=.05, lip=.035, parts=[(door, swings(frontdoor))], uv=spread, wear=rusty, keep=off)
    cap(hs, low, top, fold, .022, body, 0, 0, panel=[(-9, -.52, bonnet)], door=hung, raised=hood, creases=(.31, .62)); doorway(hp, low, door)
    scoop(hs, hp, deck(top, .022), 0, .2, -1.34, -.9, .07, 2)
    for a in arches: flare(hp, low, a, trim, .072, .055)
    for z in axle: well(hp, z=z, reach=.5, rise=.485)
    tube(hp, bend([(.78, .43, -.72), (.92, .385, -.64), (.92, .385, .6), (.78, .43, .68)], .08), .028, trim, 12)
    #  Under the flank the truck's own frame: a steel beam a side, its cross beams' ends, straps over them.
    rust = Look((.13, .085, .055), .8, .75, 1); rbox(hp, (.016, .10, 1.72), (.80, .515, -.02), rust, .004)
    for v in (.462, .568): rbox(hp, (.085, .014, 1.72), (.805, v, -.02), rust, .004)
    for z in (-.62, -.02, .58):
        rbox(hp, (.36, .075, .085), (.66, .43, z), dull, .008); rbox(hp, (.012, .125, .06), (.852, .51, z), steel, .003)
        for v in (.475, .545): lathe(hp, [(.858, .012), (.868, .011), (.870, .001)], steel, 6, "x", (0, v, z))
    handle(hp, low, .42, hung=swings); mirror(hp, .985, 1.13, -.60)
    for z in axle: rbox(hp, (.24, .3, .014), (.87, .36, z + .525), rubber, .005, turn("x", -.06))
    # ---- its nose
    rbox(hp, (.80, .33, .03), (.38, .79, -1.9), black, .008); rbox(hp, (.05, .27, .05), (.42, .79, -2.02), trim, .012)
    for y in (.69, .735, .78, .825, .87): rbox(hp, (.47, .014, .045), (.215, y, -2.03), chrome, .005, turn("x", .35))
    rbox(hp, (.03, .25, .03), (.0, .79, -2.05), trim, .008)
    for bx, by, bw, bh in ((.59, .905, .3, .025), (.59, .675, .3, .025), (.455, .79, .025, .25), (.725, .79, .025, .25)): rbox(hp, (bw, bh, .04), (bx, by, -2.03), chrome, .008)
    rbox(hp, (.29, .25, .012), (.59, .79, -1.93), black, .004); lamp(hp, hg, .59, .79, -2.03, .098, .075)
    turnlamp = [(low.at[1] + .0, .715), (low.at[1] + .0, .87), (low.at[2] + .03, .87), (low.at[2] + .03, .715)]
    patch(hp, low, fillet(turnlamp, .02), amber, us=np.linspace(low.at[1], low.at[2], 5), vs=[.75, .83], step=.05, offset=.012, lip=.02, lip_look=trim, uv=local(.7, .9, .715, .87))
    bumper(hp, -2.15, -1, -1.94, 1); bumper(hp, 2.16, 1, 1.92, 2); hooks(hp, .5, (-2.17, -1), (2.18, 1))
    # ---- its tail: lamps round the corner, the plate, the name on a board
    lens = [(low.tail(.665, .7), .70), (low.tail(.665, .975), .975), (low.at[3] - .1, .975), (low.at[3] - .1, .70)]
    patch(hp, low, fillet(lens, .02), tail, us=np.linspace(low.at[3] - .08, low.all - .7, 12), vs=np.linspace(.73, .95, 5), step=.05, offset=.016, lip=.03, lip_look=trim, uv=lambda p, n: np.stack([np.clip((p[..., 0] - .66) / .25, 0, 1), (p[..., 1] - .7) / .275], -1))
    q, n = on(low, dense(fillet(lens, .02), .05)); sweep(hp, q + n * .008, n, [(-.01, -.01), (-.01, .012), (.006, .013), (.008, -.01)], trim, closed=True)
    # ---- the walls
    cut = lambda mid, half: (mid - half, mid + half, low_edge, high_edge); (a_mid, a_half), (b_mid, b_half) = panes; y = (foot + .05, eave)
    siding(hs, side, (fore, hung[0]), y, whole=(fore, aft)); siding(hs, side, hung, y, [cut(a_mid, a_half)], swings(boards), whole=(fore, aft)); siding(hs, side, (hung[1], aft), y, [cut(b_mid, b_half)], whole=(fore, aft))
    siding(hs, back, (0, wide), (1.09, eave), [(-.01, .2, 1.0, 1.62), (.55 - .15, .55 + .15, 1.235, 1.585)])
    siding(hs, front, (0, wide), y, [(-.01, .69, 1.135, screen)])
    #  A board where walls meet the truck, one up each corner, one under the eaves.
    for s, h in (((fore - .02, hung[0]), frames), (hung, swings(frames)), ((hung[1], aft + .02), frames)): side.box(hp, s, (foot + .034, foot + .064), (-.01, .046), h, .006); side.box(hp, s, (eave - .085, eave - .032), (-.01, .030), h, .006)
    beam = Look((.24, .15, .08), .9, .4)
    for s, h in (((fore - .03, hung[0] - .003), beam), ((hung[0] + .003, hung[1] - .003), swings(beam)), ((hung[1] + .003, aft + .01), beam)): side.box(hp, s, (foot - .052, foot + .036), (-.02, .056), h, .01)
    for z, h in ((-.40, swings(steel)), (.35, swings(steel)), (.72, steel), (1.45, steel)): lathe(hp, [(wide + .054, .017), (wide + .063, .016), (wide + .066, .001)], h, 8, "x", (0, foot - .008, z))
    front.box(hp, (0, wide + .04), (foot - .03, foot + .036), (-.02, .05), beam, .01); front.box(hp, (0, wide + .03), (foot + .034, foot + .064), (-.01, .042), frames, .006); front.box(hp, (0, wide + .01), (eave - .05, eave), (-.01, .030), frames, .006); back.box(hp, (0, wide + .01), (eave - .05, eave), (-.01, .030), frames, .006)
    for z, w in ((fore + .028, front), (aft - .028, back)): rbox(hp, (.082, eave - foot - .095, .082), (wide - .008, (foot + .005 + eave) / 2, z), frames, .009)
    side.box(hp, (hung[1] - .034, hung[1] - .004), (foot + .05, eave - .05), (0, .024), swings(frames), .005); side.box(hp, (hung[1] + .004, hung[1] + .034), (foot + .05, eave - .05), (0, .024), frames, .005)
    #  Two windows a side: the driver's is glass, the one behind it has the lamp on.
    window(hp, side, a_mid, a_half, hang=swings, is_lit=False, bars=(0, 0)); window(hp, side, b_mid, b_half)
    l = [(a_mid - a_half, low_edge), (a_mid - a_half, high_edge), (a_mid + a_half, high_edge), (a_mid + a_half, low_edge)]
    pane = lambda bag, surf, loop, code, out, rig=0: patch(bag, surf, loop, Look((1, 1, 1), .06, 0, code, rig), us=np.arange(-.9, 1.3, .16), vs=[1.3, 1.45], step=.08, out=lambda p: out, uv=low_uv, wear=lambda u, v, p: min(1, away([(u, v)], loop)[0] / .16))
    pane(hg, lambda s, v: side(s, v, -.012), l, 1, (1, 0, 0), 9)
    for v in (.4, .72): s = lerp(a_mid - a_half, a_mid + a_half, 0); cloth_at(hp, side, (a_mid + a_half * .66, a_mid + a_half), (low_edge, high_edge), -.03, swings(curtain), 2, .008) if v == .4 else None
    #  The driver's shutters go with the door. The two behind it swing at the window's edge, and one hangs by its upper hinge.
    loose = Bag()
    for mid, half, rigs in ((a_mid, a_half, (9, 9)), (b_mid, b_half, (14, 15))):
        for sign, rig in zip((-1, 1), rigs): e = mid + sign * (half + .05); shutter(loose if rig == 15 else hs, side, (min(e, e + sign * shut), max(e, e + sign * shut)), (low_edge - .012, high_edge + .02), gown.but(rig=rig))
    flowers(hp, side, (b_mid - .2, b_mid + .2), low_edge - .035, .02, 5)
    for z in (b_mid - .14, b_mid + .14): rbox(hp, (.03, .05, .02), (wide + .035, low_edge - .13, z), black, .004)
    #  A gutter and its pipe down the rear corner.
    tube(hp, [(wide + .108, eave - .13, aft - .10), (wide + .10, eave - .17, aft - .10), (wide + .044, eave - .235, aft - .09), (wide + .04, foot + .08, aft - .09), (wide + .075, foot + .04, aft - .09)], .017, frames, 8)
    for v in (1.18, 1.44): rbox(hp, (.03, .014, .055), (wide + .033, v, aft - .09), frames, .003)
    # ---- the porch
    window(hp, back, .55, .15, (1.235, 1.585))
    for a, b in (((.2, .245), (1.075, 1.64)), ((0, .262), (1.62, 1.665))): back.box(hp, a, b, (-.05, .038), frames)
    back.box(hp, (0, .275), (1.665, 1.678), (-.01, .056), frames, .004)
    for k in range(8): x = .0 + (k + .5) * .1115; block(hp, (.107, .034, .60 + .012 * math.sin(k * 2.3)), (x, 1.077, 1.878 + .006 * math.sin(k * 5.1)), planks.but(color=tuple(np.array(planks.color) * (1 + .16 * math.sin(k * 3.7)))))
    rbox(hp, (.90, .05, .03), (.45, 1.05, 2.145), frames, .006)
    for x in (.40, .60): rbox(hp, (.045, .17, .022), (x, .945, 2.07), Look((.24, .15, .08), .9, .4), .005); limb(hp, [(x, .885, 2.085), (x, .945, 2.10), (x, 1.03, 2.152)], [.017, .017, .017], Look((.24, .15, .08), .9, .4), 5); block(hp, (.045, .03, .11), (x, 1.045, 2.105), Look((.24, .15, .08), .9, .4))
    post = lambda x, z, y0, y1, r=.034: (rbox(hp, (r * 2.3, .10, r * 2.3), (x, y0 + .05, z), frames, .008), lathe(hp, [(y0 + .1, r * .62), (y0 + .115, r * .95), (y0 + .13, r * .62), (y0 + .2, r * .82), (y1 - .16, r * .62), (y1 - .125, r * .95), (y1 - .11, r * .62), (y1 - .09, r * .7)], frames, 12, "y", (x, 0, z)), rbox(hp, (r * 2.3, .1, r * 2.3), (x, y1 - .05, z), frames, .008))
    post(.835, 2.10, 1.09, 1.715, .037); post(.30, 2.10, 1.09, 1.715, .029)
    rbox(hp, (.52, .03, .052), (.555, 1.345, 2.10), frames, .01); rbox(hp, (.52, .024, .034), (.555, 1.145, 2.10), frames, .006)
    for x in np.linspace(.36, .75, 6): rbox(hp, (.02, .19, .02), (x, 1.245, 2.10), frames, .003)
    rbox(hp, (.03, .03, .47), (.845, 1.345, 1.865), frames, .008); rbox(hp, (.03, .024, .47), (.845, 1.145, 1.865), frames, .006)
    for z in np.linspace(1.70, 2.0, 4): rbox(hp, (.02, .19, .02), (.845, 1.245, z), frames, .003)
    rbox(hp, (.9, .056, .07), (.45, 1.738, 2.10), frames, .008); rbox(hp, (.06, .056, .5), (.845, 1.738, 1.85), frames, .008)
    limb(hp, [(.80, 1.60, 2.10), (.775, 1.675, 2.10), (.71, 1.71, 2.10)], [.014, .014, .014], frames, 6); limb(hp, [(.835, 1.60, 2.07), (.835, 1.675, 2.045), (.835, 1.71, 1.98)], [.014, .014, .014], frames, 6)
    flowers(hp, Wall("back", 2.115), (.37, .73), 1.325, .0, 8)
    pin = V(0, high_edge, b_mid + b_half + .05); loose.join(); skin.extend(loose, mirror=True); t = turn("x", -.12); skin.extend(loose, t, pin - t @ pin); cat(parts, side, b_mid + .04, low_edge, -.05)
    hs.join(); hp.join(); hg.join(); skin.both(hs); parts.both(hp); glass.both(hg)
    # ---- one of each: the door in the driver's paint, with a lit pane and a knob
    at = lambda s, y, o, look=gown, r=.006: back.box(skin, s, y, o, look, r); k = len(skin.p); d0, d1 = 1.095, 1.62
    at((-.2, .2), (d0, d1), (-.03, -.012), r=.002)
    for x in (-1, 1): at(tuple(sorted((x * .2, x * .145))), (d0, d1), (-.02, .008))
    for y0, y1 in ((d0, d0 + .075), (1.295, 1.335), (d1 - .05, d1)): at((-.145, .145), (y0, y1), (-.02, .007))
    at((-.025, .025), (d0 + .075, 1.295), (-.02, .007))
    for x in (-.085, .085): at((x - .042, x + .042), (d0 + .095, 1.275), (-.02, 0), r=.01)
    for p, n, uv, a in zip(skin.p[k:], skin.n[k:], skin.uv[k:], skin.a[k:]): uv[:] = low_uv(p, n); a[..., 5] = .4
    glowing(parts, back, (-.1, .1), (1.335, d1 - .05), -.004, lit); [glowing(parts, back, s, (1.335, d1 - .05), -.004, lit, red) for s in ((-.145, -.1), (.1, .145))]
    for x in (-.0725, 0, .0725): back.box(parts, (x - .006, x + .006), (1.335, d1 - .05), (-.01, .006), frames, .002)
    ball(parts, (.02, .02, .02), (.165, 1.32, aft + .035), brass, rings=6, sides=10); lathe(parts, [(0, .026), (.008, .024), (.02, .008)], brass, 12, "z", (.165, 1.32, aft + .008))
    rbox(parts, (.34, .014, .17), (0, 1.10, 1.80), Look((.16, .1, .05), .98, .3), .005); rbox(parts, (.28, .004, .12), (0, 1.108, 1.80), Look((.3, .2, .1), .98), .002)
    #  The lamp beside the door burns, whatever happens.
    def hood_lamp(x, y, z, way, k=1.0):
        """A barn light: a wide flat dish at the end of a bent arm, its bulb just under it."""
        c = z + way * .125 * k; enamel = Look((.17, .21, .185), .5, .35); lathe(parts, [(z + way * .002, .001), (z + way * .012, .024 * k), (z, .026 * k)] if way > 0 else [(z, .026 * k), (z + way * .012, .024 * k), (z + way * .002, .001)], enamel, 8, "z", (x, y + .03 * k, 0))
        tube(parts, bend([(x, y + .03 * k, z), (x, y + .032 * k, z + way * .05 * k), (x, y + .07 * k, z + way * .075 * k), (x, y + .07 * k, c), (x, y + .015 * k, c)], .03 * k, 2), .0075 * k, black, 6)
        lathe(parts, [(.024 * k, .010 * k), (.019 * k, .024 * k), (.012 * k, .060 * k), (-.002 * k, .092 * k), (-.006 * k, .089 * k), (.002 * k, .012 * k)], enamel, 12, "y", (x, y, c)); ball(parts, (.027 * k, .027 * k, .027 * k), (x, y - .026 * k, c), lit, rings=3, sides=8)
    hood_lamp(-.315, 1.55, aft + .02, 1); hood_lamp(0, 1.70, fore - .04, -1, .8)
    #  Boots by the door, a can for the flowers.
    boot = Look((.55, .30, .015), .4)
    for x, z in ((.385, 1.69), (.465, 1.70)): lathe(parts, [(0, .032), (.05, .03), (.135, .038), (.14, .038), (.14, .032), (.06, .024), (.05, .001)], boot, 8, "y", (x, 1.096, z)); limb(parts, [(x, 1.12, z), (x, 1.115, z + .062)], [.029, .027], boot, 7)
    # ---- the board with the driver's name, and the plate
    #  A dent bends corners alone, so the wood, the black and the pane before them share one grid.
    gx, gy = np.linspace(-.28, .28, 8), np.array((.888, .944, 1.0)); edge = [(gx[0], gy[0]), (gx[-1], gy[0]), (gx[-1], gy[-1]), (gx[0], gy[-1])]
    sheet(parts, gx, gy, 2.0885, black); sheet(glass, gx, gy, 2.0965, Look((1, 1, 1), .06, 0, 2), wear=lambda x, y: min(1, away([(x, y)], edge)[0] / .16))
    for y, way in ((gy[0], -1), (gy[-1], 1)):
        lip = [(y, 2.0885), (y, 2.0935), (y + way * .018, 2.0935), (y + way * .018, 2.060)]; grid(parts, [[V(x, v, z) for x in gx] for v, z in lip[::way]], sill_wood, angle=30, uv=low_uv)
    for x in (-.295, .295): block(parts, (.030, .148, .034), (x, .944, 2.0765), sill_wood)
    for x in (-.295, .295): lathe(parts, [(0, .009), (.004, .008), (.006, .001)], steel, 8, "z", (x, .944, 2.0935))
    px, py = np.linspace(-.2, .2, 6), np.array((.7275, .79, .8525)); rbox(parts, (.43, .15, .018), (0, .79, 2.048), dull, .006)
    sheet(parts, [-.215, *px, .215], [.715, *py, .865], 2.062, dull); sheet(parts, px, py, 2.071, Look((.62, .6, .52), .5, 0, 10))
    # ---- the front: a windshield where the parlor window was
    l = [(-.69, 1.135), (.69, 1.135), (.69, screen), (-.69, screen)]; pane(glass, lambda s, v: front(s, v, -.012), l, 0, (0, 0, -1))
    window(parts, front, 0, .69, (1.135, screen), is_lit=False, bars=(0, 0), casing=.05)
    for s in (-1, 1): cloth_at(parts, front, tuple(sorted((s * .69, s * .56))), (1.135, screen), -.035, curtain, 2, .01)
    cloth_at(parts, front, (-.69, .69), (screen - .026, screen), -.045, lace, 14, .008)
    for x in (-.5, .12): wiper(parts, x, 1.135, fore - .02, 0, .4, .35)
    aerial(parts, (.74, 1.05, -.95))
    #  The attic's floor, for when the roof is gone: joists, and pink wool between them.
    rbox(parts, (wide * 2 - .04, .02, aft - fore - .04), (0, eave - .045, (fore + aft) / 2), planks, .004); wool = Look((.66, .24, .26), .98)
    for z in np.linspace(fore + .06, aft - .06, 9): block(parts, (wide * 2 - .06, .05, .035), (0, eave - .012, z), Look((.4, .27, .14), .9, .3))
    rng = np.random.default_rng(12); m = fewer(20, 7)
    for z0, z1 in zip(np.linspace(fore + .06, aft - .06, 9), np.linspace(fore + .06, aft - .06, 9)[1:]):
        puff = rng.uniform(.62, 1.15, (5, m)); rows = [[V(lerp(-wide + .03, wide - .03, j / (m - 1)), eave - .036 + (0 if i in (0, 4) else .058 * math.sin(math.pi * i / 4) ** .6 * puff[i, j]), lerp(z0 + .018, z1 - .018, i / 4)) for j in range(m)] for i in range(5)]
        k = len(parts.p); grid(parts, rows, wool, angle=88); facing(parts, k, V(0, 1, 0)); q = parts.p[k]; parts.a[k][..., :3] *= (.93 + .1 * np.sin(q[..., 0] * 37 + q[..., 2] * 61) * np.sin(q[..., 2] * 90 + 1))[..., None]
    inner = Bag(); neck = parlor(inner); underneath(inner); mast = (0.0, eave + .015, .25); instrument(parts, glass, mast)
    return {"skin": skin, "parts": parts, "inner": inner, "glass": glass}, {"neck": list(neck), "mast": list(mast)}

up, fold_side = fold_up(.31, .024, -1.93, -.8), fold_up(.62, .014, -1.93, -.8)
hood = lambda x, z: up(x, z) + fold_side(x, z)
deck = lambda top, crown: (lambda x, z: top(z) + crown * max(0, 1 - (x / .78) ** 2) ** 2 * smooth(0, .5, z + 2.0) + hood(x, z))
def parlor(b):
    """The driver has the good armchair, papered walls and a picture."""
    chair = Look((.05, .11, .06), .9); paper = Look((.42, .3, .17), .95); seat(b, -.37, .16, chair, .56, .62); seat(b, .38, .16, chair, .5, .55)
    for x in (-.66, -.09): rbox(b, (.09, .16, .4), (x, .9, .1), chair, .04)
    rbox(b, (wide * 2 - .06, 1.1, .03), (0, 1.13, .64), paper, .004); rbox(b, (wide * 2 - .06, .03, .045), (0, 1.13, .63), frames, .006)
    for x, y, w, h, c in ((.36, 1.40, .30, .22, (.12, .22, .3)), (-.34, 1.5, .2, .14, (.3, .16, .08))): rbox(b, (w, h, .02), (x, y, .615), brass, .006); rbox(b, (w - .05, h - .05, .01), (x, y, .603), Look(c, .8), .002)
    return cockpit(b, (fore + .02, .62), 1.66, wide=1.62, door=(-.58, .5))

def lines(s):
    # the hung door, the wings, what is pressed into the flank
    a, c = hung; s.groove("side", [(a, .625), (a, 1.06)]); s.groove("side", [(c, .625), (c, 1.06)]); s.groove("side", [(a, .625), (c, .625)])
    s.groove("side", fillet([(1.62, .78), (1.62, .92), (1.78, .92), (1.78, .78)], .025), .005, .9, True); s.groove("side", [(-1.93, .66), (-1.93, .99)], .006)
    s.press("side", fillet([(-1.98, .80), (-1.98, .885), (2.0, .885), (2.0, .80)], .02), -.55, .014)
    # the grain and the joints of the wall's boards
    n = rows_of((foot + .05, eave)); high = (eave - foot - .05) / n
    for k in range(n):
        y = foot + .05 + k * high; s.groove("side", [(fore, y), (aft, y)], .004, .7, worn=.45)
        for z in seams("side", k, (fore, aft)): s.groove("side", [(z, y), (z, y + high)], .004, .8, worn=.6)
    s.groove("top", [(-1.945, 0), (-1.945, .66), (-1.90, .715), (-.8, .755), (-.72, .755)], .0085); s.dot("top", (-.86, .3), .009); s.groove("top", [(-.79, 0), (-.79, .8)], .02, .9, worn=.2)
    # the tail: the old gate, and the boards beside the door
    s.groove("tail", [(.645, .63), (.645, 1.04)], .0085); s.groove("tail", [(0, .63), (.645, .63)], .0085); s.press("tail", fillet([(-.1, .67), (-.1, 1.01), (.6, 1.01), (.6, .67)], .03), -.45, .016)
    n = rows_of((1.09, eave)); high = (eave - 1.09) / n
    for k in range(1, n): s.groove("tail", [(.25, 1.09 + k * high), (wide, 1.09 + k * high)], .004, .7, worn=.45)
