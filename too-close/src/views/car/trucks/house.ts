import { abs, float, select, sign, sin, vec3 } from "three/tsl";
import type { SoldTruck } from "./kind";

//  The second window's shutters, folded back against the wall. Rig 14 hangs before the window, 15 behind it, each at the window's edge.
const hung = { x: 0.88, before: 0.78, behind: 1.28 };
/** The clock turns over here, a whole number of turns for every beat below. */
const turnsOver = 20 * Math.PI;

export const littleHouse: SoldTruck = {
    model: new URL("../model/house.bin", import.meta.url).href,
    lines: new URL("../model/house.png", import.meta.url).href,
    plain: new URL("../model/house-plain.bin", import.meta.url).href,
    //  The roof, its gables, the porch roof and the chimney. Its own driver sees it at half its height, which still meets the walls.
    top: { whole: new URL("../model/house-top.bin", import.meta.url).href, far: new URL("../model/house-top-far.bin", import.meta.url).href, at: [0, 1.735, 0.45], own: 0.515 },
    thrown: { file: new URL("../model/house-throw.bin", import.meta.url).href, counts: { shutter: 4, box: 2 } },
    sheds: [["pot", 0.35], ["chimney", 0.9]],
    fit: { number: [-0.04, 0.775, 0.34], gate: [0, 0], plate: 0.79, out: [1.7, 1.55], name: [0.944, 0.54], wipers: { front: [[-0.5, 1.135, 0.46], [0.12, 1.135, 0.46]], rear: [0, -9, 0] } },
    foldsSwings: true,
    smoke: [-0.43, 2.53, 0.95],
    //  How far they bang about, a clock, and how much they rattle at the wheel.
    swing: (car, was, seconds) => {
        const wild = car.isTumbling ? 1 : 0;
        const amount = was[0] + (wild - was[0]) * Math.min(1, seconds * (wild > was[0] ? 6 : 2.5));
        const rattle = Math.min(1, Math.abs(car.speed) / 30);
        return [amount, (was[1] + seconds * (7 + 4 * amount) * Math.min(1, rattle + amount * 2)) % turnsOver, rattle, 0];
    },
    hinge: (at, rig, swing) => {
        const isBefore = abs(rig.sub(14)).lessThan(0.5);
        const isBehind = abs(rig.sub(15)).lessThan(0.5);
        const side = sign(at.x);
        const out = side.mul(isBefore.select(-1, 1));
        //  No two on one beat: tenths, so that the clock's turn is never seen.
        const beat = isBefore.select(side.mul(0.1).add(1), side.mul(-0.2).add(1.3));
        const wave = sin(swing.y.mul(beat).add(out.mul(1.1)));
        const open = swing.x.mul(wave.mul(1.05).add(1.25)).add(swing.z.mul(wave.add(1)).mul(0.05));
        return { pivot: vec3(side.mul(hung.x), 0, isBefore.select(hung.before, hung.behind)), angle: select(isBefore.or(isBehind), open.mul(out), float(0)) };
    },
};
