import type { SoldTruck } from "./kind";

/** The ice cream truck: its box keeps its cream, and everything under the wave takes the driver's paint. */
export const iceCreamTruck: SoldTruck = {
    model: new URL("../model/icecream.bin", import.meta.url).href,
    lines: new URL("../model/icecream.png", import.meta.url).href,
    plain: new URL("../model/icecream-plain.bin", import.meta.url).href,
    top: { whole: new URL("../model/icecream-top.bin", import.meta.url).href, far: new URL("../model/icecream-top-far.bin", import.meta.url).href, at: [0, 1.7, 1.62], mine: new URL("../model/icecream-top-mine.bin", import.meta.url).href },
    thrown: { file: new URL("../model/icecream-throw.bin", import.meta.url).href, counts: {} },
    //  Rigs 30 to 33 of its top, in turn, and the seconds after it leaves the ground.
    sheds: [["scoopLeft", 0.4], ["scoopRight", 0.9], ["scoopTop", 1.4], ["cone", 1.9]],
    fit: { number: [-0.21, 0.79, 0.38], gate: [0.815, 0.34], plate: 0.535, out: [1.72, 9], name: [1.275, 0.7], wipers: { front: [[-0.52, 1.1, 0.48], [0.1, 1.1, 0.48]], rear: [0, -9, 0] } },
};
