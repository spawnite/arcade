"""The storm instrument on every rack: a hard case whose lids fall open, a
mast that climbs out of it, a head that watches the funnel, wind cups on top.
Built folded, about its own foot. The shader opens it (carData.ts):
rig 4 and 5 the mast's two tubes, 6 the cups, 7 the head, 8 the lids, 16 what stays:
the tray and the mast's foot, folded away with the rest where the instrument is hidden."""
from parts import *

half, floor, top = .225, .10, .345           # the case
pivot, hub_y = .13, .27                      # the head's pivot and the cups' hub, folded
shell = Look((.17, .165, .15), .55, .6, 1); pale = Look((.42, .4, .34), .6, .5); burn = Look((1, 1, 1), .3, 0, 11); eye = Look((1, 1, 1), .1, 0, 12); tint = jacket

def instrument(b, glass, foot):
    made = Bag(); box = lambda size, at, look, r=.01, t=None, rig=16: rbox(made, size, at, look.but(rig=rig), r, t)
    # the tray, its corners, latches and feet
    box((half * 2, floor, .42), (0, floor / 2, 0), shell, .012)
    for x in (-1, 1):
        for z in (-1, 1): box((.05, floor + .012, .05), (x * (half - .02), floor / 2, z * .19), black, .008)
        box((.012, .035, .07), (x * (half + .006), floor * .62, 0), steel, .004)
    box((half * 2 - .03, .01, .38), (0, floor + .001, 0), black, .003)
    # two lids that meet in the middle
    for s in (-1, 1):
        tall = top - floor; mid = floor + tall / 2; wide = half - .004
        box((wide, .012, .42), (s * (.004 + wide / 2), top - .006, 0), shell, .004, rig=8); box((.012, tall, .42), (s * (half - .006), mid, 0), shell, .004, rig=8)
        for z in (-1, 1): box((wide, tall, .012), (s * (.004 + wide / 2), mid, z * .204), shell, .004, rig=8); box((.045, tall + .01, .045), (s * (half - .018), mid + .004, z * .193), black, .008, rig=8)
        box((.05, .006, .424), (s * .1, top + .002, 0), tint, .002, rig=8); box((.05, tall, .005), (s * .1, mid, .211), tint, .002, rig=8); box((.05, tall, .005), (s * .1, mid, -.211), tint, .002, rig=8)
        for z in (-.12, .12): box((.03, .03, .012), (s * .02, mid + .05, .212 * (1 if z > 0 else -1)), steel, .004, rig=8)
        box((wide - .03, .01, .37), (s * (.012 + wide / 2), top - .018, 0), black, .003, rig=8)
    # the mast: a foot that stays, two tubes that slide
    tube(made, [(0, .02, 0), (0, .2, 0)], .034, dull.but(rig=16), 14); lathe(made, [(.17, .034), (.17, .044), (.2, .044), (.2, .034)], black.but(rig=16), 14, "y")
    tube(made, [(0, .01, 0), (0, .2, 0)], .026, steel.but(rig=4), 12); lathe(made, [(.17, .026), (.17, .037), (.2, .037), (.2, .026)], black.but(rig=4), 12, "y")
    tube(made, [(0, .01, 0), (0, .2, 0)], .019, steel.but(rig=5), 10)
    # the head: a shallow dish on a yoke, its lens out front, its box behind
    h = Bag(); r = .235; w = lambda q: -.075 - .07 * (q / r) ** 2
    back = [[V(q * math.cos(a), q * math.sin(a), w(q) + .01) for a in np.linspace(0, 2 * math.pi, 28, endpoint=False)] for q in (.002, .08, .14, r)]
    grid(h, back, pale, closed=True, normals=np.array([[unit(V(math.cos(a) * q * 3, math.sin(a) * q * 3, 1)) for a in np.linspace(0, 2 * math.pi, 28, endpoint=False)] for q in (.002, .08, .14, r)]))
    lathe(h, [(w(r) + .012, r + .008), (w(r) - .008, r + .008), (w(r) - .008, r - .002)], tint, 28, "z")
    rows = [[V(q * math.cos(a), q * math.sin(a), w(q) - .001) for a in np.linspace(0, 2 * math.pi, 28, endpoint=False)] for q in (.03, .08, .13, r - .003)]
    grid(h, rows, Look((.42, .4, .36), .35, .2, 1), closed=True, normals=np.array([[unit(V(-math.cos(a) * q * 3, -math.sin(a) * q * 3, -1)) for a in np.linspace(0, 2 * math.pi, 28, endpoint=False)] for q in (.03, .08, .13, r - .003)]))
    for a in (.5, 2.6, 4.71): tube(h, [(.15 * math.cos(a), .15 * math.sin(a), w(.15)), (.03 * math.cos(a), .03 * math.sin(a), -.235)], .005, dull, 5)
    tube(h, [(0, 0, -.2), (0, 0, -.262)], .04, black, 16); ball(h, (.036, .036, .02), (0, 0, -.262), eye, rings=6, sides=14)
    rbox(h, (.15, .13, .13), (0, 0, .015), shell, .014); rbox(h, (.11, .05, .01), (0, .02, .082), burn, .003); rbox(h, (.09, .012, .012), (0, -.035, .082), black, .003)
    for s in (-1, 1): rbox(h, (.014, .1, .05), (s * .086, -.03, 0), dull, .005); rbox(h, (.022, .03, .03), (s * .094, 0, 0), steel, .006)
    tube(h, bend([(.04, -.05, .08), (.05, -.14, .09), (.01, -.17, .02)], .04), .006, black, 5)
    made.extend(h, move=(0, pivot, 0), rig=7)
    # the cups, over the lamp that burns in the driver's color
    c = Bag(); tube(c, [(0, -.2, 0), (0, .02, 0)], .01, steel, 8)
    lathe(c, [(-.15, .02), (-.148, .062), (-.135, .064), (-.134, .058)], black, 16, "y"); lathe(c, [(-.134, .058), (-.05, .058), (-.03, .04), (-.026, .001)], burn, 16, "y")
    ball(c, (.026, .024, .026), (0, .004, 0), black, rings=5, sides=10)
    for k in range(3):
        a = 2 * math.pi * k / 3; t = turn("y", a); tube(c, [t @ V(.02, 0, 0), t @ V(.29, 0, 0)], .007, steel, 6)
        for face, rr, look in ((1, .082, tint), (-1, .075, black)):
            rows = []; ns = []
            for i in range(6):
                g = math.pi / 2 * i / 5; ring = [V(rr * math.cos(g) * math.cos(m), rr * math.cos(g) * math.sin(m), rr * math.sin(g)) for m in np.linspace(0, 2 * math.pi, 14, endpoint=False)]
                rows.append([t @ (q + V(.33, 0, 0)) for q in ring]); ns.append([t @ unit(q) * face for q in ring])
            grid(c, rows, look, closed=True, normals=np.array(ns))
    made.extend(c, move=(0, hub_y, 0), rig=6)
    # the glow about the lamp: a card the shader turns to the lens
    at = V(0, hub_y - .09, 0); card = Bag(); corners = [(0, 0), (1, 0), (1, 1), (0, 1)]
    card.add([[at + V((u - .5) * 1e-3, (v - .5) * 1e-3, 0) for u, v in (corners[i] for i in t)] for t in ((0, 1, 2), (0, 2, 3))], np.tile([0., 0, 1], (6, 1)), Look((1, 1, 1), .5, 0, 4, 6), np.array([[corners[i] for i in t] for t in ((0, 1, 2), (0, 2, 3))], float)); glass.extend(card, move=foot)
    b.extend(made, move=foot)
