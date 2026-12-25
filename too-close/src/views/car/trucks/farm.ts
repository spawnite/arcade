import { cos, distance, select, sin, smoothstep, vec3 } from "three/tsl";
import type { SoldTruck } from "./kind";

type Any = any;
/** Where her ears and her neck turn, in the space of model/farm-top.bin (model/cow.py). */
const ears = { left: vec3(-0.686, 0.858, 0.094), right: vec3(-0.421, 0.882, 0.105) };
const neck = { x: -0.545, z: 0.03, head: vec3(-0.55, 0.8, 0.27), most: 0.26 };
/** The clock turns over here: every beat below fits into it a whole number of times. */
const turnsOver = 60;
const beat = (clock: number, times: number, late = 0) => Math.sin(((clock * times) / turnsOver + late) * Math.PI * 2);
/** A short flick once in a beat. */
const flick = (clock: number, times: number, late: number) => Math.max(0, beat(clock, times, late)) ** 30;
const aboutZ = (v: Any, angle: Any) => vec3(v.x.mul(cos(angle)).sub(v.y.mul(sin(angle))), v.x.mul(sin(angle)).add(v.y.mul(cos(angle))), v.z) as Any;
const aboutY = (v: Any, angle: Any) => vec3(v.x.mul(cos(angle)).add(v.z.mul(sin(angle))), v.y, v.z.mul(cos(angle)).sub(v.x.mul(sin(angle)))) as Any;

export const farmPickup: SoldTruck = {
    model: new URL("../model/farm.bin", import.meta.url).href,
    lines: new URL("../model/farm.png", import.meta.url).href,
    plain: new URL("../model/farm-plain.bin", import.meta.url).href,
    //  The cow: no higher than the luggage of the free trucks, so its own driver sees all of her.
    top: { whole: new URL("../model/farm-top.bin", import.meta.url).href, far: new URL("../model/farm-top-far.bin", import.meta.url).href, at: [0, 0.985, 1.52], own: 1 },
    thrown: { file: new URL("../model/farm-throw.bin", import.meta.url).href, counts: { straw: 3, plank: 4, can: 2 } },
    fit: { number: [-0.05, 0.8, 0.48], gate: [0, 0], plate: 0.535, out: [1.72, 0.76], name: [0.795, 0.88], wipers: { front: [[-0.5, 1.09, 0.46], [0.12, 1.09, 0.46]], rear: [0, -9, 0] } },
    isStillFarOff: true,
    isHairy: true,
    /** Her head, each ear, and her clock. Now and then she looks to one side, she sways out of a turn, and in the air she looks everywhere. */
    swing(car, was, seconds) {
        const clock = (was[3] + seconds) % turnsOver;
        const wild = car.isTumbling;
        const glance = beat(clock, 5);
        const looks = wild ? beat(clock, 80) : Math.max(-1, Math.min(1, Math.sign(glance) * Math.max(0, Math.abs(glance) - 0.5) * 2 + car.yawRate * 0.4));
        const pace = Math.min(1, seconds * (wild ? 12 : 3));
        const lift = wild ? 0.5 : 0;
        return [
            was[0] + (looks * neck.most - was[0]) * pace,
            Math.max(lift, flick(clock, 11, 0) * 0.5),
            Math.max(lift, flick(clock, 13, 0.4) * 0.5),
            clock,
        ];
    },
    stirs(at, way, rig, swing) {
        const isLeft = rig.sub(34).abs().lessThan(0.5) as Any;
        const isRight = rig.sub(35).abs().lessThan(0.5) as Any;
        const pivot = select(isLeft, ears.left, ears.right) as Any;
        const lift = select(isLeft, swing.y.negate(), select(isRight, swing.z, 0)) as Any;
        const lifted = aboutZ(at.sub(pivot), lift).add(pivot) as Any;
        const turn = swing.x.mul(smoothstep(0.52, 0.3, distance(at, neck.head))) as Any;
        const foot = vec3(neck.x, 0, neck.z);
        return { at: aboutY(lifted.sub(foot), turn).add(foot), way: aboutY(aboutZ(way, lift), turn) };
    },
};
