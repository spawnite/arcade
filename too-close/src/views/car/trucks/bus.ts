import { float, select, vec3 } from "three/tsl";
import type { SoldTruck, Swing } from "./kind";

/** How far each stands open, in radians: the STOP arm straight out to the left, the back door thrown wide or hanging. */
const arm = { out: 1.5, holds: 0.7, pace: 9 };
/** It brakes when its speed falls this far under where it was, followed at this pace: 2.4 m/s on the brake, 1.1 in a drift, 0.6 off the gas. */
const brakes = { by: 1.6, pace: 8 };
const door = { thrown: 1.9, hangs: 1.6, sway: 0.25, pace: 14 };
const near = (was: number, to: number, pace: number, seconds: number) => to + (was - to) * Math.exp(-pace * seconds);

/** The short school bus. Its files' names say `bus`: the key it is sold by is `schoolBus`. */
export const schoolBus: SoldTruck = {
    model: new URL("../model/bus.bin", import.meta.url).href,
    lines: new URL("../model/bus.png", import.meta.url).href,
    plain: new URL("../model/bus-plain.bin", import.meta.url).href,
    //  Its raised roof, over half as high to its own driver.
    top: { whole: new URL("../model/bus-top.bin", import.meta.url).href, far: new URL("../model/bus-top-far.bin", import.meta.url).href, at: [0, 1.742, 0], own: 0.56 },
    thrown: { file: new URL("../model/bus-throw.bin", import.meta.url).href, counts: { sheet: 7, dart: 3, crumple: 3, book: 2 } },
    flutter: true,
    fit: { number: [-0.275, 0.77, 0.36], gate: [0, 0], plate: 0.505, out: [1.7, 9], name: [1.4, 0.42], wipers: { front: [[-0.5, 1.155, 0.36], [0.1, 1.155, 0.36]], rear: [0, -9, 0] } },
    /** The arm's angle, the door's, for how many more seconds the arm stays out, since a brake is tapped and an arm is slow, and the speed it had. */
    swing(car, was, seconds): Swing {
        const isThrown = car.isTumbling;
        const holds = was[3] - Math.max(0, car.speed) > brakes.by || isThrown ? arm.holds : Math.max(0, was[2] - seconds);
        const sway = Math.max(-door.sway, Math.min(door.sway, car.yawRate * 0.15));
        return [
            near(was[0], holds > 0 ? arm.out : 0, arm.pace, seconds),
            near(was[1], isThrown ? door.thrown : car.isBroken ? door.hangs + sway : 0, door.pace, seconds),
            holds,
            near(was[3], Math.max(0, car.speed), brakes.pace, seconds),
        ];
    },
    //  The hinges of model/bus.py: `arm_pin` and `door_pin`.
    hinge(_at, rig, swing) {
        const isArm = rig.greaterThan(13.5).and(rig.lessThan(14.5));
        const isDoor = rig.greaterThan(14.5).and(rig.lessThan(15.5));
        return { pivot: select(isArm, vec3(-0.95, 0, 1.94), vec3(0.325, 0, 2.05)), angle: select(isArm, swing.x, select(isDoor, swing.y, float(0))) };
    },
};
