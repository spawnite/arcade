import type { ShownCar } from "../../scene";
import type { Fit } from "../carSkin";

type Any = any;
export type Place = readonly [x: number, y: number, z: number];
/** Four numbers the page works out for one truck each picture, for its own moving parts. */
export type Swing = readonly [number, number, number, number];
/** Where a corner turns about, in the truck's own space, and by how much about y. */
export type Hinge = (at: Any, rig: Any, swing: Any) => { pivot: Any; angle: Any };

/** A truck that is sold: a look over the free one, which stays underneath. Its files are fetched when somebody wears it. */
export interface SoldTruck {
    /** What model/build.py and tools/plainCars.mjs write. */
    model: string;
    lines: string;
    plain: string;
    /** What stands higher than its own driver may see: `at` its foot, in the truck's middle, and `own` its height to that
     *  driver, a share of the whole. Where lower is not enough, `mine` is a shape of its own that this driver sees, at every level. */
    top?: { whole: string; far: string; at: readonly [0, y: number, z: number] } & ({ own: number; mine?: never } | { mine: string; own?: never });
    /** What a fall throws beside the top: a file with a mesh for each kind, and how many of each. */
    thrown: { file: string; counts: Readonly<Record<string, number>> };
    /** Parts of the top that come off one by one while the funnel has it: the kind in `thrown`'s file, and the seconds
     *  after it left the ground. The first is rig 30 of the top, the next 31, and so on. */
    sheds?: readonly (readonly [kind: string, after: number])[];
    /** Thin things that flutter down, such as paper or feathers. */
    flutter?: boolean;
    /** Where it wears its number, plate and name. */
    fit: Fit;
    /** Its folded storm instrument stands in the open. Else it is out of sight until it is used. */
    showsMast?: boolean;
    /** Rigs 14 and 15 go with the top in a fall. */
    foldsSwings?: boolean;
    /** The mouth of a chimney: the boost puffs from it. */
    smoke?: Place;
    /** The parts of rigs 14 and 15: `swing` eases from what it gave last, `hinge` is built into this truck's shaders alone. */
    swing?(car: ShownCar & { isBroken: boolean }, was: Swing, seconds: number): Swing;
    hinge?: Hinge;
    /** What swings is a bit of life and no more: a truck far off is left as it is. */
    isStillFarOff?: boolean;
    /** Moves corners of the top itself, in the top's own space, by the same `swing`: where one goes and the way it then faces. */
    stirs?(at: Any, way: Any, rig: Any, swing: Any): { at: Any; way: Any };
    /** The hide on its top (code 18) has hair, near the lens and not at the plainest level. */
    isHairy?: boolean;
}
