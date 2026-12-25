import {
    AdditiveBlending,
    BackSide,
    Color,
    Mesh,
    MeshBasicNodeMaterial,
    SphereGeometry,
    Vector2,
    Vector3,
    Vector4,
} from "three/webgpu";
import {
    abs,
    cameraFar,
    cameraNear,
    cameraViewMatrix,
    clamp,
    dot,
    exp,
    float,
    Fn,
    If,
    length,
    max,
    min,
    normalize,
    screenUV,
    select,
    smoothstep,
    texture3D,
    uniform,
    vec2,
    vec3,
    vec4,
    viewZToPerspectiveDepth,
} from "three/tsl";
import { CarMode } from "../../car/drive";
import { readPaceStep, RoundPhase } from "../../round/roundRecord";
import { readLightPoint } from "../car/carShape";
import { readHead } from "../car/carsView";
import { readPaint } from "../car/paints";
import { shown } from "../scene";
import { makeAxis, makeRadius, stormUniforms } from "./atmosphere";
import { readBefore } from "./behind";
import { birth } from "./birth";
import { readStormNoise } from "./noise";
import { joints } from "./join";
import { canBeMany, storms } from "./storms";

//  The reading: the closest car's instrument sweeps a flat sheet of light up
//  the funnel, in the car's paint, so the funnel itself says who has it.

const u = stormUniforms;

export const scanUniforms = {
    /** The instrument, in the world. */
    from: uniform(new Vector3()),
    /** Across the sheet, along it, and square to it. */
    across: uniform(new Vector3(1, 0, 0)),
    along: uniform(new Vector3(0, 0, 1)),
    normal: uniform(new Vector3(0, 1, 0)),
    /** Half the sheet's width, a metre out from the instrument. */
    spread: uniform(0.7),
    color: uniform(new Color("#ffffff")),
    strength: uniform(0),
    /** How much of it the funnel's face takes: a burning one takes less, and the sheet in the air is as ever. */
    lies: uniform(1),
    /** How high the ring stands, in the world. */
    ring: uniform(0),
    /** My own mark while I am second or third: a lower, thinner ring in my
     *  paint, seen on my page alone. */
    mineRing: uniform(0),
    mineAt: uniform(new Vector3()),
    mineColor: uniform(new Color("#ffffff")),
    mineStrength: uniform(0),
};
const s = scanUniforms;

/** The storm it lies on, my truck's own: its foot, its lean, and its place in the round's list. */
export const scanSpot = { foot: uniform(new Vector3(0, 0, 1)), lean: uniform(new Vector2()), own: uniform(0), ...(canBeMany && { growth: uniform(0), bend: uniform(new Vector4()), wrap: uniform(new Vector4()), late: uniform(new Vector4()) }) };
const readAxis = /*@__PURE__*/ makeAxis(scanSpot);
const readRadius = /*@__PURE__*/ makeRadius(scanSpot);
/** What the light of a storm is colored by: whoever is closest to it. */
const readHolder = () => shown.closests[shown.on];

/** The sweep's lowest and highest look, radians up. */
const lowest = -0.02;
const highest = 0.8;

/** Metres it climbs from one side of the funnel to the middle. */
const slant = 9;

/** What the reading lights on the funnel's face at p, whose relief is given,
 *  0 to 1: a soft ring round the funnel that climbs, and what it leaves.
 *  x is how bright, below 0 for my own mark, and y how white. */
export const readScanOn = /*@__PURE__*/ Fn(([p, relief, square]: [any, any, any]) => {
    //  It runs over the lumps, so it is torn like the smoke it lights and
    //  never one level stripe.
    //  It climbs aslant, the way the smoke is wound, so it is light that the
    //  wind carries round and not a band across.
    const hub = readAxis(p.y) as any;
    const round = normalize(vec2(p.x, p.z).sub(hub)) as any;
    const to = normalize(vec2(s.from.x, s.from.z).sub(hub)) as any;
    const over = p.y.sub(s.ring).add(relief.sub(0.5).mul(8)).add(round.x.mul(to.y).sub(round.y.mul(to.x)).mul(slant)) as any;
    const thin = max(length(p.sub(u.eye)).mul(0.03), 1.1) as any;
    const line = exp(over.div(thin).mul(over.div(thin)).negate());
    //  It lights the ridges and skips the creases, as light on smoke does.
    const ridge = smoothstep(0.36, 0.62, relief).mul(1.15).add(0.1);
    const glow = exp(abs(over).mul(-0.2)).mul(0.34).mul(ridge.add(0.25));
    //  Below the ring, what was just read cools down.
    const left = smoothstep(0.2, -0.4, over).mul(exp(min(over, 0).mul(0.3))).mul(0.05).mul(relief.mul(1.6));
    //  It goes round the side the car reads, and is gone before the back.
    const away = length(vec2(p.x, p.z).sub(hub)).sub(readRadius(p.y)).sub(exp(max(p.y, 0).div(-6.8)).mul(10)) as any;
    const facing = dot(round, to) as any;
    const share = smoothstep(-0.35, 0.45, facing).mul(smoothstep(3.5, -0.5, away)).mul(smoothstep(0.08, 0.5, square)).mul(s.strength).mul(s.lies);
    const overMine = p.y.sub(s.mineRing).add(relief.sub(0.5).mul(5.5)) as any;
    const slim = thin.mul(0.8);
    const lineMine = exp(overMine.div(slim).mul(overMine.div(slim)).negate());
    const glowMine = exp(abs(overMine).mul(-0.28)).mul(0.26).mul(ridge.add(0.3));
    const facingMine = dot(round, normalize(vec2(s.mineAt.x, s.mineAt.z).sub(hub))) as any;
    const shareMine = smoothstep(-0.2, 0.5, facingMine).mul(smoothstep(3.5, -0.5, away)).mul(smoothstep(0.08, 0.5, square)).mul(s.mineStrength);
    const mine = lineMine.mul(0.55).mul(ridge).add(glowMine).mul(shareMine);
    return vec2(line.mul(0.62).mul(ridge).add(glow).add(left).mul(share).sub(mine) as any, line.mul(ridge).mul(0.12) as any);
});

/** The sheet in the dusty air between the car and the funnel. */
export function createScan() {
    const material = new MeshBasicNodeMaterial({ side: BackSide, transparent: true, depthWrite: false, blending: AdditiveBlending });
    material.fog = false;
    const readWay = () => {
        const ndc = vec2(screenUV.x, screenUV.y.oneMinus()).mul(2).sub(1);
        const far = u.unproject.mul(vec4(ndc.x, ndc.y, 0.5, 1)) as any;
        return normalize(far.xyz.div(far.w).sub(u.eye)) as any;
    };
    /** Metres along the ray to the sheet, or behind the eye. */
    const readAway = (way: any) => {
        const lean = dot(way, s.normal) as any;
        const safe = select(abs(lean).lessThan(0.0005), float(0.0005), lean) as any;
        return dot(s.from.sub(u.eye), s.normal).div(safe) as any;
    };
    material.colorNode = Fn(() => {
        const noise = readStormNoise();
        const way = readWay().toVar();
        const away = readAway(way).toVar();
        const p = u.eye.add(way.mul(clamp(away, 0, 400))).toVar() as any;
        const off = p.sub(s.from) as any;
        const out = dot(off, s.along).toVar() as any;
        const side = dot(off, s.across).div(max(out, 0.05).mul(s.spread)).toVar() as any;
        const sides = float(1).sub(side.mul(side)).max(0).pow(0.8) as any;
        //  Looked at along itself the sheet is deeper, and brighter.
        const deep = clamp(float(0.16).div(max(abs(dot(way, s.normal)), 0.05)), 0.42, 2.2) as any;
        const hub = readAxis(p.y) as any;
        //  It ends on the funnel's face, and nothing goes on behind it.
        const wide = readRadius(p.y).add(exp(max(p.y, 0).div(-7)).mul(10)) as any;
        const toHub = vec2(p.x, p.z).sub(hub) as any;
        const short = smoothstep(wide.sub(1), wide.add(3), length(toHub)).mul(select(dot(toHub, vec2(s.along.x, s.along.z)).lessThan(0), float(1), float(0)));
        const isIn = sides.mul(smoothstep(0.2, 1.4, out)).mul(short).mul(select(away.greaterThan(0.4), float(1), float(0))).toVar() as any;
        const light = float(0).toVar() as any;
        //  It is a narrow sheet, and most of the screen has none of it.
        If(isIn.greaterThan(0.0005), () => {
            const t = u.seconds;
            //  Dust that drifts through it, and the rays it is made of.
            const drift = texture3D(noise, vec3(p.x.div(19), p.y.div(13).add(t.mul(0.21)), p.z.div(19).sub(t.mul(0.33))), 0).r as any;
            const rays = texture3D(noise, vec3(side.mul(1.7), t.mul(0.35), float(0.3)), 0).r.mul(0.65).add(texture3D(noise, vec3(side.mul(5.3), t.mul(0.8), float(0.7)), 0).r.mul(0.35)) as any;
            //  A few uneven rays and the smoke between them, gone toward the sides.
            const smoke = smoothstep(0.34, 0.72, drift);
            const ray = smoothstep(0.46, 0.66, rays).mul(smoke.mul(1.3).add(0.15));
            const near = float(0.55).add(exp(out.div(-6)).mul(1.1)).add(exp(out.div(-1.3)).mul(6));
            light.assign(smoke.mul(0.1).add(ray.mul(0.085)).add(0.008).mul(deep).mul(near).mul(isIn).mul(s.strength).mul(readBefore(p)));
        });
        return vec4((s.color as any).mul(light), 1);
    })();
    material.depthNode = Fn(() => {
        const way = readWay();
        const away = clamp(readAway(way), 0.5, 900) as any;
        const seen = cameraViewMatrix.mul(vec4(u.eye.add(way.mul(away)), 1)) as any;
        return clamp(viewZToPerspectiveDepth(seen.z, cameraNear, cameraFar), 0, 1);
    })();
    const mesh = new Mesh(new SphereGeometry(60, 16, 8), material);
    mesh.renderOrder = 21;
    mesh.frustumCulled = false;
    return mesh;
}

/** How much of the reading there is, 0 to 1: none while the last two storms become one. */
const readPlain = () => Math.max(0, 1 - 2 * birth.hush);
/** What there is of it at a burning storm: the sheet in the air, and on the funnel's face mine and a rival's. More of
 *  their colors there turns the fire pink, or green. */
export const onFire = { sheet: 1, face: 0.4, rival: 0.15 };
if (import.meta.env?.DEV && typeof window !== "undefined") Object.assign(window, { onFireDev: onFire, scanDev: scanUniforms });

let sweep = 0;
let climb = 0;
let seat = -1;
const paint = new Color();

/** The sheet for this frame: from the closest car's roof, up the funnel, and
 *  up again, faster the more the reading pays. */
export function stepScan() {
    const leader = readHolder();
    scanSpot.foot.value.set(shown.storm.x, shown.storm.z, 1);
    scanSpot.lean.value.set(shown.storm.leanX, shown.storm.leanZ);
    scanSpot.own.value = shown.on;
    if (scanSpot.growth) scanSpot.growth.value = storms.growth[shown.on] ?? 0;
    const joint = joints[shown.on];
    if (joint) for (const each of ["bend", "wrap", "late"] as const) scanSpot[each]?.value.fromArray(joint[each]);
    stepMark();
    const isOn = shown.phase === RoundPhase.Storm && !!leader && leader.mode === CarMode.Ground && leader.distance < 75;
    //  Mine is told in full, a rival's quietly.
    const goal = isOn ? (leader === shown.mine ? 1.3 : 0.8) : 0;
    //  It is gone before the last two touch.
    s.lies.value = !storms.isBurning ? 1 : leader && leader !== shown.mine ? onFire.rival : onFire.face;
    s.strength.value += (goal * readPlain() * (storms.isBurning ? onFire.sheet : 1) - s.strength.value) * Math.min(1, shown.delta * (isOn ? 9 : 14));
    if (!leader || !isOn) return;
    if (leader.seat !== seat) {
        //  A new hand on it: the sheet starts again from the ground.
        seat = leader.seat;
        sweep = 0;
        s.strength.value = 0;
        paint.set(readPaint(leader.paint));
        const { h, s: rich } = paint.getHSL({ h: 0, s: 0, l: 0 });
        s.color.value.setHSL(h, Math.min(1, rich * 1.1), 0.56);
    }
    sweep = (sweep + shown.delta * (0.34 + 0.16 * readPaceStep(leader.distance))) % 1;
    const { storm } = shown;
    const head = readHead(leader.entity);
    const light = readLightPoint(head.open, head.turn, head.tip, head.foot);
    s.from.value.set(light.x, light.y, light.z).applyQuaternion(leader.rotation).add(leader.position);
    const x = storm.x - s.from.value.x;
    const z = storm.z - s.from.value.z;
    const far = Math.max(1, Math.hypot(x, z));
    const up = lowest + (highest - lowest) * sweep;
    const c = Math.cos(up) / far;
    s.ring.value = s.from.value.y + Math.tan(up) * Math.max(6, far - 11);
    s.across.value.set(-z / far, 0, x / far);
    s.along.value.set(x * c, Math.sin(up), z * c);
    s.normal.value.crossVectors(s.across.value, s.along.value).normalize();
    if (s.normal.value.y < 0) s.normal.value.negate();
    s.spread.value = Math.min(1.1, 17 / far);
}

/** My own mark on the funnel: low and faint as the third, higher and stronger
 *  as the second, and as the closest the whole of it is mine. */
function stepMark() {
    const { mine } = shown;
    const isOn = shown.phase === RoundPhase.Storm && !!mine && mine !== shown.closest && mine.share > 0 && mine.mode === CarMode.Ground && mine.distance < 95;
    const isSecond = !!mine && mine.share >= 0.5;
    climb = isOn ? (climb + shown.delta * (isSecond ? 0.62 : 0.5)) % 1 : 0;
    const goal = isOn ? (isSecond ? 0.8 : 0.5) * readPlain() * (storms.isBurning ? onFire.face : 1) * (1 - climb ** 4) * Math.min(1, climb * 9) : 0;
    s.mineStrength.value += (goal - s.mineStrength.value) * Math.min(1, shown.delta * 16);
    if (!isOn || !mine) return;
    s.mineAt.value.copy(mine.position);
    s.mineRing.value = mine.position.y + 1.5 + climb * (isSecond ? 21 : 11);
    paint.set(readPaint(mine.paint));
    const { h, s: rich } = paint.getHSL({ h: 0, s: 0, l: 0 });
    s.mineColor.value.setHSL(h, Math.min(1, rich * 1.1), 0.56);
}
