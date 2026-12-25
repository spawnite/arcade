"""blender -b --factory-startup -P src/views/car/model/cow.py : the cow the storm carries, cow-fly.bin.
One head, two cows: `rest` lies across the farm pickup's bed and looks back at whoever follows (farm_top.py), `fly` is
in the air. x right, y up."""
import os, sys
here = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, here); sys.dont_write_bytecode = True
from parts import *
import gear, kit
from gear import blob, tris_of, over, HIDE

hide = Look((1, 1, 1), .5, .3, HIDE); skin_pink = Look((.50, .25, .21), .5); inky = Look((.022, .02, .019), .55)
hoof = Look((.05, .037, .028), .5)
EAR, OTHER_EAR = 34, 35                               # gear.ts may flick them, each about its root
low = lambda *d: np.minimum.reduce(d)

#  ---- the head, in its own space: the middle of the skull at 0, looking along +z, 1 for the cow in the truck
def skull(m):
    """Cross sections down the poll, orbit, cheekbone, jaw and muzzle."""
    # Height, half width, back and front. The jaw recedes under the cheek.
    sections = [
        (.185, .048, -.042, .030), (.176, .080, -.054, .058),
        (.151, .097, -.082, .091), (.108, .112, -.102, .135),
        (.068, .120, -.109, .161), (.035, .116, -.112, .180),
        (.000, .116, -.102, .199), (-.045, .118, -.071, .225),
        (-.082, .115, -.035, .253), (-.110, .103, -.012, .276),
        (-.129, .096, .044, .315), (-.150, .094, .097, .340),
        (-.169, .094, .130, .348), (-.188, .088, .155, .339),
        (-.198, .078, .177, .322), (-.205, .074, .184, .310),
        (-.215, .073, .197, .320), (-.232, .059, .213, .307),
        (-.243, .031, .229, .285)]
    rings = []
    for y, width, back, front in sections:
        middle = (back + front) / 2
        ring = []
        for x, z in ellipse(0, 0, 1, 1, 2.0 if y < -.12 else 2.45, 32):
            # Hollow below the orbit and a flat plane down the nose.
            taper = max(z, 0) * max(0, 1 - abs(y + .05) / .11)
            ring.append(V(x * width * (1 - .25 * taper), y, middle + z * (front - middle)))
        rings.append(ring)
    faces = []
    for upper, lower in zip(rings, rings[1:]):
        for i in range(len(upper)):
            faces.extend([(upper[i-1], upper[i], lower[i]), (upper[i-1], lower[i], lower[i-1])])
    for i in range(1, len(ring) - 1):
        faces.extend([(rings[0][0], rings[0][i+1], rings[0][i]), (ring[0], ring[i], ring[i+1])])
    m.add(faces, None, hide)
    ball(m, (.023, .015, .046), (.002, .176, .029), hide, turn("x", .17), rings=6, sides=12)
    for side in (-1, 1):
        ball(m, (.030, .022, .049), (side * .094, .064, .110), hide, turn('x', .34), rings=8, sides=12)
        ball(m, (.044, .075, .088), (side * .078, -.059, .081), hide, turn("x", .38), rings=8, sides=12)
        ball(m, (.043, .046, .052), (side * .056, -.151, .283), hide, rings=8, sides=14)

def head_dark(q):
    """A single broken blaze that runs down the bridge and widens at the lip."""
    x, y, z = np.moveaxis(q, -1, 0)
    blaze = np.interp(y, [-.20, -.13, -.08, -.025, .04, .09, .15, .19],
                      [.098, .077, .042, .039, .076, .070, .084, -.015])
    patch = 3.4 * low(abs(x - .015 * np.sin(y * 28) - .017 * np.exp(-((y - .042) / .044)**2)) - blaze + .70 * np.maximum(.040 - z, 0),
               y + .134 + .55 * (.14 - z), .190 - y)
    # Let the blaze continue past the visible eye to the cheekbone.
    cheek = np.hypot((y - .036) * 1.25, z - .147 - .18*y) - .099
    patch = np.minimum(patch, 5 * np.maximum(cheek, .014 - x))
    pigment = low(z - .295, -.131 - y, y + .203, .006 - x)
    return np.maximum(patch, pigment * 7)

def part_of_head(q):
    return (q[..., 1] > -.25) & (q[..., 2] > -.13) & (np.abs(q[..., 0]) < .20)

def head_nose(q):
    x, y, z = np.moveaxis(q, -1, 0)
    # Dark pigment breaks up the lower edge of the soft pink nose.
    fleck = np.hypot(x + .021, y + .197) - .020 + .005 * np.sin(160*x)
    return 3 * low(z - .253 - 1.8*x*x, -.111 - y + .006 * np.sin(80*x), y + .199, fleck)

def pinna(ear, side, level, furred):
    """The upper edge rolls forward as the tip curls back."""
    sections = [(-.024, .006, .014), (.012, .035, .029), (.054, .054, .050),
                (.092, .062, .058), (.119, .065, .054), (.140, .065, .041), (.154, .063, .025), (.158, .060, .006)]
    profile = [(1, .011), (.78, .033), (.47, .010), (0, -.012), (-.5, .003),
               (-.86, .019), (-1, .005), (-.65, -.016), (0, -.027), (.68, -.012)]
    if level:
        sections = [sections[i] for i in (0, 2, 4, 7)]
        profile = [profile[i] for i in (1, 3, 5, 8)]
    if level == 2:
        sections = [sections[i] for i in (0, 1, 3)]
    rows = []
    for x, y, width in sections:
        # One ear listens to the side. The other hangs low.
        lift = y - (.39 * x if side < 0 else 0)
        roll = (x * 4 - .12) * side
        row = []
        for h, depth in profile:
            curl = (depth + .013 * h) * min(1, width * 36)
            row.append(V(x * side, lift + h * width * math.cos(roll) - curl * math.sin(roll),
                         curl * math.cos(roll) + h * width * math.sin(roll) + .35*x - 4*max(0, x-.07)**2))
        rows.append(row)
    for row, sign in ((rows[0], -side), (rows[-1], side)):
        cap = [[row[0], row[i], row[i+1]] for i in range(1, len(row)-1)]
        ear.add(cap if sign > 0 else np.array(cap)[:, ::-1], None, hide if furred else inky)
        if furred:
            ear.uv[-1][...] = (.95, 0)
    for j in range(len(profile)):
        inside = (2 <= j <= 5 if level == 0 else j in (1, 2)) and level < 2
        faces = []
        for a, c in zip(rows, rows[1:]):
            faces.extend([(a[j-1], c[j-1], c[j]), (a[j-1], c[j], a[j])])
        if side > 0:
            faces = np.array(faces)[:, ::-1]
        ear.add(faces, None, Look((.164, .084, .064), .85) if inside else hide if furred else inky)
        if furred and not inside:
            ear.uv[-1][...] = (.95, 0)

    if side < 0 and furred:
        tag = Look((.54, .285, .036), .6)
        block(ear, (.041, .047, .004), (-.095, -.030, .062), tag, turn("z", -.21))
        block(ear, (.016, .026, .004), (-.090, .001, .061), tag)
        if not level:
            ball(ear, (.006, .006, .003), (-.090, .010, .064), inky, rings=3, sides=6)
    if not level:
        # Small groups of pale hairs along the lower fold.
        for x, y, length in ((.036, .022, .020), (.048, .013, .016), (.056, .014, .026), (.069, .011, .018), (.084, .016, .026), (.106, .019, .015)):
            root = V(side*x, y - (.39*x if side < 0 else 0), .014 + (.46 if side < 0 else .12)*x)
            tuft = [root, root + V(side*.009, .002, 0), root + V(side*.017, length, .002)]
            ear.add([tuft if side > 0 else tuft[::-1]], None, Look((.26,.185,.135)))

def features(b, made, level=0, furred=False):
    """Lay the lids and nostrils on the finished surface, including the lighter meshes."""
    tree = BVHTree.FromPolygons([Vector(p) for p in made.reshape(-1, 3)], [(i, i + 1, i + 2) for i in range(0, made.size // 3, 3)], all_triangles=True)
    def surface(center, normal, u, v, height):
        p = center + V(normal[2]*u, v, -normal[0]*u)
        hit = tree.ray_cast(Vector(p + normal * .3), Vector(-normal), .6)[0]
        return (np.array(hit) if hit is not None else p) + normal * height

    for side in (-1, 1):
        ear = Bag()
        pinna(ear, side, level, furred)
        b.extend(ear, move=(side * .108, .040, -.020), rig=EAR if side < 0 else OTHER_EAR)
        if level == 2:
            continue
        for eye in (True, False):
            normal = unit(V(side * .77, 0, .64) if eye else V(side * .76, 0, .65))
            center = V(side * .097, .028, .138) if eye else V(side * .067, -.154, .319)
            def point(u, v, h):
                return surface(center, normal, side*u, v, h)
            if eye:
                outline = [(-.027,-.002), (-.018,.006), (-.008,.009), (.005,.009), (.017,.006), (.025,.002),
                           (.016,-.007), (.003,-.011), (-.010,-.011), (-.018,-.008)]
                layers = [(1.49, .001), (1.21, .008), (1, .006), (.55, .009)]
                colors = [Look((.155,.129,.099)), inky, Look((.135,.064,.026), .12), Look((.007,.004,.003), .09)]
            else:
                outline = [(-.012,-.012), (-.009,-.004), (-.015,.003), (-.016,.009),
                           (-.010,.016), (.014,.021), (.018,.013), (.013,.001), (.004,-.013), (-.004,-.020)]
                layers = [(1.38, .001), (1.10, .008), (1, .007), (.64, .005)]
                colors = [Look((.31,.133,.106), .38), Look((.20,.075,.060), .3), Look((.061,.020,.017), .6), Look((.014,.007,.006))]
            if level and furred:
                layers = [(1.42, .001), (1, .005)] if eye else [(1, .007), (.58, .007)]
                colors = [colors[0], colors[-1]] if eye else colors[-2:]
            elif level:
                layers, colors = [(1, .004)], colors[-1:]
            rows = [[point(u*scale, v*scale, height) for u,v in outline] for scale,height in layers]
            mid = point(0, 0, .011 if eye else .009 if level and furred else .0055)
            for j, row in enumerate(rows):
                faces = []
                for i in range(len(row)):
                    if j+1 == len(rows):
                        faces.append([row[i-1], row[i], mid])
                    else:
                        inner = rows[j+1]
                        faces.extend([[row[i-1], row[i], inner[i]], [row[i-1], inner[i], inner[i-1]]])
                if side > 0:
                    faces = np.array(faces)[:, ::-1]
                b.add(faces, None, colors[j])
                if eye and furred:
                    # The sky catches the upper iris and the lower fold. Leave the pupil and lash dark.
                    height = b.p[-1][..., 1] - center[1]
                    if j == 0:
                        fold = np.clip(-height / .012, 0, 1)
                        b.a[-1][..., :3] = np.sqrt(V(.155, .129, .099) + fold[..., None] * V(.17, .15, .12))
                    if j == 2:
                        sky = np.clip((height - .001) / .006, 0, 1)
                        b.a[-1][..., :3] = np.sqrt(V(.135, .064, .026) + sky[..., None] * V(.19, .26, .33))
            if eye and not level:
                # The upper lid shades the iris. Its outer corner falls away from the brow.
                lid = [point(u, v, .010) for u, v in outline[:6]]
                tube(b, lid, .0026, Look((.012,.009,.007), .65), 4)
            if eye and (not level or furred):
                ball(b, (.007, .0033, .0058), point(-.006, .0025, .012), Look((.94, .96, .99), .08), rings=3, sides=6)
    if not level:
        lip = [surface(V(0, -.203, .256), V(math.sin(angle), 0, math.cos(angle)), 0, -.002*angle**2, .003)
               for angle in np.linspace(-1.2, 1.2, 17)]
        tube(b, lip, .0034, Look((.070, .035, .030), .7), 4)
        a = lip[-3]
        tube(b, [a, a + V(.044, .001, .019), a + V(.082, -.022, .038), a + V(.100, -.060, .044)], .0033, Look((.62, .42, .12), .8), 4)
        ball(b, (.022, .006, .006), a + V(.108, -.076, .046), Look((.62, .40, .10), .85), turn("z", -1.14), rings=3, sides=5)

def put_head(m, b, at, turned, size, level=0, furred=False):
    h = Bag(); skull(h); m.extend(h, turned * size, at); own = lambda p: (p - np.array(at)) @ turned / size      # back into the head's own space
    def rest_of(made): f = Bag(); features(f, own(made), level, furred); b.extend(f, turned * size, at)
    return own, rest_of

def patches(p, spots): return np.maximum.reduce([r - np.linalg.norm((p - np.array(at)) / np.array(wide), axis=-1) for at, r, wide in spots])

def rest():
    b, m = Bag(), Bag(); at = V(-.50, .745, .110); turned = turn("z", .09) @ turn("y", -.04) @ turn("x", .06)
    for r, c in (((.50, .27, .26), (.06, .30, 0)), ((.25, .26, .25), (.42, .30, 0)), ((.25, .28, .235), (-.30, .33, 0)), ((.2, .07, .06), (-.2, .56, 0)), ((.3, .05, .05), (.2, .555, 0)), ((.06, .07, .16), (.44, .5, 0)), ((.15, .15, .14), (-.44, .3, 0))): ball(m, r, c, hide, rings=14, sides=24)
    limb(m, [(-.32, .42, .0), (-.43, .55, .0), (-.495, .66, .03)], [.23, .185, .145], hide, 16)
    #  Hooks and pins, a spine, a shoulder, ribs and a brisket: what is under a real cow's hide.
    limb(m, [(.52, .535, 0), (.30, .575, 0), (0, .592, 0), (-.24, .600, 0)], [.040, .036, .034, .036], hide, 8)
    for s in (1, -1):
        ball(m, (.105, .055, .080), (.31, .462, s * .150), hide, rings=6, sides=10); ball(m, (.060, .065, .055), (.585, .420, s * .10), hide, rings=6, sides=10)
        limb(m, [(-.235, .545, s * .085), (-.290, .400, s * .215), (-.350, .250, s * .235)], [.060, .062, .070], hide, 10)
        for i in range(4): x = -.09 + .085 * i; limb(m, [(x - .02, .50, s * .155), (x, .38, s * .246), (x + .03, .25, s * .262)], [.012, .017, .012], hide, 6)
        ball(m, (.060, .055, .050), (-.53, .105, s * .275), hide, rings=6, sides=10); ball(m, (.052, .050, .045), (.115, .085, s * .345), hide, rings=6, sides=10)
    limb(m, [(-.50, .56, .06), (-.50, .40, .05), (-.52, .26, .02)], [.050, .060, .070], hide, 10)
    for s in (1, -1):
        ball(m, (.21, .19, .1), (.36, .22, s * .22), hide, turn("z", .5), rings=9, sides=16); limb(m, [(.25, .13, s * .29), (.1, .075, s * .345), (.28, .055, s * .36), (.4, .05, s * .355)], [.085, .06, .046, .042], hide, 12)
        limb(m, [(-.32, .22, s * .19), (-.52, .1, s * .27), (-.6, .085, s * .27)], [.1, .068, .06], hide, 12); limb(m, [(-.6, .07, s * .28), (-.42, .05, s * .32), (-.34, .05, s * .325)], [.055, .045, .042], hide, 10)
    f = Bag()
    own, finish = put_head(m, f, at, turned, 1.12, 0 if kit.detail[0] == 1 else 1, True)
    k = blob(b, m, hide, .0105, 2, 3520)
    # Keep the crown at the same packed height after both decimations.
    p = b.p[k]
    crown = p[..., 1]
    crown += np.clip((crown - .915) / (crown.max() - .915), 0, 1) * (.9598 - crown.max())
    solid = tris_of(b)
    finish(solid)
    q = own(p)
    #  gear.ts draws both edges, at .5: how deep inside a dark patch, how far down the pink nose.
    is_head = part_of_head(q)
    body = patches(p, (((.5, .42, .12), .2, 1), ((.03, .56, .1), .17, 1), ((-.24, .3, .27), .1, 1), ((.12, .42, -.27), .2, 1), ((-.3, .34, -.24), .15, 1), ((.52, .2, -.2), .13, 1), ((.30, .24, .33), .055, 1), ((-.10, .20, .27), .045, 1), ((.20, .30, .30), .04, 1)))
    dark = np.where(is_head, head_dark(q), body); nose = np.where(is_head, head_nose(q), -1)
    b.uv[k] = np.stack([np.clip(.5 + dark * 3 + np.where(is_head, .05, .13) * (np.sin(p[..., 0] * 31 + p[..., 1] * 23) * np.cos(p[..., 2] * 27) + .6 * np.sin(p[..., 0] * 57 - p[..., 1] * 49 + p[..., 2] * 38)), 0, 1), np.clip(.5 + nose * 5, 0, 1)], -1); b.a[k][..., 7] = np.where(nose > .01, .16, b.a[k][..., 7]); b.extend(f)       # a wet nose
    for z, x in ((-.33, -.31), (.33, -.31), (-.36, .43), (.36, .43)): ball(b, (.056, .044, .050), (x, .043, z), hoof, rings=5, sides=9)
    ball(b, (.12, .07, .09), (.17, .1, .24), skin_pink, rings=5, sides=10)
    for x in (.1, .23): limb(b, [(x, .075, .31), (x - .005, .035, .345)], [.017, .012], skin_pink, 5)
    t = Bag(); limb(t, [(.640, .475, .0), (.690, .425, .035), (.705, .33, .10), (.675, .21, .19), (.635, .135, .25)], [.040, .030, .021, .016, .015], hide, 8); tuft = Bag(); limb(tuft, [(.640, .150, .24), (.600, .085, .295), (.545, .050, .335)], [.017, .042, .010], hide, 7)
    for g, u in ((t, .0), (tuft, .95)):
        for x in g.uv: x[...] = (u, 0)
        b.extend(g)
    for z in (-.2, .2): block(b, (1.15, .035, .05), (0, .012, z), dull)
    over(b, solid, .27, .43); over(b, solid, -.16, .42); return b

#  ---- in the air: life size, her nose at -z, the middle of her barrel at 0
legs = (((.22, -.16, -.46), (.26, -.50, -.68), (.27, -.68, -.65), (.28, -.86, -.80)), ((-.22, -.16, -.40), (-.26, -.52, -.42), (-.27, -.70, -.32), (-.28, -.89, -.36)),
        ((.22, -.08, .58), (.27, -.42, .64), (.27, -.58, .88), (.28, -.80, 1.06)), ((-.22, -.08, .54), (-.27, -.45, .50), (-.27, -.66, .66), (-.28, -.90, .72)))
tail_at = V(0, .27, .72), V(0, .35, .98), V(.04, .30, 1.20), V(.06, .12, 1.36), V(.05, -.03, 1.44)
def along(p, line):
    """How far down a line of points each corner lies, 0 to 1, and how far off it."""
    line = [np.array(x, float) for x in line]; long = [np.linalg.norm(b - a) for a, b in zip(line, line[1:])]; best, far_ = np.zeros(p.shape[:-1]), np.full(p.shape[:-1], 9.0); done = 0
    for a, b, l in zip(line, line[1:], long): t = np.clip(((p - a) @ (b - a)) / l ** 2, 0, 1); d = np.linalg.norm(p - a - t[..., None] * (b - a), axis=-1); best = np.where(d < far_, (done + t * l) / sum(long), best); far_ = np.minimum(d, far_); done += l
    return best, far_

def fly(level=1):
    b, m, f = Bag(), Bag(), Bag(); at = V(0, .33, -.95); turned = turn("y", math.pi) @ turn("x", -.06); kit.detail[0] = 1.0
    for r, c in (((.39, .43, .60), (0, -.04, .08)), ((.33, .35, .28), (0, .04, .58)), ((.31, .41, .32), (0, -.03, -.40)), ((.08, .06, .60), (0, .345, .08)), ((.27, .07, .09), (0, .335, .62)), ((.10, .20, .16), (0, -.20, -.66))): ball(m, r, c, hide, rings=12, sides=20)
    limb(m, [(0, .08, -.50), (0, .17, -.70), (0, .26, -.86)], [.32, .25, .19], hide, 16)
    for i, l in enumerate(legs): limb(m, l, (.15, .095, .064, .066) if i < 2 else (.22, .135, .070, .066), hide, 12)
    own, finish = put_head(m, f, at, turned, 1.36, level)
    blob(b, m, hide, .022, 3, (0, 1040, 232)[level])
    p = b.p[0]
    p[..., 1] -= np.maximum(p[..., 1] - .50, 0) * .38
    finish(p)
    q = own(p)
    is_head = part_of_head(q)
    #  Few and large: a saddle, a hip, and one low on the shoulder of the other side.
    dark = np.where(is_head, head_dark(q), patches(p, (((.20, .26, -.02), .34, (1, .9, 1)), ((-.24, .16, .56), .36, 1), ((-.26, .10, -.36), .27, 1), ((.28, .05, .74), .22, 1))))
    #  Whole faces of one color: at this size a blend is a smear.
    nose = np.where(is_head, head_nose(q) + .012, -1); dark, nose = np.repeat(dark.mean(1, keepdims=True), 3, 1), np.repeat(nose.mean(1, keepdims=True), 3, 1); c = np.where((dark > 0)[..., None], np.array(inky.color), np.array((.56, .53, .45))); c = np.where((nose > 0)[..., None], np.array(skin_pink.color), c); b.a[0][..., :3] = np.sqrt(c); b.a[0][..., 4] = 0
    #  uv says what may swing: x down each leg to its hoof, y out to the tips of the tail and the ears.
    each = np.array([along(p, l) for l in legs]); d = each[:, 1].min(0); t = np.take_along_axis(each[:, 0], each[:, 1].argmin(0)[None], 0)[0]
    in_leg = np.clip((t - .22) / .78, 0, 1) * (d < .16) * (p[..., 1] < -.26); b.uv[0] = np.stack([in_leg, np.zeros_like(in_leg)], -1)
    for x in f.uv: x[...] = 0
    for vertices, uv, marks in zip(f.p, f.uv, f.a):
        if round(marks[0, 0, 6] * 255) in (EAR, OTHER_EAR):
            uv[..., 1] = np.clip((np.abs(own(vertices)[..., 0]) - .11) / .16, 0, 1)
    b.extend(f)
    def still(made, x=0.0, y=0.0):
        for u in made.uv: u[...] = (x, y)
        return b.extend(made)
    for l in legs: g = Bag(); a, c = V(*l[-2]), V(*l[-1]); d_ = unit(c - a); ball(g, (.078, .078, .085), c + d_ * .035, hoof, rings=3, sides=6) if level == 1 else block(g, (.11, .10, .12), c + d_ * .05, hoof); still(g, 1.0)
    g = Bag(); ball(g, (.19, .14, .20), (0, -.42, .37), skin_pink, rings=(0, 4, 2)[level], sides=(0, 8, 5)[level]); still(g)
    if level == 1:
        for x in (-.07, .07):
            for z in (.27, .41): g = Bag(); lathe(g, [(-.11, .001), (-.10, .020), (0, .028)], skin_pink, 3, "y", (x, -.530, z)); still(g)
    g = Bag(); tube(g, tail_at if level == 1 else tail_at[::2], .026, Look((.50, .47, .40), .5), 4 if level == 1 else 3); ball(g, (.045, .12, .045), tail_at[-1] + V(-.01, -.08, .03), inky, turn("x", -.35), rings=(0, 4, 2)[level], sides=(0, 6, 4)[level])
    for u, x in zip(g.uv, g.p): u[..., 0] = 0; u[..., 1] = along(x, tail_at)[0]
    b.extend(g); b.join(); b.a[0][..., 6] = 0; return b

if __name__ == "__main__":
    made = {"near": fly(1), "far": fly(2)}; [shade([x], .5) for x in made.values()]; write(f"{here}/cow-fly.bin", made, {}); print({k: (sum(len(p) for p in x.p), np.round(np.concatenate([p.reshape(-1, 3) for p in x.p]).min(0), 2), np.round(np.concatenate([p.reshape(-1, 3) for p in x.p]).max(0), 2)) for k, x in made.items()})
