"""The short school bus, always empty: a round nose, a tall box of windows, black rails, a STOP arm, a door in its back."""
from parts import *
from instrument import instrument
from kit import bend as bent

ARM, GATE = 14, 15                  # the rigs of the arm that swings out and of the back door
arm_pin, door_pin = (-.95, 1.94), (.325, 2.05)       # their hinges, x and z
arms = lambda look: look.but(rig=ARM)
gates = lambda look: look.but(rig=GATE)
ink = matte(.014, .62, wear=.3); red = Look((.36, .014, .010), .5, .5); white = Look((.62, .6, .55), .5, .2); board = Look((.66, .62, .5), .45, .1)
vinyl = Look((.105, .062, .032), .55, .2); inside_paint = Look((.25, .235, .19), .7, .15); seat_back = Look((.045, .028, .016), .7, .2); frame_grey = Look((.24, .235, .22), .45, .35, 1)
scuffed = Look((.016, .016, .017), .62, .55, 1)      # black paint worn to the rust under it
high_sheet = 1.72                   # the sheet of panel lines ends just over this

def laid(p, n):
    """As `spread`, with what is over the sheet's edge kept on it."""
    q = p.copy(); q[..., 1] = np.minimum(q[..., 1], high_sheet); return spread(q, n)

#  A van's nose and cab, and behind them the wide body, whose brow stands out over the cab.
step, belt, head, sash = .10, 1.105, 1.535, 1.40
flank = curve((.38, .845), (.55, .885), (.76, .90), (.90, .888), (1.05, .872), (1.1, .862), (1.52, .765), (1.62, .74))
nose_half = curve((.38, .845), (.55, .885), (.76, .90), (.87, .885), (.94, .845), (1.02, .775), (1.12, .70))
nose_top = curve((-2.0, .925), (-1.75, .975), (-1.3, 1.045), (-.85, 1.105), (2.2, 1.105))
snout = Shell(curve((.4, -1.985), (.6, -2.02), (.8, -2.015), (.92, -1.94), (1.02, -1.86)), lambda y: 2.0, nose_half, .75, r=.16, swell=(.05, .02), bow=.05)
cab = Shell(lambda y: lerp(-.94, -.50, max(0, y - 1.08) / .46), lambda y: 1.2, flank, 1.0, r=.13, swell=(.05, .02), bow=.0)
box = Shell(lambda y: lerp(step, -.36, smooth(1.545, 1.60, y)), curve((.42, 2.03), (.7, 2.05), (1.2, 2.05), (1.78, 2.02)), curve((.42, .872), (.7, .902), (1.05, .908), (1.5, .895), (1.8, .872)), 1.0, r=.10, swell=(.03, .018), bow=.0)
roof, turnin = curve((-.5, 1.772), (0, 1.79), (1.4, 1.79), (2.1, 1.776)), .05
panes = [(.235, .625), (.67, 1.06), (1.105, 1.495), (1.54, 1.93)]      # clear of the box's round corners
rails = (.605, .80, 1.0)
tail_door = (.325, .585, 1.572)     # half its width, its foot and its head

whole_lamp = lamp
def lamp(bag, glass, x, y, z, r, deep=.06, way=-1, light=bulb, rim=chrome, lens=True):
    """As the kit's, and from far off a bare dish in a ring: this bus has twenty of them."""
    if detail[0] == 1: return whole_lamp(bag, glass, x, y, z, r, deep, way, light, rim, lens)
    around = lambda q, d: [V(x + q * math.cos(a), y + q * math.sin(a), z + d) for a in np.linspace(0, 2 * math.pi, 10, endpoint=False)]
    grid(bag, [around(r * 1.12, 0), around(r, way * .013)], rim, closed=True, normals=np.tile([0., 0, way], (2, 10, 1)))
    grid(bag, [around(r * q, -way * deep * d) for q, d in ((1, 0), (.55, .7), (.05, 1))], Look((1, 1, 1), .2, 0, light.code - 1 if light is bulb else light.code), closed=True, normals=np.tile([0., 0, way], (3, 10, 1)), uv=lambda p, n: np.stack([(p[..., 0] - x) / r * .5 + .5, (p[..., 1] - y) / r * .5 + .5], -1))

def letters(text, size):
    """Flat words, their middle at 0, as triangles in x and y."""
    import bpy
    c = bpy.data.curves.new("t", "FONT"); c.body = text; c.size = size; c.align_x = "CENTER"; c.align_y = "CENTER"; c.resolution_u = 2 if detail[0] == 1 else 1; c.font = bpy.data.fonts.load("/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf")
    o = bpy.data.objects.new("t", c); bpy.context.collection.objects.link(o); m = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); m.calc_loop_triangles()
    v = np.array([x.co[:2] for x in m.vertices]); t = v[np.array([l.vertices[:] for l in m.loop_triangles])]; bpy.data.objects.remove(o); return t - (v.max(0) + v.min(0)) / 2

def strip(bag, shell, us, y, look, half=.026, out=.017, foot=-.004):
    p, n = on(shell, [(u, y) for u in us]); sweep(bag, p, n, [(-half, foot), (-half * .8, out), (half * .8, out), (half, foot)], look)
def middle(loop):
    """Half a loop, from the middle line round and back to it: (x, y) on the box's tail or nose."""
    return lambda way: [(way(x, y), y) for x, y in loop]

def build():
    skin, parts, glass = Bag(), Bag(), Bag(); hs, hp, hg = Bag(), Bag(), Bag()
    from reuse import cut
    # ---- the nose: low, sloped, narrower than all behind it
    fold = .06; arch0 = arch_line(snout, axle[0], .47, .455)
    mouth = [(0, .875), (snout.nose(.40, .875), .875), (snout.nose(.40, .645), .645), (0, .645)]
    eye = [(snout.nose(.63 + .122 * math.cos(a), .775 + .122 * math.sin(a)), .775 + .122 * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 26, endpoint=False)]
    whole = Bag()
    patch(whole, snout, walls(snout, lambda u: .42 if u > snout.at[1] else .5, rim(snout, nose_top, fold), [("nose", mouth)], [arch0]), body, [eye], [u for u in snout.columns() if u < snout.side(-.5, .8)], [.47, .53, .59, .65, .71, .77, .82, .86, .90, .935, .97, 1.0, 1.03], .05, lip=.035, uv=spread, wear=rusty, keep=off)
    cap(whole, snout, nose_top, fold, .04, body, 0, 0, panel=[(-9, -.66, body)], raised=hood, creases=(.30,))
    hs.extend(cut(whole.join(), lambda m: m[:, 2] < -.765))
    # ---- the cab: a raked screen, a small door each side
    lining = inside_paint; over_door = 1.60; cab_eave = rim(cab, lambda z: over_door, .05, 1.5); door_z = [cab.side(z, 1.0) for z in (-.60, .05)]
    pane0 = [(cab.side(z, y), y) for z, y in dense(fillet([(-.505, 1.10), (-.265, 1.485), (-.005, 1.485), (-.005, 1.10)], .045), .06)]
    door = [(cab.side(z, y), y) for z, y in [(-.60, .5), (-.60, 1.03), (-.565, 1.07), (-.305, 1.525), (.05, 1.525), (.05, .5)]]
    screen = [(cab.nose(x, y), y) for x, y in [(0, 1.495), *dense(fillet([(0, 1.495), (.655, 1.495), (.735, 1.15), (0, 1.15)], [0, .06, .06, 0]), .06, False)[1:-1], (0, 1.15)]]
    upright = [(cab.nose(0, 1), .93), *[(u, .93) for u in np.linspace(.06, cab.at[1], 9)], *[(u, .5) for u in np.linspace(cab.at[1] + .02, cab.side(step + .05, .8), 22)]]
    last = cab.side(step + .05, .8); skirted = [*upright, *[(last * (1 - k / 40), cab_eave(last * (1 - k / 40))) for k in range(41)], *screen]
    patch(hs, cab, skirted, body, [], [u for u in cab.columns() if u < last], [.56, .64, .72, .80, .88, .96, 1.04, 1.1, 1.2, 1.35, 1.5], .05, lip=.03, uv=laid, wear=worn, keep=off, parts=[(pane0, None), (door, swings(body))])
    roofing = Bag(); cap(roofing, cab, lambda z: over_door, .05, .01, body, -9, 9, uv=laid, wear=.4); hs.extend(cut(roofing.join(), lambda m: m[:, 2] < step + .02))
    upto = [(0, 1.02), (last, 1.02), *[(last * (1 - k / 30), cab_eave(last * (1 - k / 30))) for k in range(31)], *screen]
    patch(hp, cab, upto, lining, [], cab.columns(.3), [1.2, 1.4], .12, offset=.028, out=lambda p: (-p[0], 0, .4 - p[2]), parts=[(pane0, None), (door, swings(lining))])
    # ---- the wide body: one skin from the sill to the gutter
    eave = rim(box, roof, turnin, 1.6)
    arch1 = arch_line(box, axle[1], .47, .455); w, foot, lintel = tail_door
    windows = [[(box.side(z, y), y) for z, y in dense(fillet([(a, belt), (a, head), (b, head), (b, belt)], .045), .06)] for a, b in panes]
    corner = [(box.tail(x, y), y) for x, y in dense(fillet([(.425, 1.115), (.425, 1.53), (.765, 1.53), (.765, 1.115)], .07), .06)]
    half = lambda x0, y0, y1: [(box.tail(x, y), y) for x, y in [(0, y1), *dense(fillet([(0, y1), (x0, y1), (x0, y0), (0, y0)], [0, .045, .045, 0]), .06, False)[1:-1], (0, y0)]]
    upper, lower = half(.25, 1.115, 1.515), half(.25, .69, .945)
    past = lambda loop: [(box.all + .03, loop[0][1]), *loop, (box.all + .03, loop[-1][1])]      # over the middle line, so nothing is left there
    gate = [(box.all + .03, lintel), (box.tail(w, lintel), lintel), (box.tail(w, foot), foot), (box.all + .03, foot)]
    through = [(-.03, .3), (box.nose(.74, 1), .3), (box.nose(.74, 1), 1.535), (-.03, 1.535)]    # what the cab opens into
    frame = walls(box, lambda u: .45, eave, [], [arch1])
    levels = [.5, .56, .62, .68, .74, .80, .86, .92, .98, 1.04, 1.1, 1.2, 1.35, 1.5, 1.545, 1.557, 1.57, 1.583, 1.597, 1.65]
    patch(hs, box, frame, body, [*windows, corner], box.columns(), levels, .05, lip=.03, uv=laid, wear=worn, keep=off, parts=[(through, None), (past(upper), None), (past(lower), None), (gate, gates(body))])
    cap(hs, box, roof, turnin, .012, body, -9, 9, uv=laid, wear=.45)
    # its lining, seen through the panes; the door's own back is a panel of its own
    patch(hp, box, [(box.at[1], 1.0), (box.all, 1.0), (box.all, 1.54), (box.at[1], 1.54)], lining, [*windows, corner], box.columns(.3), [1.2, 1.4], .12, offset=.032, out=lambda p: (-p[0], 0, .9 - p[2]), parts=[(gate, None)])
    patch(hp, box, [(box.all, lintel - .02), (box.tail(w - .02, lintel - .02), lintel - .02), (box.tail(w - .02, foot + .02), foot + .02), (box.all, foot + .02)], gates(lining), [], np.linspace(box.tail(.28, 1), box.all, 5)[:-1], [.8, 1.05, 1.3], .09, offset=.035, out=lambda p: (0, 0, -1), parts=[(past(upper), None), (past(lower), None)])
    # ---- folds round every opening that moves, panes and their seals
    for sh, loop, look, shut in ((cab, pane0, swings(body), True), (box, upper, gates(body), False), (box, lower, gates(body), False)):
        p, n = on(sh, dense(loop, .1, shut)); sweep(hs, p, n, [(0, 0), (0, -.034)], look, closed=shut, caps=False, uv=laid)
    def pane(sh, loop, code, rig=0, deep=.018, whole=None):
        patch(hg, sh, loop, Look((1, 1, 1), .06, 0, code, rig), us=sh.columns()[::2], vs=[1.2, 1.32], step=.09, offset=-deep, uv=lambda p, n: laid(p, n), wear=lambda u, y, p, l=whole or loop: min(1, away([(u, y)], l)[0] / .16))
    pane(cab, pane0, 1, 9); pane(cab, screen, 0); pane(box, corner, 2); pane(box, upper, 2, GATE); pane(box, lower, 2, GATE)
    for l in (upper, lower): patch(hg, box, l, Look((1, 1, 1), .06, 0, 1, GATE), step=.12, offset=-.028, out=lambda p: (0, 0, -1), uv=laid, wear=lambda u, y, p, l=l: min(1, away([(u, y)], l)[0] / .16))
    #  Each side window is two sashes: the low one flush, the top one let in behind it.
    for l, (a, b) in zip(windows, panes):
        cut_at = lambda keep, l=l: [q for q in l if keep(q[1])]
        low_ = [(box.side(a, sash), sash), *sorted([q for q in cut_at(lambda y: y < sash) if q[0] < box.side((a + b) / 2, 1.2)], key=lambda q: (-q[1], q[0])), *sorted([q for q in cut_at(lambda y: y < sash) if q[0] >= box.side((a + b) / 2, 1.2)], key=lambda q: (q[1], q[0])), (box.side(b, sash), sash)]
        top_ = [(box.side(a, sash), sash), *sorted([q for q in cut_at(lambda y: y > sash) if q[0] < box.side((a + b) / 2, 1.2)], key=lambda q: (q[1], q[0])), *sorted([q for q in cut_at(lambda y: y > sash) if q[0] >= box.side((a + b) / 2, 1.2)], key=lambda q: (-q[1], q[0])), (box.side(b, sash), sash)]
        pane(box, low_, 1, whole=l); pane(box, top_, 1, deep=.046, whole=l)
        p, n = on(box, [(box.side(z, sash), sash) for z in np.linspace(a, b, 4)]); sweep(hp, p - n * .014, n, [(-.013, -.034), (-.013, .008), (.012, .008), (.012, -.034)], frame_grey)
        for t in (.2, .8): rbox(hp, (.016, .022, .04), box(box.side(lerp(a, b, t), sash - .022), sash - .022) - V(.010, 0, 0), black, .003)
    seal(hp, cab, pane0, swings(rubber), .013, .008); seal(hp, cab, screen, rubber, .018, .010, closed=False); seal(hp, box, corner, ink, .024, .013)
    for l in windows: seal(hp, box, l, ink, .018, .010)
    for l in (upper, lower): seal(hp, box, l, gates(ink), .021, .011, closed=False)
    doorway(hp, cab, door); jamb(hp, [(box.tail(x, y), y) for x, y in ((0, lintel), (w, lintel), (w, foot), (0, foot))])
    #  Where the wide body stands out from the cab, a black lip up its edge.
    p, n = on(box, [(box.at[2] - .03, y) for y in np.linspace(.47, 1.52, 9)]); sweep(hp, p, n, [(-.011, -.004), (-.011, .010), (.011, .010), (.011, -.004)], trim)
    # ---- the gutter, then black rails down the side, into the arch, and round the back
    p, n = on(box, [(u, eave(u) - .006) for u in np.linspace(0, box.all, 70)]); sweep(hp, p, n, [(-.013, -.004), (-.013, .018), (.004, .024), (.012, .016), (.012, -.004)], trim, caps=False)
    for y in rails:
        gap = .515 * max(0, 1 - max(0, (y - hub) / .475) ** 2.6) ** (1 / 2.6) if y < .93 else 0; tail_end = [*np.linspace(box.at[3], box.at[4], 6), *([box.tail(.6, y), box.tail(w + .095, y)] if y != rails[1] else [box.tail(.80, y)])]
        if gap: strip(hp, box, [box.side(z, y) for z in np.linspace(step + .10, axle[1] - gap, 9)], y, ink, .024, .030); strip(hp, box, [box.side(z, y) for z in (axle[1] + gap, 1.9)] + tail_end, y, ink, .024, .030)
        else: strip(hp, box, [box.side(z, y) for z in np.linspace(step + .10, 1.9, 20)] + tail_end, y, ink, .024, .030)
    for a, sh in ((arch0, snout), (arch1, box)): flare(hp, sh, a, trim, .062, .05)
    for z in axle: well(hp, z=z, reach=.5, rise=.485); rbox(hp, (.26, .32, .014), (.87, .35, z + .53), rubber, .005, turn("x", -.06))
    handle(hp, cab, -.06, .985, swings); mirrors(hp)
    rbox(hp, (.17, .03, .50), (.86, .445, -.28), dull, .010); rbox(hp, (.15, .008, .46), (.87, .464, -.28), black, .003)      # the step up to the cab
    # ---- the front: two round lamps let in, a black mouth with bars, a black bumper
    rbox(hp, (.45, .25, .03), (.21, .76, -1.90), black, .008)
    for y in (.68, .72, .76, .80, .84): rbox(hp, (.40, .017, .045), (.197, y, -2.032), chrome, .006)
    rbox(hp, (.018, .22, .03), (.2, .76, -2.02), trim, .004)
    p, n = on(snout, dense(mouth, .05, False)); sweep(hp, p, n, [(-.018, -.03), (-.018, .02), (.018, .02), (.018, -.03)], ink)
    seal(hp, snout, eye, chrome, .013, .012)
    lathe(hp, [(-.008, .117), (.05, .121), (.13, .121)], chrome, 26, "z", (.63, .775, -2.012))      # each in a bright barrel, for the nose leans away above it
    lathe(hp, [(.03, .124), (.03, .03), (.032, .001)], black, 20, "z", (.63, .775, -1.975)); lamp(hp, hg, .63, .775, -2.02, .106, .08)
    lamp(hp, hg, .62, .617, -2.05, .04, .03, light=amber, rim=trim, lens=False)
    bumper(hp, -2.15, -1, -1.92, 1, look=scuffed, strip=False, tall=.095, y=.52); hooks(hp, .46, (-2.17, -1), (2.18, 1))
    # ---- lamps over both screens, each under its own hood, inside a black field
    for way, z in ((-1, box(0, 1.65)[2]), (1, box(box.all, 1.65)[2])):
        for x, light, look in ((.53, amber, "in"), (.69, tail, "out")):
            zz = box(box.nose(x, 1.654) if way < 0 else box.tail(x, 1.654), 1.654)[2]
            lathe(hp, [(-way * .01, .060), (way * .012, .060), (way * .014, .045)], ink, 20, "z", (x, 1.654, zz)); lamp(hp, hg, x, 1.654, zz + way * .022, .045, .016, way, light, trim, False)
            hoodlet = [[V(x + .056 * math.cos(a), 1.654 + .056 * math.sin(a), zz + way * d) for a in np.linspace(-.15, math.pi + .15, 11)] for d in (0, .06)]
            for flip in (1, -1): grid(hp, [[q + V(0, .002 * flip, 0) for q in r] for r in hoodlet], ink, normals=np.array([[V(math.cos(a), math.sin(a), 0) * flip for a in np.linspace(-.15, math.pi + .15, 11)]] * 2))
    # ---- the tail: a red lamp over an amber one over a clear one, the bumper, hinges
    for y, r, light in ((.835, .078, tail), (.70, .045, amber)):
        z = box(box.tail(.70, y), y)[2]; lathe(hp, [(-.01, r * 1.32), (.014, r * 1.28), (.018, r * 1.05)], ink, 24, "z", (.70, y, z)); lamp(hp, hg, .70, y, z + .024, r, .016, 1, light, trim, False)
    lathe(hp, [(-.01, .045), (.012, .042), (.016, .034), (.02, .001)], Look((.4, .39, .36), .25), 16, "z", (.55, .70, box(box.tail(.55, .70), .70)[2]))
    bumper(hp, 2.18, 1, 1.94, 2, look=scuffed, strip=False, tall=.095, y=.505)
    hs.join(); hp.join(); hg.join(); skin.both(hs); parts.both(hp); glass.both(hg); battered(skin, parts)
    # ---- one of each
    signs(skin, parts); rear_door(parts); stop_arm(parts); plate_z = 2.212
    rbox(parts, (.40, .125, .008), (0, .505, plate_z), Look((.62, .6, .52), .5, 0, 10, 2), .002)
    for x in (-.5, .1): wiper(parts, x, 1.155, cab(0, 1.155)[2] + .008, .95, .36, .3)
    aerial(parts, (-.70, 1.05, -1.05), .8)
    inner = Bag(); neck = cockpit(inner, (-.80, 1.98), 1.735, door=(-.57, .03)); benches(inner); underneath(inner)
    mast = (0.0, 1.80, 1.05); instrument(parts, glass, mast)
    return {"skin": skin, "parts": parts, "inner": inner, "glass": glass}, {"neck": list(neck), "mast": list(mast)}

hood = fold_up(.30, .045, -1.92, -.80, .03)
def worn(u, y, p):
    """Where the paint goes first: round the arch, at the sill, and under each rail, where water stands."""
    kicked = .85 * smooth(.70, .60, y) * smooth(.40, .26, abs(p[0])) if p[2] > 1.9 else 0       # the door's foot, by every boot
    return max(kicked, .9 * smooth(.1, .0, abs(math.hypot((p[2] - axle[1]) / .545, (y - hub) / .5) - 1)), .92 * smooth(.62, .48, y), .55 * smooth(.80, .60, y), *(.62 * smooth(.09, .02, r - y) for r in rails if y < r and p[2] > step + .05))
def battered(*bags):
    """What years at the curb did, each side its own: knocks in the skirt, a hood that no longer sits square."""
    for x, y, z, wide, tall, deep in ((1, .53, .52, .15, .085, .028), (1, .70, 1.93, .10, .10, .018), (-1, .52, .36, .11, .08, .024), (-1, .72, .78, .19, .07, .013), (1, .50, 2.02, .09, .16, .03), (-1, .54, -1.98, .12, .16, .022)):
        for b in bags:
            for p, n in zip(b.p, b.n):
                on_ = (p[..., 0] * x > .8) * np.exp(-((p[..., 1] - y) / tall) ** 2 - ((p[..., 2] - z) / wide) ** 2) * deep
                n[..., 1] -= on_ * 2 * (p[..., 1] - y) / tall ** 2; n[..., 2] -= on_ * 2 * (p[..., 2] - z) / wide ** 2; n /= np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-9); p[..., 0] -= x * on_
    for b in bags:
        for p in b.p:
            k = np.clip((p[..., 1] - .93) / .06, 0, 1) * np.clip((-.95 - p[..., 2]) / .5, 0, 1) * (np.abs(p[..., 0]) < .72); p[..., 1] += k * (.012 * p[..., 0] / .7 + .006)

def jamb(b, loop):
    """The black edge of the back door, and of the hole it leaves."""
    p, n = on(box, dense(loop, .1, False)); c = V(0, 1.08, p[0][2])
    sweep(b, p + (p - c) * V(.03, .012, 0), n, [(-.02, -.05), (-.02, .012), (.018, .012), (.018, -.05)], ink, caps=False)
    sweep(b, p - (p - c) * V(.045, .02, 0), n, [(-.012, -.035), (-.012, .010), (.012, .010), (.012, -.035)], gates(rubber), caps=False)
def mirrors(b):
    mirror(b, 1.0, 1.20, -.60); tube(b, [(.83, 1.29, -.52), (.98, 1.28, -.60)], .010, sheds(steel), 6)
    #  The large round ones on stalks off the wings, for whoever stands right in front.
    ball(b, (.082, .100, .036), (.86, 1.235, -1.712), dull, turn("x", .15), rings=8, sides=16); ball(b, (.072, .090, .026), (.86, 1.235, -1.692), Look((1, 1, 1), .05, 0, 9), turn("x", .15), rings=6, sides=16)
    tube(b, bent([(.74, .945, -1.60), (.85, 1.03, -1.68), (.86, 1.13, -1.72)], .05), .012, ink, 7); tube(b, [(.86, 1.12, -1.72), (.71, 1.0, -1.38)], .009, ink, 6)

def signs(skin, parts):
    """SCHOOL BUS in black on a pale board, over the screen and over the back door."""
    for way in (-1, 1):
        at = (lambda x, y: box(box.nose(abs(x), y), max(y, 1.612)) * V(1, 0, 1) + V(0, y, 0)) if way < 0 else (lambda x, y: box(box.tail(abs(x), y), y))
        surf = lambda x, y: at(x, y) * V(0, 1, 1) + V(x, 0, 0)
        uv = lambda p, n: np.stack([(3.3 + way * p[..., 0]) / S, (4.2 - p[..., 1]) / S], -1)
        patch(skin, surf, fillet([(-.435, 1.594), (.435, 1.594), (.435, 1.712), (-.435, 1.712)], .015), board, us=np.linspace(-.35, .35, 5), vs=[1.654], step=.14, offset=.012, out=lambda p: (0, 0, way), lip=.016, uv=uv)
        edge = [surf(x, y) for x, y in dense(fillet([(-.435, 1.594), (.435, 1.594), (.435, 1.712), (-.435, 1.712)], .015), .1)]; sweep(parts, np.array(edge) + V(0, 0, way * .012), [V(0, 0, way)] * len(edge), [(-.008, -.014), (-.008, .006), (.008, .006), (.008, -.014)], ink, closed=True)

def rear_door(b):
    """What is bolted on the back door: hinges, a long latch, a grab rail."""
    z = lambda y: float(box(box.all, y)[2])
    for y in (.755, 1.0, 1.47): tube(b, [(door_pin[0] + .010, y - .034, z(y) + .012), (door_pin[0] + .010, y + .034, z(y) + .012)], .012, steel, 8); rbox(b, (.046, .046, .010), (door_pin[0] - .026, y, z(y) + .010), gates(steel), .003); rbox(b, (.046, .046, .010), (door_pin[0] + .044, y, z(y) + .010), steel, .003)
    y = 1.035; rbox(b, (.09, .085, .022), (-.225, y, z(y) + .012), gates(black), .006); tube(b, bent([(-.225, y, z(y)), (-.225, y, z(y) + .055), (-.06, y - .012, z(y) + .055)], .02), .013, gates(chrome), 8)
    tube(b, bent([(.0, 1.03, z(1)), (.0, 1.03, z(1) + .045), (.205, 1.03, z(1) + .045), (.205, 1.03, z(1))], .02), .010, gates(steel), 7)
    rbox(b, (.5, .02, .06), (0, foot_y - .012, 2.055), dull, .005)
    #  Its inside, for when it stands open: a pressed panel, the bar one leans on, the lock and its rods.
    back = z(1) - .040; rbox(b, (.50, .115, .012), (0, 1.03, back - .004), gates(Look((.33, .31, .25), .6, .3)), .005); rbox(b, (.50, .070, .012), (0, .638, back - .004), gates(Look((.33, .31, .25), .6, .3)), .005)
    tube(b, bent([(-.21, 1.03, back), (-.21, 1.03, back - .06), (.21, 1.03, back - .06), (.21, 1.03, back)], .025), .013, gates(chrome), 8); rbox(b, (.075, .10, .035), (-.235, 1.03, back - .018), gates(black), .006)
    for y0, y1 in ((.62, .98), (1.08, 1.54)): tube(b, [(-.283, y0, back - .008), (-.283, y1, back - .008)], .007, gates(steel), 6)
    for y in (.755, 1.0, 1.47): rbox(b, (.05, .046, .012), (.27, y, back - .004), gates(steel), .003)
foot_y = tail_door[1]

def stop_arm(b):
    """An eight-sided STOP sign on a bent arm, folded forward along the left side about a hinge near the tail."""
    x, z = arm_pin; y = 1.125; r = .215; made = Bag(); t = turn("y", -math.pi / 2)       # its face, drawn looking +z, turned to look -x
    ring = lambda q: [(q * math.cos(a), q * math.sin(a)) for a in np.linspace(math.pi / 8, 2 * math.pi + math.pi / 8, 8, endpoint=False)]
    for face in (1, -1):
        for q, off, look in ((r, .009, white), (r - .019, .0125, red)):
            c = [(p[0], p[1], off * face) for p in ring(q)]; made.add([[(0, 0, off * face), c[k], c[(k + 1) % 8]] for k in range(8)], np.tile([0., 0, face], (24, 1)), arms(look))
        l = letters("STOP", .172); made.add(np.concatenate([l * V(face, 1.12), np.full((*l.shape[:2], 1), .0165 * face)], -1), np.tile([0., 0, face], (len(l) * 3, 1)), arms(white))
        #  Two lamps on it, which burn with the brakes.
        for s in (-1, 1): lathe(made, [(face * .008, .03), (face * .024, .028), (face * .026, .02)], arms(ink), 14, "z", (0, s * .165, 0)); lamp(made, Bag(), 0, s * .165, face * .026, .021, .012, face, tail, arms(ink), False)
    e = [(p[0], p[1]) for p in ring(r)]; made.add([[(*e[k], a), (*e[(k + 1) % 8], a), (*e[(k + 1) % 8], c)] for k in range(8) for a, c in ((-.009, .009),)] + [[(*e[k], -.009), (*e[(k + 1) % 8], .009), (*e[k], .009)] for k in range(8)], None, arms(ink))
    for a in made.a: a[..., 6] = ARM / 255
    b.extend(made, t, (x - .002, y, z - .335))
    for dy in (-.05, .05): tube(b, [(x, y + dy, z), (x, y + dy, z - .17)], .015, arms(ink), 7)
    rbox(b, (.030, .20, .06), (x, y, z), arms(ink), .006); rbox(b, (.012, .30, .10), (x + .046, y, z), ink, .004); tube(b, [(x, y - .125, z), (x, y + .125, z)], .014, steel, 8)
    for dy in (-.115, .115): rbox(b, (.05, .03, .06), (x + .024, y + dy, z), ink, .006)

def benches(b):
    """Three empty benches a side."""
    for z in (.68, 1.12, 1.56):
        for s in (-1, 1):
            rbox(b, (.56, .12, .36), (s * .43, .98, z - .08), vinyl, .03, steps=1); rbox(b, (.56, .50, .09), (s * .43, 1.17, z + .13), vinyl, .03, turn("x", .12), steps=1); rbox(b, (.50, .40, .012), (s * .43, 1.165, z + .182), seat_back, .004, turn("x", .12))
            for x in (.2, .66): block(b, (.028, .34, .03), (s * x, .75, z + .08), steel); block(b, (.028, .34, .03), (s * x, .75, z - .20), steel)
            tube(b, bent([(s * .2, 1.38, z + .165), (s * .2, 1.445, z + .172), (s * .66, 1.445, z + .172), (s * .66, 1.38, z + .165)], .03, 2), .010, steel, 5)
    rbox(b, (.20, .012, 2.0), (0, .607, .98), black, .003)
    rbox(b, (1.6, .4, .02), (0, .80, .40), Look((.05, .045, .04), .9), .005)

def lines(s):
    pin = lambda view, at: s.groove(view, [(at[0] + .004 * np.cos(a), at[1] + .004 * np.sin(a)) for a in np.linspace(0, 6.283, 8, endpoint=False)], .004, .6, True, 0)
    side = lambda pts, **k: s.groove("side", pts, **k)
    # the nose: the hood's cut runs down over the wing; vents behind the arch
    side([(-.79, .895), (-1.88, .865)], wide=.009); s.groove("top", [(-.90, 0), (-.90, .9)], .012, .9, worn=.3)
    for k in range(6): s.groove("top", [(-.95 - .03 * k, .38), (-.95 - .03 * k, .56)], .011, .8, worn=.2)
    s.groove("top", [(-.86, .69), (-1.74, .655), (-1.80, .60), (-1.80, 0)], .012, 1, worn=.5)
    # the cab's door and its window's frame
    side([(-.60, .47), (-.60, 1.03), (-.565, 1.07), (-.305, 1.525), (.05, 1.525), (.05, .47)]); side([(-.60, .5), (.05, .5)], wide=.007); side([(-.60, 1.045), (.05, 1.045)], wide=.005, deep=.6, worn=.3)
    s.press("side", fillet([(-.55, .60), (-.55, .94), (0, .94), (0, .60)], .05), -.14, .012)
    # one black band round the windows, in which the paint shows as thin posts
    s.paint("side", fillet([(panes[0][0] - .035, 1.07), (panes[0][0] - .035, 1.572), (panes[-1][1] + .035, 1.572), (panes[-1][1] + .035, 1.07)], .05))
    from maps import N
    for (_, a), (b, _) in zip(panes, panes[1:]):
        m = (a + b) / 2; lo, hi = s.place("side", [(m - .0115, 1.556), (m + .0115, 1.086)]); s.ink[int(lo[1]):int(hi[1]) + 1, int(round(lo[0])):int(round(hi[0])) + 1] = 0
    # seams between the panels, one a window, and their rivets
    for z in (.6475, 1.0825): side([(z, .46), (z, .92 if z > 1 else .98)], wide=.006, deep=.8, worn=.55)
    side([(.18, 1.612), (1.95, 1.612)], wide=.006, deep=.75, worn=.4); side([(1.965, .48), (1.965, 1.72)], wide=.006, deep=.8, worn=.5)
    for z in np.arange(.2, 1.96, .11): pin("side", (z, 1.635))
    for z in np.arange(.2, .82, .11): pin("side", (z, .845)); pin("side", (z, .655))
    for z in (.57, .62): [pin("side", (z, y)) for y in np.arange(.68, .96, .09)]
    # the skirt under the rails: its seam, a hatch with two latches, the fuel flap
    side([(.12, .575), (.84, .575)], wide=.007, worn=.9); s.groove("side", fillet([(.235, .47), (.235, .558), (.50, .558), (.50, .47)], .012), .006, .9, True, worn=.9)
    for z in (.29, .445): s.dot("side", (z, .515), .010, .8)
    s.groove("side", fillet([(1.80, .85), (1.80, .955), (1.93, .955), (1.93, .85)], .02), .005, .9, True)
    # the back: the door, a panel pressed in its foot, rivets round the corners
    w, y0, y1 = tail_door; s.groove("tail", [(w, y0), (w, y1)], .012); s.groove("tail", [(0, y1), (w, y1)], .012); s.groove("tail", [(0, y0), (w, y0)], .012)
    s.groove("tail", [(.805, .48), (.805, 1.72)], .006, .8, worn=.5); s.groove("tail", [(.37, 1.06), (.805, 1.06)], .005, .7, worn=.35)
    for y in np.arange(.62, 1.56, .11): pin("tail", (.785, y)); pin("tail", (.385, y))
    # the black field round the lamps over both screens
    for view in ("tail", "nose"): s.paint(view, fillet([(.45, 1.60), (.45, 1.708), (.765, 1.708), (.765, 1.60)], .03)); s.press(view, fillet([(.45, 1.60), (.45, 1.708), (.765, 1.708), (.765, 1.60)], .03), -.3, .01)
    # the words, on a free part of the sheet
    k = 3; t = letters("SCHOOL BUS", .118) * (1.08, 1.0) + (2.2, 1.653); lo, hi = s.place("tail", [t.reshape(-1, 2).min(0), t.reshape(-1, 2).max(0)]); x0, x1 = int(min(lo[0], hi[0])) - 2, int(max(lo[0], hi[0])) + 3; r0, r1 = int(min(lo[1], hi[1])) - 2, int(max(lo[1], hi[1])) + 3
    gx, gy = np.meshgrid(x0 + (np.arange((x1 - x0) * k) + .5) / k, r0 + (np.arange((r1 - r0) * k) + .5) / k); full = np.zeros(gx.shape, bool)
    for tri in t:
        a, b, c = s.place("tail", tri); e = lambda p, q: (q[0] - p[0]) * (gy - p[1]) - (q[1] - p[1]) * (gx - p[0]); d = np.stack([e(a, b), e(b, c), e(c, a)]); full |= (d >= -1e-6).all(0) | (d <= 1e-6).all(0)
    s.ink[r0:r1, x0:x1] = np.maximum(s.ink[r0:r1, x0:x1], full.reshape(r1 - r0, k, x1 - x0, k).mean((1, 3)))
