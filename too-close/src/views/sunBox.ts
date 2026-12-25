import { Vector3 } from "three";
import { forFilm } from "./film";

/** The box the sun's shadow is drawn in, round my car: metres to each side, from how far off the light looks, and how far. */
export const sunBox = { wide: forFilm(140, 62), from: 200, far: 420 };

/** Where the light that throws the shadows comes from: the low sun, or a storm that burns. */
export const sunWay = new Vector3(-0.5, 0.125, -0.86).normalize();

interface Place {
    x: number;
    y: number;
    z: number;
}
/** Whether something of a car's size at `at` may throw a shadow into the box round `middle`, with the sun toward `sun`. */
export function isInSunBox(at: Place, middle: Place, sun: Place, size = 4) {
    const [x, y, z] = [at.x - middle.x, at.y - middle.y, at.z - middle.z];
    const along = x * sun.x + y * sun.y + z * sun.z;
    if (along > sunBox.from + size || along < sunBox.from - sunBox.far - size) return false;
    return Math.sqrt(Math.max(0, x * x + y * y + z * z - along * along)) < sunBox.wide * Math.SQRT2 + size;
}
