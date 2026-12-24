import {
    CanvasTexture,
    Color,
    Group,
    InstancedBufferAttribute,
    InstancedMesh,
    Matrix4,
    MeshBasicNodeMaterial,
    PlaneGeometry,
    Quaternion,
    Vector3,
    Vector4,
    type InstancedBufferGeometry,
    type NodeMaterial,
} from "three/webgpu";
import {
    abs,
    dot,
    Fn,
    fract,
    length,
    max,
    screenCoordinate,
    uniform,
    uv,
    vec2,
    float,
    floor,
    instancedBufferAttribute,
    normalize,
    positionWorld,
    smoothstep,
    vec3,
} from "three/tsl";
import { CarMode, slam } from "../../car/drive";
import { readBodyItem, readPaintItem } from "../../car/items";
import { isOnRoad, readHeight } from "../../world/land";
import { withAir, withPlainAir } from "../air";
import { makeBoosts, readBoost, stepBoost } from "../effects/boost";
import { gouges } from "../effects/gouge";
import { grains } from "../effects/grind";
import { skids } from "../effects/skid";
import { setSoilShare, soil } from "../effects/soil";
import { shown, type ShownCar } from "../scene";
import { stormUniforms } from "../storm/atmosphere";
import { axleFront, axleRear, instrumentFoot, tireRadius, tireShaped, wheelTrack } from "./carShape";
import { carRow, cornerGoes, lampGoes, most, Row, sideGoes } from "./carData";
import { makeBatch, type Batch } from "./carBatch";
import { askEarly, loadGrime, loadModel, loadPlain, loadSheet } from "./carModel";
import { makeGlass, makeParts, makeSkin, makeWheel, neckNode, type Fit } from "./carSkin";
import { makeBareCar, shapeBare } from "./bareCar";
import { is as part } from "./bareJoin";
import { startJob } from "../load/jobs";
import { makeLampGlow } from "./lampGlow";
import { stepMirror } from "./mirror";
import { fitName } from "./fitName";
import { makeFooting } from "./footing";
import { paints, readPaint } from "./paints";
import { makeRide, placeWheel, standCar, touch, type Ride } from "./ride";
import { isWarming } from "../warm";
import { often } from "../effects/send";

const paintColors = paints.map((paint) => new Color(paint));

/** Where the driver's own car stands, and how far from the lens. */
const own = uniform(new Vector4(0, 0, 0, 0));

/** A rival between the lens and the driver's own car thins out, so the
 *  driver never loses it in a crowd. */
const readCut = /*@__PURE__*/ Fn(() => {
    const eye = stormUniforms.eye;
    const ray = positionWorld.sub(eye);
    const line = normalize(own.xyz.sub(eye));
    const along = dot(ray, line);
    const off = length(ray.sub(line.mul(along)));
    //  A cone: as wide as the car where the car stands.
    const wide = along.div(max(own.w, 1)).mul(1.5);
    const share = smoothstep(wide, wide.mul(0.82), off).mul(smoothstep(own.w.sub(3), own.w.sub(3.5), along))
        //  Never my own car, which reaches into the cone too.
        .mul(smoothstep(2.75, 3.1, length(positionWorld.sub(own.xyz))));
    //  The grain moves every picture, so the eye sees glass and not dots.
    const moved = screenCoordinate.xy.add(floor(stormUniforms.seconds.mul(60)).mod(64).mul(5.588238));
    const grain = fract(float(52.9829189).mul(fract(dot(moved, vec2(0.06711056, 0.00583715)))));
    return grain.greaterThanEqual(share.mul(0.78));
});

/** How far from the lens a car's body has all its parts, its cabin is drawn, its shadow falls, and its
 *  wheels have their lugs, and the share of what it throws up that flies. */
const levels = {
    film: { close: 90, cabin: 220, shadow: Infinity, wheel: Infinity, soil: 1 },
    whole: { close: 14, cabin: 45, shadow: Infinity, wheel: Infinity, soil: 1 },
    plain: { close: 14, cabin: 20, shadow: 30, wheel: 25, soil: 0.5 },
    //  Of shapes of its own, with a tenth of the triangles (tools/plainCars.mjs).
    bare: { close: 18, cabin: 12, shadow: 0, wheel: 0, soil: 0.25 },
};
export type CarsLevel = keyof typeof levels;

const middle = new Vector3();
/** Whether any of a car, `far` from the lens, may stand in that cone. */
function isBetween(far: Vector3) {
    const { x, y, z, w } = own.value;
    if (w <= 0) return false;
    middle.set(x, y, z).sub(stormUniforms.eye.value).divideScalar(w);
    const along = far.dot(middle);
    if (along < -3 || along > w - 1.5) return false;
    return far.lengthSq() - along * along < ((Math.max(0, along + 2.5) / Math.max(w, 1)) * 1.5 + 2.1) ** 2;
}

const numbersWorn = ["17", "4", "88", "31", "9", "52", "66", "23", "71", "5", "40", "12"];
/** Every car's number, white on black, four to a row. */
function drawNumbers(pen: CanvasRenderingContext2D | null) {
    if (pen) {
        pen.fillStyle = "#000";
        pen.fillRect(0, 0, 1024, 768);
        pen.fillStyle = "#fff";
        pen.font = "800 218px Archivo, 'Arial Narrow', Arial, sans-serif";
        pen.textAlign = "center";
        pen.textBaseline = "middle";
        numbersWorn.forEach((worn, index) => pen.fillText(worn, (index % 4) * 256 + 128, Math.floor(index / 4) * 256 + 142, 230));
    }
}
function readNumbers() {
    const canvas = document.createElement("canvas");
    canvas.width = 1024;
    canvas.height = 768;
    drawNumbers(canvas.getContext("2d"));
    const made = new CanvasTexture(canvas);
    made.anisotropy = 8;
    return made;
}

const signs = ["NO BRAKES", "SOLD AS IS", "STILL RUNS", "MIND THE HAIL", "FRESH EGGS", "HAY FOR SALE", "WASH ME", "NOT INSURED"];
/** Words on the skin, two to a row: painted signs in the first four rows,
 *  the drivers' names under them. Red is ink, green the plate behind it.
 *  Bare, the numbers stand over them, so that one sheet holds all that is written. */
function makeWords(isBare: boolean) {
    const canvas = document.createElement("canvas");
    const from = isBare ? 768 : 0;
    canvas.width = 1024;
    canvas.height = from + 1280;
    const pen = canvas.getContext("2d");
    if (isBare) drawNumbers(pen);
    const made = new CanvasTexture(canvas);
    made.flipY = !isBare;
    made.anisotropy = 8;
    const worn: string[] = [];
    const write = (cell: number, words: string, isPlate: boolean) => {
        if (!pen) return;
        const x = (cell % 2) * 512;
        const y = from + Math.floor(cell / 2) * 128;
        pen.fillStyle = "#000";
        pen.fillRect(x, y, 512, 128);
        if (isPlate) {
            pen.fillStyle = "#0f0";
            pen.fillRect(x + 14, y + 14, 484, 100);
        }
        pen.fillStyle = isPlate ? "#ff0" : "#f00";
        pen.font = `800 ${isPlate ? 74 : 104}px Archivo, 'Arial Narrow', Arial, sans-serif`;
        pen.textAlign = "center";
        pen.textBaseline = "middle";
        //  Squeezed to the window by a third at most: past that a name is cut and not a row of slivers.
        const fitted = isPlate ? words : fitName(words, (some) => pen.measureText(some).width, 452 * 1.5);
        pen.fillText(fitted, x + 256, y + 70, 452);
    };
    signs.forEach((words, index) => write(index, words, true));
    return {
        texture: made,
        /** The name the car in this paint wears. */
        name(slot: number, name: string) {
            if (worn[slot] === name) return;
            worn[slot] = name;
            write(8 + slot, name.toUpperCase(), false);
            made.needsUpdate = true;
        },
    };
}


/** The bodies, and where each wears its number, plate and name (carSkin.ts). */
const bodies = {
    wagon: {
        model: new URL("./model/wagon.bin", import.meta.url).href,
        lines: new URL("./model/wagon.png", import.meta.url).href,
        fit: { number: [-0.2, 0.862, 0.4], gate: [0, 0], plate: 0.828, out: [1.7, 9], name: [1.505, 0.46], wipers: { front: [[-0.5, 1.08, 0.46], [0.12, 1.08, 0.46]], rear: [0.05, 1.115, 0.42] } } as Fit,
    },
    pickup: {
        model: new URL("./model/pickup.bin", import.meta.url).href,
        lines: new URL("./model/pickup.png", import.meta.url).href,
        fit: { number: [-0.05, 0.8, 0.48], gate: [0.825, 0.4], plate: 0.535, out: [1.72, 0.76], name: [1.52, 0.42], wipers: { front: [[-0.5, 1.09, 0.46], [0.12, 1.09, 0.46]], rear: [0, -9, 0] } } as Fit,
    },
    hatch: {
        model: new URL("./model/hatch.bin", import.meta.url).href,
        lines: new URL("./model/hatch.png", import.meta.url).href,
        fit: { number: [-0.08, 0.86, 0.42], gate: [0, 0], plate: 0.852, out: [1.57, 9], name: [1.395, 0.4], wipers: { front: [[-0.5, 1.05, 0.4], [0.1, 1.05, 0.4]], rear: [0, 1.08, 0.34] } } as Fit,
    },
};
type BodyName = keyof typeof bodies;
const wheel = new URL("./model/wheel.bin", import.meta.url).href;
askEarly([...Object.values(bodies).map(({ model }) => model), wheel]);
const readWorn = (car: ShownCar): BodyName => readBodyItem(car.body).model;
/** Where each body's instrument stands, once its file is in. */
const feet: Partial<Record<BodyName, readonly [number, number, number]>> = {};

/** What a car keeps through a round: its dents, its dirt, its springs. */
interface Wear {
    front: number;
    rear: number;
    left: number;
    right: number;
    hangFront: number;
    hangRear: number;
    /** Each corner, as in Row.Corner, and the paint the last car left. */
    corners: [number, number, number, number];
    rubbed: number;
    rubbedBy: number;
    /** The luggage, slid to the right by a blow, and where it is going. */
    load: number;
    loadRate: number;
    loadTo: number;
    /** Seconds since a corner was last crushed, and which. */
    bentAge: number;
    bent: number;
    mud: number;
    shovedAge: number;
    slamAge: number;
    mode: number;
    /** Whether the funnel threw it and it has not come down yet. */
    isFalling: boolean;
    heave: number;
    heaveRate: number;
    /** A hop after a fall, and how the body rocks on its springs. */
    hop: number;
    hopRate: number;
    sway: number;
    swayRate: number;
    nod: number;
    nodRate: number;
    /** What a hard landing broke. The door's angle has its side's sign. */
    door: number;
    doorRate: number;
    doorSide: number;
    isPaneOut: boolean;
    isBare: boolean;
    ride: Ride;
    drawn: Matrix4;
    ground: number;
    groundRate: number;
    look: number;
    /** How the driver is thrown, right and forward, and holds on. */
    lean: number;
    leanRate: number;
    pitch: number;
    pitchRate: number;
    brace: number;
    /** The car the driver has an eye on, and seconds left to do so. */
    minds: number;
    paceWas: number;
    /** The instrument: open, its spring, the cups' turn, the head's aim. */
    open: number;
    openRate: number;
    cups: number;
    headTurn: number;
    headTip: number;
    foot: readonly [number, number, number];
    seed: number;
    paint: number;
    body: number;
}
/** Metres a truck just chosen drops onto its springs. */
const setDown = 0.2;
/** Seconds a tapped horn sounds, its lamps with it. */
const honks = 0.4;
const makeWear = (mud: number): Wear => ({ front: 0, rear: 0, left: 0, right: 0, hangFront: 0, hangRear: 0, corners: [0, 0, 0, 0], rubbed: 0, rubbedBy: 0, load: 0, loadRate: 0, loadTo: 0, bentAge: 99, bent: 0, mud, shovedAge: 99, slamAge: 99, mode: 0, isFalling: false, heave: 0, heaveRate: 0, hop: 0, hopRate: 0, sway: 0, swayRate: 0, nod: 0, nodRate: 0, door: 0, doorRate: 0, doorSide: 0, isPaneOut: false, isBare: false, ride: makeRide(), drawn: new Matrix4(), ground: 0, groundRate: 0, look: 0, lean: 0, leanRate: 0, pitch: 0, pitchRate: 0, brace: 0, minds: 0, paceWas: 0, open: 0, openRate: 0, cups: 0, headTurn: 0, headTip: 0, foot: instrumentFoot, seed: 0, paint: 0, body: 0 });
const kept = new Map<unknown, Wear>();
if (import.meta.env?.DEV && typeof window !== "undefined")
    (window as unknown as { drawnY: unknown }).drawnY = (entity: Parameters<typeof kept.get>[0]) => kept.get(entity)?.drawn.elements[13];

/** What a blow takes off one side of a car, -1 its left: the mirror and the
 *  door's rubbing strip, and a pane with a harder one. The shaders fold away
 *  what is gone (carData.ts, carSkin.ts), and the effects throw it. */
export interface Loss {
    car: ShownCar;
    side: number;
    isPane: boolean;
}
export const losses: Loss[] = [];

/** A lamp a blow put out: which corner of the car, as in Row.Corner. */
export const lampsOut: { car: ShownCar; corner: number }[] = [];
/** The corner a blow bent last, how far, and how long ago: its tire rubs. */
export function readBentCorner(entity: unknown) {
    const wear = kept.get(entity);
    return { corner: wear?.bent ?? 0, much: wear?.corners[wear.bent] ?? 0, age: wear?.bentAge ?? 99, isHung: Boolean(wear?.hangRear) };
}

/** A blow that catches one corner. Its bumper comes off that bracket. */
function crushCorner(car: ShownCar, wear: Wear, corner: number, hard: number) {
    const was = wear.corners[corner] ?? 0;
    //  There is an axle behind it: past this it bends no more.
    const now = was + Math.max(0, 0.82 - was) * hard;
    wear.corners[corner] = now;
    if (now < lampGoes) return;
    wear.bent = corner;
    wear.bentAge = 0;
    if (was < lampGoes) lampsOut.push({ car, corner });
    const isLeft = corner % 2 === 0;
    if (corner > 1 && now > cornerGoes && !wear.hangRear) wear.hangRear = isLeft ? -0.2 : 0.2;
    if (corner < 2 && now > 0.7 && !wear.hangFront) wear.hangFront = isLeft ? -0.17 : 0.17;
}

/** A blow on the car from a place in its own space. */
function strike(wear: Wear, x: number, z: number, hard: number, struck?: ShownCar) {
    //  Each further blow finds less left to bend.
    const add = (was: number, much: number) => was + (1 - was) * much * 0.7;
    if (Math.abs(z) > 1.6) {
        if (z < 0) wear.front = add(wear.front, hard);
        else wear.rear = add(wear.rear, hard);
        if (wear.front > 0.6 && !wear.hangFront) wear.hangFront = x < 0 ? -0.27 : 0.27;
        if (wear.rear > 0.6 && !wear.hangRear) wear.hangRear = x < 0 ? -0.3 : 0.3;
    }
    if (Math.abs(x) < 0.35) return;
    const before = x < 0 ? wear.left : wear.right;
    const now = add(before, hard);
    if (x < 0) wear.left = now;
    else wear.right = now;
    if (!struck) return;
    const goes = (at: number) => before < at && now >= at;
    const isPane = goes(sideGoes.pane) || goes(sideGoes.next);
    if (isPane || goes(sideGoes.trim)) losses.push({ car: struck, side: Math.sign(x), isPane });
}
/** A car that came down: where, and how hard, 0 to 1. The dirt it throws reads
 *  these (effects/carEffects.ts) and empties the list. */
export interface Knock {
    car: ShownCar;
    x: number;
    y: number;
    z: number;
    hard: number;
    /** Whether its luggage flew off here, and which body it was on. */
    lost: BodyName | undefined;
}
export const knocks: Knock[] = [];

/** It is down: the springs take it, and a fall from the funnel breaks it. */
function comeDown(car: ShownCar, wear: Wear, isFall: boolean) {
    const hard = isFall ? 1 : 0.45;
    wear.heaveRate -= 2.6 * hard;
    wear.hopRate = 3.9 * hard;
    wear.swayRate += (Math.random() < 0.5 ? -1 : 1) * (2 + Math.random() * 1.6) * hard;
    wear.nodRate += (Math.random() < 0.5 ? -1 : 1) * (1.2 + Math.random()) * hard;
    const isLoaded = isFall && !wear.isBare;
    knocks.push({ car, x: touch.x, y: touch.y, z: touch.z, hard: isFall ? 1 : 0.3, lost: isLoaded ? readWorn(car) : undefined });
    if (!isFall) return;
    away.copy(touch).sub(car.position).applyQuaternion(back.copy(car.rotation).invert());
    const side = Math.sign(away.x) || 1;
    strike(wear, side, -2, 0.95);
    strike(wear, side, 2, 0.95);
    crushCorner(car, wear, side < 0 ? 0 : 1, 0.6);
    crushCorner(car, wear, side < 0 ? 2 : 3, 0.6);
    if (!wear.doorSide) wear.doorSide = side;
    wear.doorRate = 7;
    wear.isPaneOut = wear.isBare = true;
}

/** The driver: watches the funnel, looks at whoever drives alongside, holds
 *  on before a blow, and is thrown about by what the car does. Returns the way
 *  to the funnel, from straight ahead. */
function stepDriver(car: ShownCar, wear: Wear, pace: number, seconds: number) {
    const aim = (x: number, z: number) => {
        const to = Math.atan2(-(x - car.position.x), -(z - car.position.z)) - car.yaw;
        return to - Math.PI * 2 * Math.round(to / (Math.PI * 2));
    };
    const { storm } = shown;
    const turned = aim(storm.x, storm.z);
    let beside: ShownCar | undefined;
    let near = 7.5;
    let threat = 0;
    for (const other of shown.cars) {
        if (other === car) continue;
        const far = Math.hypot(other.position.x - car.position.x, other.position.z - car.position.z);
        if (far > near) continue;
        const way = aim(other.position.x, other.position.z);
        //  Behind the driver's back is behind.
        if (Math.abs(way) > 2.1 || Math.abs(way) < 0.35) continue;
        near = far;
        beside = other;
        threat = other.slamAge < slam.windUp + slam.lunge && far < 6 ? -Math.sign(way) : 0;
    }
    const isLunging = car.slamAge < slam.windUp + slam.lunge;
    if (isLunging) threat = car.slamSide;
    wear.minds = beside && (threat || Math.sin(shown.clock * 0.9 + car.seat * 2.1) > -0.35) ? 0.35 : Math.max(0, wear.minds - seconds);
    const eyes = beside && wear.minds > 0 ? aim(beside.position.x, beside.position.z) : turned;
    wear.look += (Math.max(-1.3, Math.min(1.3, eyes)) - wear.look) * Math.min(1, seconds * (threat ? 11 : 5));
    const isUp = car.mode !== CarMode.Ground;
    const holds = threat || isUp ? 1 : 0;
    wear.brace += (holds - wear.brace) * Math.min(1, seconds * 9);
    //  Out of the bend, and back into the seat as it pulls away.
    const gains = seconds > 0.002 ? Math.max(-14, Math.min(14, (pace - wear.paceWas) / seconds)) : 0;
    wear.paceWas = pace;
    const bend = isUp ? 0 : Math.max(-0.2, Math.min(0.2, car.yawRate * car.speed * 0.011));
    const lean = bend - threat * 0.24 * wear.brace;
    const pitch = Math.max(-0.05, Math.min(0.16, -gains * 0.01)) - wear.brace * 0.05 - wear.heave * 0.6;
    wear.leanRate += ((lean - wear.lean) * 90 - wear.leanRate * 11) * seconds;
    wear.lean = Math.max(-0.42, Math.min(0.42, wear.lean + wear.leanRate * seconds));
    wear.pitchRate += ((pitch - wear.pitch) * 80 - wear.pitchRate * 11) * seconds;
    wear.pitch = Math.max(-0.12, Math.min(0.3, wear.pitch + wear.pitchRate * seconds));
    return turned;
}

const away = new Vector3();
const ahead = new Vector3();
const order: number[] = [];
const reach: number[] = [];
const back = new Quaternion();
function stepWear(car: ShownCar, wear: Wear, seconds: number) {
    if (wear.seed !== shown.seed || wear.paint !== car.paint || wear.body !== car.body) {
        //  In the same round its driver took another truck: it is set down here.
        const isAnother = wear.seed === shown.seed;
        Object.assign(wear, makeWear(0.58 + ((car.paint * 37) % 10) * 0.026));
        wear.seed = shown.seed;
        wear.paint = car.paint;
        wear.body = car.body;
        wear.mode = car.mode;
        if (isAnother) wear.hop = setDown;
    }
    if (car.shovedAge >= 0 && car.shovedAge < 0.5 && wear.shovedAge > car.shovedAge + 0.05) {
        const by = shown.cars.find((each) => each.seat === car.shovedBy);
        if (by) {
            away.copy(by.position).sub(car.position).applyQuaternion(back.copy(car.rotation).invert());
            strike(wear, away.x, away.z, 1, car);
            //  The car goes and the driver does not: thrown at the blow.
            wear.leanRate += Math.sign(away.x) * 6.5;
            wear.pitchRate += 1.6;
            //  The one that is hit takes it on its back corner, unless the
            //  blow came from well ahead, and its load slides at the blow.
            const right = away.x < 0 ? 0 : 1;
            crushCorner(car, wear, 2 + right, away.z > -1.8 ? 0.8 : 0.3);
            crushCorner(car, wear, right, away.z > -1.8 ? 0.3 : 0.8);
            wear.loadTo = (right ? 1 : -1) * Math.min(0.3, Math.abs(wear.loadTo) + 0.2);
            wear.rubbed = Math.min(1, wear.rubbed + 0.7);
            wear.rubbedBy = by.paint;
            const other = kept.get(by.entity);
            away.copy(car.position).sub(by.position).applyQuaternion(back.copy(by.rotation).invert());
            if (other) {
                //  The one that hit pays with the corner it led with: the
                //  fender, its lamp, and the spring behind them.
                const lead = away.x < 0 ? 0 : 1;
                strike(other, away.x, away.z, 0.52, by);
                crushCorner(by, other, 2 + lead, 0.57);
                crushCorner(by, other, lead, 0.75);
                other.rubbed = Math.min(1, other.rubbed + 0.45);
                other.rubbedBy = car.paint;
                other.leanRate += Math.sign(away.x) * 4.5;
                other.pitchRate += 1.2;
                other.nodRate -= 1.5;
                other.heaveRate -= 0.7;
            }
        }
    }
    const pace = Math.hypot(car.velocity.x, car.velocity.z);
    const isLoose = !isOnRoad(car.position.x, car.position.z);
    if (car.mode === CarMode.Ground && isLoose) wear.mud = Math.min(0.92, wear.mud + pace * seconds * 0.00016);
    //  The body rides on its springs over what the wheels follow.
    const land = wear.ride.ground;
    const rate = (land - wear.ground) / Math.max(seconds, 0.004);
    const jolt = Math.abs(rate) < 25 ? rate - wear.groundRate : 0;
    wear.ground = land;
    wear.groundRate = Math.abs(rate) < 25 ? rate : 0;
    if (car.mode === CarMode.Ground) {
        wear.heaveRate -= jolt * 0.55;
        if (isLoose) wear.heaveRate += (Math.random() - 0.5) * Math.min(1, pace / 25) * 26 * seconds;
    }
    //  Its boost lifts the nose and sits the tail down for as long as it pushes.
    const burn = stepBoost(car, seconds);
    const push = car.mode === CarMode.Ground ? Math.min(1, burn.power) : 0;
    if (burn.isPressed && push >= 0) {
        wear.nodRate += 0.75;
        wear.heaveRate -= 0.5;
    }
    wear.heaveRate += ((push * -0.022 - wear.heave) * 210 - wear.heaveRate * 11) * seconds;
    wear.heave = Math.max(-0.11, Math.min(0.1, wear.heave + wear.heaveRate * seconds));
    //  It hops, comes down on its tires, hops lower, and rocks to rest.
    if (car.mode !== CarMode.Ground) wear.hop = wear.hopRate = 0;
    else if (wear.hop > 0 || wear.hopRate > 0) {
        wear.hopRate -= 15 * seconds;
        wear.hop += wear.hopRate * seconds;
        if (wear.hop <= 0) {
            wear.hop = 0;
            wear.heaveRate += wear.hopRate * 0.5;
            wear.swayRate += wear.hopRate * 0.3 * Math.sign(wear.sway || 1);
            if (wear.hopRate < -2.2) knocks.push({ car, x: car.position.x, y: land, z: car.position.z, hard: 0.4, lost: undefined });
            wear.hopRate = wear.hopRate < -1.1 ? wear.hopRate * -0.42 : 0;
        }
    }
    //  A crushed corner's spring is bent with it: the car sits down on it.
    const [frontLeft, frontRight, rearLeft, rearRight] = wear.corners;
    const sag = (frontLeft + rearLeft - frontRight - rearRight) * 0.034;
    wear.bentAge += seconds;
    wear.loadRate += ((wear.loadTo - wear.load) * 130 - wear.loadRate * 11) * seconds;
    wear.load += wear.loadRate * seconds;
    wear.swayRate += ((sag - wear.sway) * 95 - wear.swayRate * 4.2) * seconds;
    wear.sway = Math.max(-0.26, Math.min(0.26, wear.sway + wear.swayRate * seconds));
    wear.nodRate += ((push * 0.05 - wear.nod) * 110 - wear.nodRate * 5) * seconds;
    wear.nod = Math.max(-0.13, Math.min(0.13, wear.nod + wear.nodRate * seconds));
    //  The loose door: the wind of driving presses it to, a turn throws it out,
    //  and rough ground keeps it flapping.
    if (wear.doorSide) {
        const wide = Math.max(0.42, 1.05 - pace * 0.013) + car.yawRate * car.speed * wear.doorSide * 0.012 + wear.sway * wear.doorSide * -1.5;
        wear.doorRate += ((wide - wear.door) * 46 - wear.doorRate * 4.2 + (Math.random() - 0.5) * Math.min(1, pace / 25) * 150) * seconds;
        wear.door += wear.doorRate * seconds;
        if (wear.door > 1.3 || wear.door < 0.12) {
            wear.door = Math.min(1.3, Math.max(0.12, wear.door));
            wear.doorRate *= -0.4;
        }
    }
    const turned = stepDriver(car, wear, pace, seconds);
    //  The instrument springs up on the closest car, a little past straight,
    //  and folds away again behind a car that lost the lead.
    wear.openRate += ((car.reading - wear.open) * 42 - wear.openRate * 9.5) * seconds;
    wear.open = Math.max(0, Math.min(1.06, wear.open + wear.openRate * seconds));
    const near = Math.max(0, Math.min(1, 1 - (car.distance - 15) / 130));
    wear.cups = (wear.cups + (2 + pace * 0.12 + near * near * 26) * Math.min(1, wear.open) * seconds) % (Math.PI * 2);
    const settle = Math.min(1, seconds * 6);
    const spare = turned - wear.headTurn;
    wear.headTurn += (spare - Math.PI * 2 * Math.round(spare / (Math.PI * 2))) * settle * wear.open;
    if (wear.open < 0.15) wear.headTurn = 0;
    wear.headTip += (Math.atan2(26, Math.max(12, car.distance)) * wear.open - wear.headTip) * settle;
    wear.mode = car.mode;
    wear.shovedAge = car.shovedAge;
    wear.slamAge = car.slamAge;
}

/** How the instrument on a car stands: open, where its head looks, and its
 *  foot. The light leaves it at `readLightPoint` of these (carShape.ts). */
export function readHead(entity: unknown) {
    const wear = kept.get(entity);
    return { open: wear?.open ?? 0, turn: wear?.headTurn ?? 0, tip: wear?.headTip ?? 0, foot: wear?.foot ?? instrumentFoot };
}

/** A car's body as it was last drawn, hop, lean and all. */
export const readBody = (entity: unknown) => kept.get(entity)?.drawn;
/** Which body a car wears, or nothing once its load is gone. */
export const readBodyName = (car: ShownCar): BodyName | undefined => (kept.get(car.entity)?.isBare ? undefined : readWorn(car));
/** How far its springs have thrown it off the ground. */
export const readHop = (entity: unknown) => kept.get(entity)?.hop ?? 0;

/** Settles once every body's file is in. */
export let carsReady: Promise<void> = Promise.resolve();

export function createCars(isBare: boolean) {
    const group = new Group();
    const words = makeWords(isBare);
    const sheets = { grime: loadGrime(), numbers: isBare ? words.texture : readNumbers(), words: words.texture };
    const cut = readCut();
    const batches: Batch[] = [];
    const add = (geometry: InstancedBufferGeometry, material: NodeMaterial, isCasting: boolean, renderOrder = 0, each = 1, like?: Batch) => {
        const batch = makeBatch(group, geometry, like || isBare ? material : withAir(material), cut, isCasting, renderOrder, each, like?.materials);
        batches.push(batch);
        return batch;
    };
    //  One of these for each body, once its file is in.
    const kinds: Partial<Record<BodyName, Record<"skin" | "farSkin" | "close" | "far" | "inner" | "glass", Batch>>> = {};
    //  Bare, one of these for each, with all of a truck in it.
    const wholes: Partial<Record<BodyName, Record<"near" | "small", Batch>>> = {};
    let wheels: Batch | undefined;
    let farWheels: Batch | undefined;
    let drawn = levels.whole;
    //  The first pictures draw each body both ways from an empty row, as
    //  nothing at all, so no shader is still being made when it is needed.
    const spare = most - 1;
    const plain = isBare ? loadPlain(new URL("./model/plain.bin", import.meta.url).href) : undefined;
    const rubber = loadModel(wheel);
    const lamp = isBare ? makeLampGlow() : undefined;
    if (lamp) group.add(lamp.mesh);
    carsReady = Promise.all([
        ...(Object.keys(bodies) as BodyName[]).map(async (name) => {
            const { model, lines, fit } = bodies[name];
            const all = { ...sheets, lines: loadSheet(lines) };
            const { meshes, neck, mast } = await loadModel(model);
            const { skin, parts, far, inner, glass } = meshes;
            const thin = await plain;
            if (thin) {
                const tire = (await rubber).meshes.far;
                if (!skin || !far || !inner || !glass || !tire) throw new Error(`${model} lacks a mesh. Build it again with model/build.py.`);
                const stand = mast ?? instrumentFoot;
                const pieces = (size: "near" | "small") => [
                    thin(`${name}.skin.${size}`, skin, part.skin),
                    thin(`${name}.far.${size}`, far, part.bolted),
                    thin(`${name}.inner.${size}`, inner, part.bolted),
                    thin(`${name}.glass.${size}`, glass, part.pane),
                    ...[0, 1, 2, 3].map((which) => thin(`wheel.far.${size}`, tire, part.wheel + which)),
                ];
                const joined = await startJob("join", [pieces("near"), pieces("small")], fit, stand);
                const [close, small] = joined ?? [];
                if (!close || !small) throw new Error(`${model} was not joined.`);
                feet[name] = mast;
                const material = withPlainAir(makeBareCar(all, stand));
                const near = add(shapeBare(close), material, false);
                wholes[name] = { near, small: add(shapeBare(small), material, false, 0, 1, near) };
                return;
            }
            const about = neckNode(neck ?? [0, 0, 0]);
            const foot = neckNode(mast ?? instrumentFoot);
            feet[name] = mast;
            if (!skin || !parts || !far || !inner || !glass) throw new Error(`${model} lacks a mesh. Build it again with model/build.py.`);
            const bolted = makeParts(all, about, foot, fit);
            const near = add(skin, makeSkin(all, about, foot, fit), true);
            kinds[name] = {
                skin: near,
                farSkin: near,
                close: add(parts, bolted, true),
                far: add(far, bolted, true),
                //  The cabin and the underside lie in the body's own shade.
                inner: add(inner, bolted, false),
                //  After the funnel's veil, before the dust.
                glass: add(glass, makeGlass(all, about, foot, fit), false, 22),
            };
        }),
        rubber.then(({ meshes }) => {
            if (isBare) return;
            const { wheel, far } = meshes;
            if (!wheel || !far) throw new Error("wheel.bin lacks a mesh. Build it again with model/build.py.");
            const which = new InstancedBufferAttribute(new Float32Array(most * 4).map((_, index) => index % 4), 1);
            for (const shape of [wheel, far]) shape.setAttribute("wheel", which);
            const rubber = makeWheel({ ...sheets, lines: sheets.grime });
            wheels = add(wheel, rubber, true, 0, 4);
            farWheels = add(far, rubber, true, 0, 4, wheels);
        }),
    ]).then(
        () => undefined,
        (why) => console.error("A car's file did not load.", why),
    );

    //  The dark under a car, where it stands on the ground.
    const under = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    const weight = new InstancedBufferAttribute(new Float32Array(most), 1);
    weight.setUsage(often);
    under.colorNode = vec3(0.004, 0.004, 0.005);
    const box = max(abs(uv().sub(0.5)).mul(vec2(3.1, 5.3)).sub(vec2(0.55, 1.6)), 0) as any;
    //  Darkest where each tire bears on it.
    const beside = uv().sub(0.5).mul(vec2(3.1, 5.3)) as any;
    const bears = length(vec2(abs(beside.x).sub(wheelTrack), abs(beside.y.add((axleFront + axleRear) / 2)).sub((axleRear - axleFront) / 2)).div(vec2(0.24, 0.38))) as any;
    //  Bare, it stands for the sun's shadow too, and lies wider.
    const dark = max(smoothstep(isBare ? 1.05 : 0.85, 0, length(box)).mul(isBare ? 0.92 : 0.8), smoothstep(1, 0.25, bears).mul(0.93)) as any;
    under.opacityNode = dark.mul(instancedBufferAttribute(weight) as any);
    under.fog = false;
    under.polygonOffset = true;
    under.polygonOffsetFactor = -2;
    under.polygonOffsetUnits = -8;
    const flatPlane = new PlaneGeometry(3.1, 5.3);
    flatPlane.rotateX(-Math.PI / 2);
    const shades = new InstancedMesh(flatPlane, under, most);
    shades.instanceMatrix.setUsage(often);
    shades.frustumCulled = false;
    shades.renderOrder = 1;
    const footing = makeFooting();
    const boosts = makeBoosts();
    group.add(skids, shades, soil, gouges, footing.mesh, grains.mesh, boosts.group);

    const slope = new Vector3();
    const matrix = new Matrix4();
    const local = new Matrix4();
    const wheelMatrix = new Matrix4();
    const at = new Vector3();
    const scale = new Vector3(1, 1, 1);
    const spin = new Quaternion();
    const steer = new Quaternion();
    const xAxis = new Vector3(1, 0, 0);
    const yAxis = new Vector3(0, 1, 0);
    const zAxis = new Vector3(0, 0, 1);
    const rocked = new Quaternion();
    const faulty = new Quaternion();
    const faced = new Quaternion().setFromAxisAngle(yAxis, Math.PI);
    const tireScale = new Vector3().setScalar(tireRadius / tireShaped);
    const writeRows = (slot: number, row: number, from: Matrix4) => {
        const e = from.elements;
        for (let r = 0; r < 3; r++) carRow(slot, row + r).set(e[r] ?? 0, e[r + 4] ?? 0, e[r + 8] ?? 0, e[r + 12] ?? 0);
    };

    return {
        object: group,
        setLevel(level: CarsLevel) {
            drawn = levels[level];
            setSoilShare(drawn.soil);
        },
        update() {
            const { cars, mine } = shown;
            const seconds = shown.delta;
            const isLooked = import.meta.env?.DEV && "lensDev" in window;
            if (mine && !isLooked) {
                at.copy(mine.position);
                at.y += 0.9;
                own.value.set(at.x, at.y, at.z, at.distanceTo(stormUniforms.eye.value));
            } else own.value.w = 0;
            const count = Math.min(most, cars.length);
            stepMirror(seconds);
            for (const batch of batches) batch.begin();
            footing.begin();
            boosts.begin();
            lamp?.begin();
            //  The lens keeps my car in view, so that way is ahead.
            ahead.set(0, 0, 0);
            if (mine) ahead.copy(mine.position).sub(stormUniforms.eye.value).normalize();
            //  Nearest first, so what a car hides is never shaded.
            order.length = 0;
            for (let index = 0; index < count; index++) {
                order.push(index);
                reach[index] = cars[index]?.position.distanceToSquared(stormUniforms.eye.value) ?? 0;
            }
            order.sort((a, z) => (reach[a] ?? 0) - (reach[z] ?? 0));
            for (const index of order) {
                const car = cars[index];
                if (!car) continue;
                let wear = kept.get(car.entity);
                if (!wear) {
                    wear = makeWear(0.5);
                    wear.seed = Number.NaN;
                    kept.set(car.entity, wear);
                }
                stepWear(car, wear, seconds);
                rocked.copy(car.rotation);
                if (car.mode === CarMode.Ground) rocked.multiply(spin.setFromAxisAngle(zAxis, wear.sway)).multiply(spin.setFromAxisAngle(xAxis, wear.nod));
                if (car.isTumbling && !wear.ride.isDown) wear.isFalling = true;
                if (standCar(car, wear.ride, rocked, wear.heave + wear.hop, seconds, matrix)) {
                    comeDown(car, wear, wear.isFalling);
                    wear.isFalling = false;
                }
                wear.drawn.copy(matrix);
                writeRows(index, Row.Body, matrix);
                const { x, z } = car.position;
                const land = wear.ride.ground;
                slope.set(readHeight(x - 1, z) - readHeight(x + 1, z), 2, readHeight(x, z - 1) - readHeight(x, z + 1)).normalize();
                spin.setFromUnitVectors(yAxis, slope).multiply(steer.setFromAxisAngle(yAxis, car.yaw));
                at.set(x, land + 0.05, z);
                local.compose(at, spin, scale);
                shades.setMatrixAt(index, local);
                weight.setX(index, Math.max(0, 1 - Math.max(0, car.position.y - land - 0.1) / 2.4));
                const color = paintColors[car.paint % paintColors.length] ?? new Color(readPaint(0));
                const seatMark = Math.max(0, car.paint) % paints.length;
                const body = readWorn(car);
                wear.foot = feet[body] ?? instrumentFoot;
                carRow(index, Row.Tint).set(color.r, color.g, color.b, readPaintItem(car.paint).panel);
                if (car.name) words.name(seatMark, car.name);
                const burn = readBoost(car.entity);
                const wind = car.slamAge < slam.windUp + 0.2 ? 1 : 0;
                const isHonking = car.isHornHeld || car.honkAge < honks;
                carRow(index, Row.Lamps).set(
                    isHonking || car.speed < car.lastSpeed - 0.05 ? 1 : 0.08 + Math.min(1, burn.power) * 0.1,
                    //  Past 1 the headlamps flare too.
                    isHonking ? 2 : car.isBoosting ? 1 : 0,
                    isHonking || (wind && car.slamSide < 0) ? 1 : 0,
                    isHonking || (wind && car.slamSide > 0) ? 1 : 0,
                );
                carRow(index, Row.Hurt).set(wear.front, wear.rear, wear.left, wear.right);
                carRow(index, Row.Worn).set(wear.mud, 1, wear.look, seatMark);
                carRow(index, Row.Loose).set(wear.hangFront, wear.hangRear, wear.load, wear.load * -0.55);
                carRow(index, Row.Corner).set(...wear.corners);
                const left = paintColors[wear.rubbedBy % paintColors.length] ?? color;
                carRow(index, Row.Rubbed).set(left.r, left.g, left.b, wear.rubbed);
                carRow(index, Row.Boost).set(burn.power, burn.kick, Math.max(-0.3, Math.min(0.3, car.slide * -0.03)), 0);
                carRow(index, Row.Mast).set(wear.open, wear.cups, wear.headTurn, wear.headTip);
                carRow(index, Row.Driver).set(wear.lean, wear.pitch, Math.max(-1.5, Math.min(1.5, car.steer * -1.7)), wear.brace * 0.16 + wear.pitch * 0.5);
                //  Far enough behind the lens, not even its shadow is seen.
                away.copy(car.position).sub(stormUniforms.eye.value);
                const isSeen = isLooked || away.dot(ahead) > -20;
                const kind = kinds[body];
                const whole = wholes[body];
                if (isSeen && whole) {
                    whole[away.lengthSq() < drawn.close ** 2 ? "near" : "small"].put(index, !car.isMine && isBetween(away), false);
                    if (burn.power + burn.kick > 0) boosts.put(index);
                    lamp?.put(matrix, wear, color);
                }
                if (isSeen && kind) {
                    const isCut = !car.isMine && isBetween(away);
                    const far = away.lengthSq();
                    const isCasting = far < drawn.shadow ** 2;
                    const isClose = far < drawn.close ** 2;
                    (isClose ? kind.skin : kind.farSkin).put(index, isCut, isCasting);
                    kind.glass.put(index, isCut);
                    (isClose ? kind.close : kind.far).put(index, isCut, isCasting);
                    if (far < drawn.cabin ** 2) kind.inner.put(index, isCut);
                    (far < drawn.wheel ** 2 ? wheels : farWheels)?.put(index, isCut, isCasting);
                    if (burn.power + burn.kick > 0) boosts.put(index);
                }
                const { ride } = wear;
                carRow(index, Row.Tires).set(...ride.flats);
                carRow(index, Row.Broken).set(wear.door * wear.doorSide, wear.isPaneOut ? 1 : 0, wear.isBare ? 1 : 0, ride.blur);
                spin.setFromAxisAngle(xAxis, -ride.turned);
                for (let slot = 0; slot < 4; slot++) {
                    //  Every wheel's face looks out of its own side.
                    steer.setFromAxisAngle(yAxis, slot < 2 ? -car.steer * 0.45 : 0).multiply(spin);
                    if (slot % 2 === 0) steer.multiply(faced);
                    //  Behind a crushed corner the wheel leans in at the top, and
                    //  runs out of true.
                    const splay = wear.corners[slot] ?? 0;
                    if (splay > 0.1) steer.premultiply(faulty.setFromAxisAngle(zAxis, (slot % 2 ? 1 : -1) * splay * (0.17 + Math.sin(ride.turned) * 0.05)));
                    local.compose(placeWheel(ride, slot, at), steer, tireScale);
                    wheelMatrix.multiplyMatrices(matrix, local);
                    writeRows(index, Row.Wheels + slot * 3, wheelMatrix);
                    if (isSeen && !isBare && car.mode === CarMode.Ground && away.lengthSq() < 60 * 60) footing.put(wheelMatrix, car.yaw + (slot < 2 ? -car.steer * 0.45 : 0), car.speed);
                }
            }
            weight.needsUpdate = true;
            shades.count = count;
            shades.instanceMatrix.needsUpdate = true;
            if (isWarming() && count < spare) {
                for (const batch of batches) {
                    batch.put(spare, false);
                    batch.put(spare, true);
                }
                boosts.put(spare);
            }
            for (const batch of batches) batch.flush();
            footing.flush();
            boosts.flush();
            lamp?.flush();
        },
        dispose() {
            for (const batch of batches) batch.dispose();
            flatPlane.dispose();
        },
    };
}
