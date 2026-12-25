import { Color, CustomBlending, DoubleSide, HalfFloatType, InstancedBufferAttribute, InstancedBufferGeometry, LinearFilter, MaxEquation, Mesh, NoBlending, NodeMaterial, OneFactor, OrthographicCamera, PlaneGeometry, RenderTarget, RepeatWrapping, RGBAFormat, RGFormat, Scene, type Renderer } from "three/webgpu";
import { attribute, Discard, float, Fn, length, max, positionGeometry, select, smoothstep, texture, uniform, varying, vec2, vec4 } from "three/tsl";
import { drawing } from "../level";
import { shown } from "../scene";
import { sight } from "../sight";
import { isWarming } from "../warm";

//  Where cars have been: sheets that wrap over the land, drawn on by each car
//  as it goes. The crop's holds the way it went (xy, as long as the crop is
//  flat), how near the wheels' lines are (z) and the second it was pressed (w).
//  The ruts' holds the last two alone, finer, and one car's never wipe
//  another's. A phone keeps one small sheet that goes along with its lens.

interface Sheet {
    size: number;
    /** Metres it covers before it repeats. */
    span: number;
}
const whole: Sheet = { size: 1536, span: 360 };
const fine: Sheet = { size: 2048, span: 360 };
const bare: Sheet = { size: 512, span: 96 };
/** Metres of the ground round its lens that a phone's sheet keeps true, and the strip it wipes at a time. */
export const bareReach = 40;
const strip = 8;
/** Whether Minimum keeps its sheet at all. Off, it draws no ruts and lays no
 *  crop, and its card carries nothing to and fro. */
const isOnMinimum = false;
export const bareSheet = uniform(isOnMinimum ? 1 : 0);
/** For the speed test: with the sheet, without it, or with nothing said as it ships. */
export function setBareSheet(isOn = isOnMinimum) {
    bareSheet.value = isOn ? 1 : 0;
    isStale = true;
}

const makeTarget = ({ size }: Sheet, format: typeof RGBAFormat | typeof RGFormat) => {
    const target = new RenderTarget(size, size, { type: HalfFloatType, format, magFilter: LinearFilter, minFilter: LinearFilter, depthBuffer: false, generateMipmaps: false });
    target.texture.wrapS = target.texture.wrapT = RepeatWrapping;
    return target;
};
const crop = makeTarget(whole, RGBAFormat);
const ruts = makeTarget(fine, RGFormat);
const small = makeTarget(bare, RGBAFormat);

const now = uniform(0);
const at = (target: RenderTarget, { span }: Sheet, p: any): any => (texture as any)(target.texture, p.div(span)).level(0);

/** Metres to each side of a wheel's line that its closeness runs out over. */
export const near = 0.75;
/** How near a wheel's line a spot `off` metres from it is: 1 on it, 0 from `near` on. */
export const readClose = (off: number) => Math.max(0, 1 - (off / near) ** 2);
const cutFrom = readClose(0.36);
const cutTo = readClose(0.16);

const readHeld = (held: any): any => {
    const age = now.sub(held.w);
    return vec4(held.xy.mul(smoothstep(150, 95, age)), smoothstep(cutFrom, cutTo, held.z).mul(smoothstep(100, 30, age)), held.z);
};
/** xy the way the crop lies, 0 long where it stands, z how fresh the wheel
 *  cuts are, w how near a wheel's line it is. */
export const readPress = /*@__PURE__*/ Fn(([p]: [any]) => readHeld(at(crop, whole, p).toVar()));
/** The same from a phone's own sheet. */
export const readBarePress = /*@__PURE__*/ Fn(([p]: [any]) => readHeld(at(small, bare, p).toVar()).mul(bareSheet));
/** How fresh the wheel cuts at p are, 0 to 1. */
export const readTracks = (p: any): any => (readPress(p) as any).z;

/** A texel of the ruts' sheet, in metres. */
export const rutStep = fine.span / fine.size;
/** x how near a wheel's line p is, 0 to 1, y how fresh it is. */
export const readRutAt = (p: any): any => {
    const held = at(ruts, fine, p).toVar() as any;
    return vec2(held.x, smoothstep(100, 25, now.sub(held.y)));
};
/** The way the last car went at p, 0 long where none did. */
export const readWayAt = (p: any): any => at(crop, whole, p).xy;
export const readBareWayAt = (p: any): any => at(small, bare, p).xy;
export const readBareRutAt = (p: any): any => {
    const held = at(small, bare, p).toVar() as any;
    return vec2(held.z, smoothstep(100, 25, now.sub(held.w)));
};

/** Half the width a car lays flat, and where its wheels run. */
const half = 1.3;
/** Strokes a picture holds. A long stall moves a phone's sheet three strips each way, at 9 strokes a strip. */
const most = 96;
const from = new InstancedBufferAttribute(new Float32Array(most * 4), 4);
/** Metres to each side that lie flat all over, 0 for a car's two wheels, less
 *  than 0 for a strip that is wiped. */
const flat = new InstancedBufferAttribute(new Float32Array(most), 1);
const geometry = new InstancedBufferGeometry();
{
    const plane = new PlaneGeometry(1, 1);
    geometry.setIndex(plane.index);
    geometry.setAttribute("position", plane.getAttribute("position"));
    geometry.setAttribute("run", from);
    geometry.setAttribute("laid", flat);
}
const camera = new OrthographicCamera();

function makeStamp({ span }: Sheet, isRuts: boolean, isOnlyOne = false) {
    const material = new NodeMaterial();
    //  The sheet runs down as the land runs up, so a stroke faces away.
    material.side = DoubleSide;
    material.name = isRuts ? "ruts" : "tracks";
    //  x, z it left, and the metres it went.
    const run = attribute("run", "vec4") as any;
    const long = run.zw.length().max(0.001) as any;
    const way = run.zw.div(long) as any;
    //  A rut goes on past both ends of its stroke, so the strokes of a turn meet.
    const past = isRuts ? 0.6 : 0.25;
    const along = positionGeometry.x.add(0.5).mul(long.add(past * 2)).sub(past) as any;
    const wide = attribute("laid", "float") as any;
    const bound = max(wide.abs().add(isRuts ? near : 0), half + (isRuts ? near : isOnlyOne ? 0.1 : 0));
    const aside = positionGeometry.y.mul(wide.lessThan(0).select(wide.negate(), bound).mul(2)) as any;
    const x = run.x.add(way.x.mul(along)).sub(way.y.mul(aside));
    const z = run.y.add(way.y.mul(along)).add(way.x.mul(aside));
    material.vertexNode = vec4(x.div(span).mul(2).sub(1), z.div(span).mul(-2).add(1), 0, 1);
    const off = (varying(aside) as any).abs();
    const seenWay = varying(way) as any;
    const seenWide = varying(wide) as any;
    const seenAlong = varying(along) as any;
    const seenLong = varying(long) as any;
    /** Metres from the line a wheel ran on, or from the floor of a broad mark. */
    const across = select(seenWide.greaterThan(0), max(off.sub(max(seenWide.sub(0.36), 0)), 0), off.sub(0.85).abs()) as any;
    //  Where one sheet holds both, a stroke ends just outside its wheels, so it runs out sooner there.
    const runsOut = (past: any, room: number): any => past.greaterThan(0).select(past.mul(near / room), past.negate());
    const cramped = select(seenWide.greaterThan(0), runsOut(max(off.sub(max(seenWide.sub(0.36), 0)), 0), 0.36), runsOut(off.sub(0.85), 0.5)) as any;
    material.fragmentNode = Fn(() => {
        if (isRuts) {
            const ends = max(max(seenAlong.negate(), seenAlong.sub(seenLong)), 0) as any;
            const close = float(1).sub(length(vec2(across, ends)).div(near).pow(2)).toVar() as any;
            Discard(close.lessThanEqual(0));
            return vec4(close, now, 0, 1);
        }
        Discard(seenWide.greaterThanEqual(0).and(off.greaterThan(seenWide.max(isOnlyOne ? half + 0.05 : half - 0.12))));
        const close = max(float(1).sub((isOnlyOne ? cramped : across).div(near).pow(2)), 0) as any;
        return select(seenWide.lessThan(0), vec4(0, 0, 0, -1000), vec4(seenWay.xy, close, now));
    })();
    material.depthTest = material.depthWrite = false;
    if (isRuts) {
        material.blending = CustomBlending;
        material.blendEquation = material.blendEquationAlpha = MaxEquation;
        material.blendSrc = material.blendDst = material.blendSrcAlpha = material.blendDstAlpha = OneFactor;
    } else material.blending = NoBlending;
    const mesh = new Mesh(geometry, material);
    mesh.frustumCulled = false;
    const scene = new Scene();
    scene.add(mesh);
    return scene;
}
const onWhole = [
    { target: crop, scene: makeStamp(whole, false) },
    { target: ruts, scene: makeStamp(fine, true) },
];
const onBare = [{ target: small, scene: makeStamp(bare, false, true) }];

const last = new Map<unknown, { x: number; z: number }>();
let count = 0;
let isStale = true;
/** The storm these tracks are from. */
let seed = Number.NaN;
/** Whether the strokes now taken down are for a phone's sheet. */
let isSmall = false;
/** Where a phone's sheet lies, in strips. */
const lies = { x: Number.NaN, z: Number.NaN };

/** Lays the crop along a stroke (dx, dz): under the wheels, or `wide` metres to
 *  each side where something broad came down. */
export function press(x: number, z: number, dx: number, dz: number, wide = 0) {
    if (isSmall && Math.max(Math.abs(x - lies.x * strip), Math.abs(z - lies.z * strip)) > bareReach) return;
    stamp(x, z, dx, dz, wide);
}
function stamp(x: number, z: number, dx: number, dz: number, wide: number) {
    const { span } = isSmall ? bare : whole;
    const wrapped = (value: number) => ((value % span) + span) % span;
    const lowX = wrapped(x);
    const lowZ = wrapped(z);
    //  A stroke over the sheet's edge is drawn at both ends of it.
    const reach = Math.hypot(dx, dz) + Math.max(half, Math.abs(wide)) + 1;
    const copies = (low: number) => [0, ...(low < reach ? [span] : []), ...(low > span - reach ? [-span] : [])];
    for (const stepX of copies(lowX)) for (const stepZ of copies(lowZ)) if (count < most) {
        flat.setX(count, wide);
        from.setXYZW(count++, lowX + stepX, lowZ + stepZ, dx, dz);
    }
}

/** Moves a phone's sheet along with its lens, and wipes each strip it comes to. */
function follow() {
    const eye = sight.camera?.position;
    if (!eye) return;
    const x = Math.round(eye.x / strip);
    const z = Math.round(eye.z / strip);
    if (!(Math.abs(x - lies.x) < 4 && Math.abs(z - lies.z) < 4)) {
        isStale = true;
        count = 0;
        Object.assign(lies, { x, z });
        return;
    }
    const edge = bare.span / 2;
    for (; lies.x !== x; lies.x += Math.sign(x - lies.x)) stamp((lies.x + Math.sign(x - lies.x)) * strip + Math.sign(x - lies.x) * (edge - strip / 2), z * strip - edge, 0, bare.span, -strip / 2);
    for (; lies.z !== z; lies.z += Math.sign(z - lies.z)) stamp(x * strip - edge, (lies.z + Math.sign(z - lies.z)) * strip + Math.sign(z - lies.z) * (edge - strip / 2), bare.span, 0, -strip / 2);
}

/** Takes down where each car went since the last frame. */
export function paintTracks() {
    const clock = Math.max(0, shown.stormClock) + 1;
    if (clock < now.value - 1 || drawing.isBare !== isSmall || seed !== shown.seed) {
        seed = shown.seed;
        isStale = true;
        count = 0;
        isSmall = drawing.isBare;
    }
    now.value = clock;
    if (isSmall) follow();
    const isKept = !isSmall || bareSheet.value > 0;
    for (const car of shown.cars) {
        const { x, z } = car.position;
        const was = last.get(car.entity);
        if (!was) {
            last.set(car.entity, { x, z });
            continue;
        }
        const dx = x - was.x;
        const dz = z - was.z;
        const far = Math.hypot(dx, dz);
        if (far < 0.25) continue;
        if (isKept && car.mode === 0 && far < 12) press(was.x, was.z, dx, dz);
        was.x = x;
        was.z = z;
    }
}

let waited = 0;
/** Draws what was taken down onto its sheets. */
export function drawTracks(renderer: Renderer) {
    if (isSmall && bareSheet.value === 0) count = 0;
    //  Its shader is built on the loading screen, by a stroke that lies off every sheet.
    const isTrial = isWarming() && count === 0 && !(isSmall && bareSheet.value === 0);
    if (isTrial) {
        flat.setX(count, 0);
        from.setXYZW(count++, -1000, -1000, 1, 0);
    }
    if (!isStale && count === 0) return;
    //  A phone's card carries the sheet to and fro for each stroke, so they go a few at a time. Two strips it came to, 18 strokes, never wait.
    waited += shown.delta;
    if (isSmall && !isStale && !isTrial && waited < 0.06 && count < 18) return;
    waited = 0;
    const before = renderer.getRenderTarget();
    const wasClearing = renderer.autoClear;
    renderer.autoClear = false;
    const alpha = renderer.getClearAlpha();
    const color = renderer.getClearColor(new Color() as never);
    geometry.instanceCount = count;
    from.needsUpdate = flat.needsUpdate = true;
    for (const { target, scene } of isSmall ? onBare : onWhole) {
        renderer.setRenderTarget(target);
        if (isStale) {
            renderer.setClearColor(0, 0);
            void renderer.clearColor();
            renderer.setClearColor(color, alpha);
        }
        if (count > 0) renderer.render(scene, camera);
    }
    isStale = false;
    count = 0;
    renderer.autoClear = wasClearing;
    renderer.setRenderTarget(before);
}
