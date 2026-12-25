"""The ice cream truck: a short nose, a tall round-edged box with a hatch at its side, and what melted down its back.
The three scoops and their cone are a piece of their own (icecream_top.py)."""
from parts import *
from instrument import instrument
from gear import blob, tris_of

cream = Look((.73, .575, .33), .4)                    # the box, on the skin: its own color, not the driver's
#  Warmer than they should look, all of them: the storm's shade is blue, and it turns a true pink lilac and a true mint teal.
strawberry, mint, chocolate = Look((.82, .20, .18), .3, .1), Look((.32, .60, .28), .3, .1), Look((.085, .032, .014), .28, .1)
waffle = Look((.50, .255, .075), .8, .15); white = Look((.62, .6, .54), .5, .3)
melts = ((-1, strawberry), (1, mint))                 # which flavor ran down which side
roof_y, waist = 1.79, 1.05
split = -.64, .22                                     # the front door, along z
hatch = .44, 1.5, 1.19, 1.575                         # the opening at the right: z, z, y, y
low_uv = lambda p, n: spread(np.stack([p[..., 0], np.minimum(p[..., 1], 1.72), p[..., 2]], -1), n)
blank = lambda p, n: np.tile(np.array([4.2, 4.2]) / S, (*p.shape[:2], 1))

#  Every signwriter's sheet: a corner of the map no panel uses, 2.2 m along and 1.9 m down from here.
sign_at = 2.2, 2.45
def sign_uv(x0, y1, sx, sy, k=0, way=1):
    """A panel's own place on that corner, from (sx, sy) in it, read along axis k."""
    return lambda p, n: np.stack([sign_at[0] + sx + (p[..., k] - x0) * way, sign_at[1] + sy + y1 - p[..., 1]], -1) / S

def weathered(u, y, p):
    """Where the box has gone first: over the rail, at its corners, under the gutter and round the hatch's foot."""
    at_corner = smooth(.10, .0, min(abs(p[2] - 1.98), abs(p[2] + .72))) if abs(p[0]) > .6 else 0
    return min(.95, .92 * smooth(.16, .0, y - waist) + .60 * smooth(.09, .0, abs(y - 1.68)) + .62 * at_corner + .22)

def shells():
    width = curve((.38, .84), (.55, .885), (.72, .9), (.86, .898), (1.0, .885), (1.1, .872))
    low = Shell(curve((.4, -1.95), (.6, -2.0), (.85, -2.02), (1.05, -1.95)), curve((.4, 2.05), (.6, 2.07), (.9, 2.08), (1.08, 2.075)), width, .75, r=.13, swell=(.07, .01))
    hw = curve((.95, .868), (1.2, .858), (1.6, .82), (1.9, .775))
    up = Shell(lambda y: lerp(-.87, -.70, (y - 1.03) / .8), lambda y: lerp(2.055, 2.03, (y - 1.03) / .8), hw, 1.3, r=.12, swell=(.05, .015), bow=.008)
    return low, up

def build():
    skin, parts, glass = Bag(), Bag(), Bag(); hs, hp, hg = Bag(), Bag(), Bag(); fold = .05; low, up = shells()
    top = curve((-2.2, .94), (-1.95, .97), (-1.4, 1.035), (-.9, 1.06), (.5, 1.055), (2.2, 1.05)); side = lambda s, loop: [(s.side(z, y), y) for z, y in loop]
    # ---- the lower body, all of it the driver's paint
    arches = [arch_line(low, z, .475, .455, 2.2) for z in axle]
    grin = fillet([(0, .895), (.40, .895), (.455, .81), (.36, .675), (0, .645)], [0, .05, .06, .1, 0]); mouth = [(0 if x < 1e-6 else low.nose(x, y), y) for x, y in grin]
    eye = [(low.nose(.625 + .128 * math.cos(a), .815 + .128 * math.sin(a)), .815 + .128 * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 26, endpoint=False)]
    door = side(low, [(split[0], .5), (split[0], 1.03), (split[1], 1.03), (split[1], .5)])
    patch(hs, low, walls(low, lambda u: .42 if low.at[1] < u < low.at[4] else .52, rim(low, top, fold), [("nose", mouth)], arches), body, [eye], low.columns(.11), [.47, .55, .63, .71, .79, .86, .92, .97], .055, lip=.04, parts=[(door, swings(frontdoor))], uv=spread, wear=rusty, keep=off)
    cap(hs, low, top, fold, .05, body, 0, 0, panel=[(-9, -.62, bonnet)], door=split, raised=hood, creases=(.26, .32)); doorway(hp, low, door)
    # ---- the box: the driver's paint laps up it in waves, cream over that
    eave = rim(up, roof, .1, 1.6); base = 1.0; cols = up.columns(.13); rows_ = [1.2, 1.3, 1.4, 1.5, 1.6, 1.68]
    screen = lambda k, wide, y0, y1: [(k(0, y1), y1), *[(k(x, y), y) for x, y in dense(fillet([(0, y1), (wide, y1), (wide, y0), (0, y0)], [0, .07, .07, 0]), .06, False)][1:-1], (k(0, y0), y0)]
    front, back = screen(up.nose, .655, 1.115, 1.575), screen(up.tail, .40, 1.15, 1.40)
    wave = lambda u: 1.135 + .032 * math.sin(u * 2 * math.pi / .29)
    def lap(u0, u1): return [(u0, base - .02), *[(u, wave(u)) for u in np.linspace(u0, u1, max(3, round((u1 - u0) / .036)))], (u1, base - .02)]
    window = [(up.side(z, y), y) for z, y in dense(fillet([(-.535, 1.15), (-.45, 1.56), (.13, 1.56), (.13, 1.15)], .055), .06)]
    hung = side(up, [(split[0], .97), (split[0] + .015, 1.1), (split[0] + .108, 1.62), (split[1], 1.62), (split[1], .97)])
    d0, d1 = up.side(split[0] + .01, 1.1), up.side(split[1], 1.1); opening = [(up.side(z, y), y) for z, y in dense(fillet([(hatch[0], hatch[2]), (hatch[0], hatch[3]), (hatch[1], hatch[3]), (hatch[1], hatch[2])], .035), .06)]
    edging = Look((.09, .08, .068), .9)
    frame = walls(up, lambda u: base - .03, eave, [("nose", front), ("tail", back[::-1])])
    for s in (-1, 1):
        wall, inside_, holes = Bag(), Bag(), [opening] if s > 0 else []
        #  The door's own share of the wave swings with it.
        patch(wall, up, frame, cream, holes, cols, rows_, .05, lip=.028, lip_look=cream, uv=low_uv, wear=weathered, keep=off, parts=[(window, None), (lap(d0, d1), swings(body)), (hung, swings(cream)), (lap(1e-4, d0), body), (lap(d1, up.all - 1e-4), body)])
        patch(inside_, up, frame, edging, holes, up.columns(.25), [1.2, 1.4, 1.6], .12, offset=.026, out=lambda p: (-p[0], 0, -p[2]), parts=[(window, None), (hung, swings(edging))])
        skin.extend(wall, mirror=s < 0); parts.extend(inside_, mirror=s < 0)
    p, n = on(up, dense(window, .1)); sweep(hs, p, n, [(0, 0), (0, -.028)], swings(cream), closed=True, uv=blank)
    cap(hs, up, roof, .1, .018, cream, -9, 9, wear=.75, uv=low_uv)
    for loops, code in (([window], 1), ([front], 0), ([back[::-1]], 2)):
        for l in loops: patch(hg, up, l, Look((1, 1, 1), .06, 0, code, 9 if code == 1 else 0), us=cols[::2], vs=[1.2, 1.35, 1.5], step=.08, offset=-.014, uv=lambda p, n: low_uv(p, n), wear=lambda u, y, p, l=l: min(1, away([(u, y)], l)[0] / .16))
    seal(hp, up, window, swings(rubber), .012, .007); seal(hp, up, front, rubber, .018, .009, closed=False); seal(hp, up, back, rubber, .018, .009, closed=False)
    # ---- a steel strip where the box stands on the body, and one under the roof
    us = np.linspace(up.at[1] + .02, up.all, 70); p, n = on(up, [(u, waist + .012) for u in us]); sweep(hp, p, n, [(-.026, -.01), (-.026, .034), (-.006, .040), (.02, .022), (.026, -.01)], steel.but(wear=.35))
    us = np.linspace(up.at[2] - .1, up.at[3] + .05, 44); p, n = on(up, [(u, eave(u) - .012) for u in us]); sweep(hp, p, n, [(-.009, -.004), (-.009, .014), (.005, .016), (.009, .008), (.009, -.004)], steel.but(wear=.35))
    # ---- down the side
    for a in arches: flare(hp, low, a, trim, .05, .042)
    for z in axle: well(hp, z=z, reach=.5, rise=.48)
    tube(hp, bend([(.78, .43, -.72), (.93, .40, -.64), (.93, .40, .6), (.78, .43, .68)], .08), .026, steel, 10); rbox(hp, (.13, .02, .9), (.89, .425, -.1), dull, .006)
    p, n = on(low, [(low.side(z, .60), .60) for z in np.linspace(-.84, .80, 12)]); sweep(hp, p, n, [(-.026, -.002), (-.022, .013), (.022, .013), (.026, -.002)], steel.but(wear=.5))
    handle(hp, low, .10, .95, swings); mirror(hp, 1.0, 1.32, -.60)
    for y0, y1 in ((1.16, 1.27), (1.46, 1.37)): tube(hp, [(.85, y0, -.63), (.97, y1, -.6)], .009, sheds(steel), 6)
    for z in axle: rbox(hp, (.26, .32, .014), (.86, .355, z + .53), rubber, .005, turn("x", -.06))
    # ---- the nose: two round eyes and a grin of chrome
    rbox(hp, (.52, .30, .03), (.24, .78, -1.89), black, .008)
    for y, half in ((.70, .36), (.745, .405), (.79, .425), (.835, .42)): rbox(hp, (half, .017, .04), (half / 2, y, -2.015 + .10 * (half - .3)), chrome, .006)
    p, n = on(low, dense(mouth[1:-1], .05, False)); sweep(hp, p, n, [(-.016, -.03), (-.016, .018), (.014, .018), (.016, -.03)], chrome)
    lathe(hp, [(.03, .128), (.03, .03), (.032, .001)], black, 20, "z", (.625, .815, -1.95)); lamp(hp, hg, .625, .815, -2.03, .115, .085)
    lathe(hp, [(.06, .13), (-.012, .138), (-.028, .128), (-.012, .118)], chrome, 26, "z", (.625, .815, -2.02))
    ball(hp, (.045, .032, .06), (.70, 1.02, -1.62), Look((1, 1, 1), .2, 0, 5), rings=6, sides=12); rbox(hp, (.1, .016, .13), (.70, 1.0, -1.62), chrome, .006)
    bumper(hp, -2.15, -1, -1.94, 1, look=chrome, strip=False, tall=.082); hooks(hp, .5, (-2.17, -1), (2.2, 1))
    for x in (.36,): tube(hp, bend([(x, .60, -2.17), (x, .70, -2.19), (0, .70, -2.19)], .05), .017, chrome.but(rig=1), 8)
    # ---- the tail: lamps in chrome, a step, the window's bars
    bumper(hp, 2.18, 1, 1.95, 2, look=steel, strip=False, tall=.08, y=.53); rbox(hp, (.62, .014, .15), (.33, .618, 2.13), dull.but(rig=2), .004)
    lens = fillet([(low.tail(.665, .69), .69), (low.tail(.665, .955), .955), (low.tail(.79, .955), .955), (low.tail(.79, .69), .69)], .05)
    patch(hp, low, lens, tail, us=np.linspace(low.tail(.79, .8), low.tail(.665, .8), 5)[1:-1], vs=np.linspace(.73, .92, 4), step=.04, offset=.02, lip=.03, lip_look=trim, uv=lambda p, n: np.stack([np.clip((p[..., 0] - .665) / .125, 0, 1), (p[..., 1] - .69) / .265], -1))
    q, n = on(low, dense(lens, .05)); sweep(hp, q + n * .010, n, [(-.012, -.012), (-.012, .014), (.008, .016), (.010, -.012)], chrome, closed=True)
    rbox(hp, (.40, .125, .008), (0, .535, 2.212), Look((.62, .6, .52), .5, 0, 10, 2), .002)
    hs.join(); hp.join(); hg.join(); skin.both(hs); parts.both(hp); glass.both(hg)
    # ---- one of each
    for x in (-.52, .10): wiper(parts, x, 1.10, -.895, .212, .42, .35)
    #  One wide door at the back: hinged at the right, a long handle at the left.
    for y in (1.20, 1.40, 1.60): rbox(parts, (.15, .045, .03), (.745, y, 2.035), steel, .010, turn("y", .35)); tube(parts, [(.815, y - .035, 2.0), (.815, y + .035, 2.0)], .015, steel, 8)
    rbox(parts, (.05, .20, .016), (-.655, 1.235, 2.058), steel, .007); tube(parts, bend([(-.655, 1.30, 2.06), (-.655, 1.295, 2.105), (-.655, 1.17, 2.105), (-.655, 1.165, 2.06)], .02), .010, chrome, 8)
    z = -1.80; h = .985; lathe(parts, [(-.004, .036), (.012, .032), (.016, .020)], chrome, 14, "y", (0, h + .035, z)); lathe(parts, [(.0, .008), (.085, .040), (.098, .043), (.098, .03)], waffle, 14, "y", (0, h + .045, z)); ball(parts, (.045, .042, .045), (0, h + .160, z), strawberry, rings=7, sides=14); lathe(parts, [(0, .046), (.010, .051), (.020, .046)], strawberry, 14, "y", (0, h + .135, z)); ball(parts, (.013, .013, .013), (0, h + .208, z), Look((.5, .012, .012), .2), rings=5, sides=8)
    serve(skin, parts, up); board(skin, parts, up); melted(parts, up); roofed(parts, glass)
    inner = Bag(); rbox(inner, (1.5, 1.05, .03), (0, 1.15, .40), Look((.16, .15, .13), .85), .01)
    for x in (-.38, .38): seat(inner, x, .14)
    neck = cockpit(inner, (-.86, .42), 1.74, .03, door=(-.6, .19), wears="cap"); underneath(inner)
    mast = (0.0, roof_y + .02, -.12); instrument(parts, glass, mast)
    return {"skin": skin, "parts": parts, "inner": inner, "glass": glass}, {"neck": list(neck), "mast": list(mast)}

roof = curve((-.8, roof_y - .02), (-.2, roof_y), (1.4, roof_y), (2.1, roof_y - .015))
hood = lambda x, z: .05 * smooth(.35, .25, abs(x)) * smooth(-1.98, -1.7, z) + .012 * smooth(.05, .0, abs(x)) * smooth(-1.9, -1.7, z)

def serve(skin, b, up):
    """The hatch: a dark box with a counter, what stands on it, and a striped awning over it."""
    z0, z1, y0, y1 = hatch; zm, long = (z0 + z1) / 2, z1 - z0; deep = .55
    for size, at in (((.02, y1 - y0 + .1, long + .1), (deep, (y0 + y1) / 2, zm)), ((.3, .02, long + .06), (deep + .15, y0 - .01, zm)), ((.3, .02, long + .06), (deep + .15, y1 + .01, zm)), ((.3, y1 - y0, .02), (deep + .15, (y0 + y1) / 2, z0 - .01)), ((.3, y1 - y0, .02), (deep + .15, (y0 + y1) / 2, z1 + .01))): block(b, size, at, Look((.13, .12, .10), .85))
    p, n = on(up, dense(fillet([(up.side(z, y), y) for z, y in ((z0, y0), (z0, y1), (z1, y1), (z1, y0))], .035), .09)); sweep(b, p, n, [(-.022, -.012), (-.022, .012), (.014, .016), (.018, -.03)], steel.but(wear=.3), closed=True)
    rbox(b, (.30, .028, long + .1), (.825, y0 + .004, zm), steel.but(wear=.45), .010); rbox(b, (.012, .05, long + .1), (.972, y0 - .012, zm), steel, .004)
    for z in (z0 + .1, z1 - .1): tube(b, [(.87, 1.075, z), (.955, y0 - .015, z)], .011, steel, 6)
    # cones in a stack, two tubs, a jar of sprinkles
    y = y0 + .018
    for k in range(5): lathe(b, [(.0, .012), (.10, .038), (.125, .041), (.125, .03)], waffle, 10, "y", (.72, y + .035 * k, z0 + .16))
    for z, look in ((z0 + .40, strawberry), (z0 + .58, chocolate)): lathe(b, [(0, .062), (.09, .072), (.095, .066)], white, 14, "y", (.72, y, z)); ball(b, (.062, .05, .062), (.72, y + .085, z), look, rings=5, sides=12, bottom=0)
    lathe(b, [(0, .04), (.10, .04), (.11, .03), (.12, .03)], Look((.55, .07, .04), .3), 12, "y", (.78, y, z1 - .13)); tube(b, [(.78, y + .12, z1 - .13), (.78, y + .15, z1 - .13), (.81, y + .16, z1 - .13)], .007, white, 6)
    # the awning: striped cloth on a bent frame, sagging between its ribs, a scalloped hem that hangs free
    n = 9; w = (long + .16) / n; a0, a1 = V(.808, y1 + .115, 0), V(.962, y1 - .012, 0); ribs = 3 * w
    for k in range(n):
        look = body if k % 2 == 0 else cream; z = zm + (k - (n - 1) / 2) * w; zs = np.linspace(-w / 2, w / 2, 5 if detail[0] == 1 else 3); far_ = lambda t: (z + t - zm + n * w / 2) / ribs
        sag = lambda t, f: -.022 * math.sin(math.pi * (far_(t) % 1)) * math.sin(math.pi * min(1, f * .9 + .05)); blow = lambda t: .010 * math.sin((z + t) * 19) + .006 * math.sin((z + t) * 43)
        rows = [[lerp(a0, a1, f) + V(sag(t, f) * .5, sag(t, f), z + t) for t in zs] for f in np.linspace(0, 1, 5)]
        rows += [[a1 + V(blow(t) * f + .004, -f * (.028 + .060 * math.sqrt(max(0, 1 - (2 * t / w) ** 2))), z + t) for t in zs] for f in (.5, 1)]
        for up_ in (1, -1):
            t = Bag(); r = np.array(rows); grid(t, r - (np.array([.005, .005, 0]) if up_ < 0 else 0), look, uv=blank, angle=60)
            bad = t.n[0].mean(1) @ V(.7, .7, 0) * up_ < 0; t.p[0][bad] = t.p[0][bad][:, [0, 2, 1]]; t.n[0][bad] = -t.n[0][bad][:, [0, 2, 1]]; skin.extend(t)
    for z in np.linspace(zm - long / 2 - .08, zm + long / 2 + .08, 4): tube(b, [a0 + V(0, -.012, z), a1 + V(-.012, -.014, z)], .008, steel, 6)
    tube(b, [a0 + V(0, .004, zm - long / 2 - .09), a0 + V(0, .004, zm + long / 2 + .09)], .016, steel, 8); tube(b, [a1 + V(-.01, -.024, zm - long / 2 - .08), a1 + V(-.01, -.024, zm + long / 2 + .08)], .011, steel, 8)
    for z in (z0 - .05, z1 + .05): tube(b, [V(.835, 1.36, z), a1 + V(-.02, -.026, z)], .010, steel, 6)

def board(skin, b, up):
    """The other side: a painted board, and what is sold, one of each."""
    z0, z1, y0, y1 = .40, 1.78, 1.20, 1.67; plate = fillet([(up.side(z, y), y) for z, y in ((z0, y0), (z0, y1), (z1, y1), (z1, y0))], .05); t = Bag()
    patch(t, up, plate, Look((.74, .64, .43), .4), us=[up.side(z, 1.4) for z in np.arange(.5, 1.75, .14)], vs=[1.3, 1.4, 1.5, 1.6], step=.08, offset=.010, uv=lambda p, n: sign_uv(z0, y1, .1, .1, 2)(p, n))
    p, n = on(up, dense(plate, .1)); w = Bag(); sweep(w, p, n, [(-.014, -.004), (-.014, .018), (.012, .020), (.014, -.004)], steel.but(wear=.3), closed=True)
    #  Low shapes, as if cut from board and screwed on: a cone, an ice on a stick, a cup.
    at = lambda z, y, out=.014: V(up(up.side(z, y), y)[0] + out, y, z); flat = np.diag([.35, 1, 1.0])
    def disc(r, z, y, look, deep=.03): ball(w, (deep, r, r), at(z, y), look, rings=6, sides=16)
    z = .57; lathe(w, [(-.17, .004), (.0, .058), (.012, .058)], waffle, 12, "y", at(z, 1.405), turned=np.diag([.5, 1, 1])); disc(.066, z, 1.45, strawberry); disc(.054, z, 1.525, white); ball(w, (.018, .018, .018), at(z, 1.585, .02), Look((.55, .03, .02), .25), rings=5, sides=8)
    z = 1.62; rbox(w, (.035, .23, .13), at(z, 1.475), mint, .016); rbox(w, (.02, .1, .028), at(z, 1.31), Look((.45, .3, .15), .8), .005); rbox(w, (.045, .085, .13), at(z, 1.553), chocolate, .016)
    skin.extend(t, mirror=True); b.extend(w, mirror=True)

def melted(b, up):
    """What ran off the roof and down the doors before anybody closed the hatch: it hangs in drops, and the longest came to rest on the rail."""
    fine = detail[0] == 1; rail_z = 2.055 + .034
    def down(x, y, out=.0):
        p, n = on(up, [(up.tail(abs(x), y), y)]); q = p[0] + n[0] * out; return V(math.copysign(q[0], x) if abs(x) > 1e-3 else 0, q[1], q[2])
    #  Each run: across, how far down, how wide, and how much of its width is left on the way.
    left = ((.085, 1.545, .050, .62), (.20, 1.585, .070, .8), (.335, 1.475, .062, .5), (.44, 1.60, .040, .7), (.565, 1.09, .066, .52), (.70, 1.46, .052, .6))
    right = ((.05, 1.60, .045, .7), (.155, 1.485, .058, .55), (.27, 1.57, .074, .8), (.42, 1.53, .046, .6), (.52, 1.09, .066, .52), (.665, 1.42, .056, .58), (.75, 1.60, .036, .7))
    for (s, look), runs in zip(melts, (left, right)):
        look = look.but(code=19)       # as the scoops are (icecream_top.py)
        m = Bag(); rng = np.random.default_rng(7 + s)
        for x, y, r, thin in runs:
            x *= s; sway = rng.uniform(-.018, .018)
            pts = [V(x * .97, roof_y + .012, 1.66), V(x * .985, roof_y + .008, 1.86), down(x, 1.748, .004) + V(0, .018, -.02), down(x, 1.68)]; rs = [r * 1.25, r * 1.2, r * 1.2, r * 1.12]
            for f in (.3, .6, .85): pts.append(down(x + sway * math.sin(f * 3), lerp(1.68, max(y, 1.12), f))); rs.append(r * lerp(1.0, thin, min(1, f * 1.5)))
            if y < 1.12: pts += [down(x, 1.12, .012), V(x, 1.09, rail_z - .01)]; rs += [r * .85, r * .8]
            else: pts += [down(x, y + .035, .004), down(x, y, .010)]; rs += [r * thin * 1.05, r * thin * 1.32]
            limb(m, pts, rs, look, 10)
        #  A pool on the rail, where the long one stopped, spread along it.
        px = (left[4] if s < 0 else right[4])[0] * s
        for dx, w, h in ((0, .085, .020), (-.075, .06, .015), (.09, .07, .016), (.15, .03, .011)) if s < 0 else ((.0, .080, .019), (-.085, .055, .015), (.07, .055, .014)): ball(m, (w, h, .030), (px + dx, 1.083, rail_z - .012), look, rings=5, sides=12)
        #  The puddle under the scoops, uneven at its rim, and the lip it hangs over the edge.
        for cx, cz, a, c in ((.37, 1.70, .36, .33), (.55, 1.50, .19, .17), (.20, 1.45, .17, .15), (.62, 1.78, .15, .20)): ball(m, (a, .032, c), (s * cx, roof_y + .008, cz), look, rings=6, sides=22)
        for x in np.linspace(.05, .74, 10): ball(m, (.058, .06 + .035 * rng.random(), .042), down(x * s, 1.715, -.006), look, rings=6, sides=10)
        q = m.join().p[0]; door = (q[..., 1] < 1.70) & (q[..., 1] > 1.13); wall = 2.045; q[..., 2] = np.where(door & (q[..., 2] > wall - .1), wall + (q[..., 2] - wall) * .74, q[..., 2])
        pale = np.array((.90, .47, .36) if s < 0 else (.51, .73, .43)); tint = lambda p, n, c=np.array(look.color), pale=pale: c + (pale - c) * (np.clip(n[..., 1:2], 0, 1) * .35 + .12 * np.clip(np.sin(p[..., :1] * 23 + p[..., 1:2] * 7), 0, 1))
        blob(b, m, look, .0115 if fine else .02, 3, 2700 if fine else 800, tint)
    #  Sprinkles, only where the melt carried them down.
    rng = np.random.default_rng(6); bright = [Look(c, .45) for c in ((.6, .04, .025), (.75, .42, .03), (.05, .2, .55), (.62, .6, .54), (.1, .42, .22))]; n = 0; put = []
    ends = [(s * x, y) for s, runs in ((-1, left), (1, right)) for x, y, *_ in runs if y > 1.12]
    while len(put) < (18 if fine else 10):
        cx, cy = ends[n % len(ends)]; n += 1; x, y = cx + rng.choice((-1, 1)) * rng.uniform(.055, .10), max(cy, 1.30) + rng.uniform(-.02, .16)
        if y > 1.60 or abs(x) > .70 or (abs(x) < .47 and y < 1.47) or (x < -.58 and y < 1.38) or any(math.hypot(x - a, y - c) < .095 for a, c in put): 
            if n > 900: break
            continue
        put.append((x, y)); t = Bag(); limb(t, [(-.030, 0, 0), (.030, 0, 0)], [.0165, .0165], bright[len(put) % 5], 6); b.extend(t, turn("z", rng.uniform(0, 3.1)), down(x, y, .006))

def roofed(b, glass):
    """What a roof like this carries ahead of its scoops: the cold machine, the horn that sings, lamps."""
    y = roof_y + .015; rbox(b, (.50, .12, .42), (-.42, y + .05, .34), white, .03)
    lathe(b, [(.108, .150), (.122, .150), (.122, .136), (.106, .134)], steel, 24, "y", (-.42, y, .34)); lathe(b, [(.111, .136), (.1105, .001)], black, 20, "y", (-.42, y, .34)); lathe(b, [(.111, .035), (.124, .030), (.126, .001)], dull, 12, "y", (-.42, y, .34))
    for k in range(4): rbox(b, (.118, .006, .042), V(-.42, y + .1165, .34) + turn("y", k * math.pi / 2) @ V(.080, 0, 0), dull, .002, turn("y", k * math.pi / 2) @ turn("x", .35))
    for x in (-.60, -.24): rbox(b, (.03, .05, .46), (x, y + .01, .34), rail, .005)
    horn = Look((.36, .05, .035), .45, .5); at = V(.44, y + .13, -.30); bell = Bag(); lathe(bell, [(-.03, .124), (.0, .098), (.04, .068), (.10, .042), (.19, .034)], horn, 20, "z"); p, n = bell.p[0], bell.n[0]
    bad = (n.mean(1) * p.mean(1) * V(1, 1, 0)).sum(1) < 0; p[bad] = p[bad][:, [0, 2, 1]]; n[bad] = -n[bad][:, [0, 2, 1]]; b.extend(bell, move=at)       # it opens to the front, so a lathe cannot tell its outside
    tube(b, [at + V(.122 * math.cos(a), .122 * math.sin(a), -.03) for a in np.linspace(0, 2 * math.pi, 20, endpoint=False)], .006, horn, 5, closed=True); limb(b, [at + V(0, 0, .20), at + V(0, 0, .25)], [.05, .05], horn, 12)
    lathe(b, [(-.026, .110), (.02, .075), (.05, .052)], Look((.40, .06, .04), .5, .3), 18, "z", (.44, y + .13, -.30)); ball(b, (.03, .03, .05), (.44, y + .13, -.255), steel, rings=5, sides=10); lathe(b, [(.05, .054), (.09, .001)], black, 16, "z", (.44, y + .13, -.30)); rbox(b, (.03, .1, .06), (.44, y + .04, -.16), rail, .006)
    for x in (-.5, -.25, 0, .25, .5): ball(b, (.035, .022, .022), (x, 1.728 - .02 * abs(x), -.73 + .06 * abs(x)), Look((1, 1, 1), .2, 0, 5), rings=5, sides=10); rbox(b, (.085, .012, .05), (x, 1.711 - .02 * abs(x), -.73 + .06 * abs(x)), chrome, .004)
    for x in (-.52, -.2): spot(b, glass, x, y + .13, -.42, .085, .13)
    aerial(b, (.78, 1.07, -.95), .95)

def words(s, text, size, at, look=None):
    """Letters laid on the map with a brush: `at` is their middle on the signwriter's corner, in metres."""
    import bpy
    c = bpy.data.curves.new("t", "FONT"); c.body = text; c.size = size; c.align_x = c.align_y = "CENTER"; c.font = bpy.data.fonts.load(face_of); o = bpy.data.objects.new("t", c); bpy.context.collection.objects.link(o)
    m = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); m.calc_loop_triangles(); v = np.array([x.co[:2] for x in m.vertices])
    from maps import N
    px = np.stack([sign_at[0] + at[0] + v[:, 0], sign_at[1] + at[1] - v[:, 1]], 1) / S * N * 4; lo = np.floor(px.min(0) / 4).astype(int) - 1; hi = np.ceil(px.max(0) / 4).astype(int) + 1; big = np.zeros(((hi - lo)[1] * 4, (hi - lo)[0] * 4), np.float32)
    for t in m.loop_triangles:
        a = px[list(t.vertices)] - lo * 4; l, h = np.floor(a.min(0)).astype(int), np.ceil(a.max(0)).astype(int) + 1; gx, gy = np.meshgrid(np.arange(l[0], h[0]) + .5, np.arange(l[1], h[1]) + .5)
        e = [(b[0] - a_[0]) * (gy - a_[1]) - (b[1] - a_[1]) * (gx - a_[0]) for a_, b in zip(a, np.roll(a, -1, 0))]; into = (np.min(e, 0) >= -.6) | (np.max(e, 0) <= .6); big[l[1]:h[1], l[0]:h[0]] = np.maximum(big[l[1]:h[1], l[0]:h[0]], into)
    ink = big.reshape(hi[1] - lo[1], 4, hi[0] - lo[0], 4).mean((1, 3)); spot = slice(lo[1], hi[1]), slice(lo[0], hi[0]); s.ink[spot] = np.maximum(s.ink[spot], ink * .93); bpy.data.objects.remove(o)
face_of = "/usr/share/fonts/truetype/liberation/LiberationSerif-BoldItalic.ttf"

def lines(s):
    rivet = lambda view, at, r=.008, deep=.55: s.groove(view, [(at[0] + r * math.cos(a), at[1] + r * math.sin(a)) for a in np.linspace(0, 6.283, 9, endpoint=False)], .005, deep, True, 0)
    a, b = split
    s.groove("side", [(a, .47), (a, 1.07)]); s.groove("side", [(b, .47), (b, 1.62)]); s.groove("side", [(a, .47), (b, .47)])
    s.groove("side", [(a, .98), (a + .015, 1.1), (a + .108, 1.62), (b, 1.62)], .0075, .95)
    # the box is sheets riveted to a frame
    for z in (.30, 1.62): s.groove("side", [(z, 1.0), (z, 1.715)], .006, .8, worn=.55)
    for z in (.275, .325, 1.595, 1.645):
        for y in np.arange(1.10, 1.70, .09): rivet("side", (z, y))
    for z in np.arange(b + .06, 1.95, .11): rivet("side", (z, 1.69), .007)
    for x in np.arange(.06, .72, .085): rivet("tail", (x, 1.115), .007)
    s.groove("side", [(b, 1.665), (1.95, 1.665)], .005, .6, worn=.4)
    s.ridge("side", [(-1.9, .80), (-.70, .80)], .03, .45); s.press("side", fillet([(-.56, .66), (-.56, .87), (.14, .87), (.14, .66)], .03), -.4, .014); s.groove("side", fillet([(1.90, .82), (1.90, .94), (1.80, .94), (1.80, .82)], .025), .005, .9, True)
    # the bonnet, and the roof's ribs
    s.groove("top", [(-1.90, 0), (-1.90, .50), (-1.84, .60), (-1.0, .755), (-.88, .755)], .0085); s.groove("top", [(-.90, 0), (-.90, .8)], .02, .9, worn=.2)
    for k in range(6): s.groove("top", [(-1.20 + .045 * k, .40), (-1.20 + .045 * k, .56)], .012, .8, worn=.3)
    for z in (.0, .62, 1.24): s.ridge("top", [(z, 0), (z, .74)], .05, .5)
    # the back: a door, its seam, the panel under them
    s.groove("tail", [(.735, 1.0), (.735, 1.715)], .010)
    s.press("tail", fillet([(-.1, 1.455), (-.1, 1.68), (.68, 1.68), (.68, 1.455)], .04), -.4, .016); s.groove("tail", [(0, .645), (.60, .645), (.62, .98), (0, .98)], .008)
    # the board, lettered by hand
    words(s, "Ice", .30, (.1 + .60, .1 + .15)); words(s, "Cream", .30, (.1 + .72, .1 + .325))
    #  A brush stroke under it, thick in its middle.
    lay = lambda t, side_: (.1 + .40 + .62 * t, .1 + .415 + .018 * math.sin(t * 5 + .4) + side_ * .009 * math.sin(math.pi * t) ** .7); at = np.array([lay(t, 1) for t in np.linspace(0, 1, 22)] + [lay(t, -1) for t in np.linspace(1, 0, 22)]); s.paint("top", [(sign_at[0] + x - 2.2, sign_at[1] + y - 1.45) for x, y in at], .93)
