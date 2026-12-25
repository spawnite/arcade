import { float, max, mix, smoothstep, texture3D, vec3 } from "three/tsl";
import { readStormNoise } from "../storm/noise";

//  Cut land, stubble and hay, is the palest there is, and nothing stands on it
//  that would break it. So its soil shows through in patches, its clods throw
//  long shade under the low sun, and it dries lighter in one place than in the
//  next.

type Any = any;

/** How thin the straw is, 0 to 1. Past a half the soil's own stones show. Hay grows again, so less of it does. */
export const readBared = (cut: Any, isHay: Any, rough: Any, clod: Any): Any => smoothstep(0.49, 0.58, rough.mul(0.62).add(clod.mul(0.38)).sub(isHay.mul(0.045))).mul(cut);

/** What cut land is times, by its own unevenness: long shade behind each clump
 *  and rise, never much lighter than it was. `sun` its flat way, `far` metres
 *  to the lens, `fine` the noise at p over 7.3 m. */
export function readPale(p: Any, sun: Any, far: Any, fine: Any, broad: Any, vast: Any): Any {
    const noise = readStormNoise();
    //  Rises as broad as a truck, seen past the first few lengths.
    const toSun = (texture3D(noise, vec3(p.x.add(sun.x.mul(1.1)).div(7.3), 0.2, p.y.add(sun.y.mul(1.1)).div(7.3))) as Any).r;
    const shade = toSun.sub(fine.r) as Any;
    const isSeen = smoothstep(420, 60, far).mul(0.8).add(0.2) as Any;
    const long = float(1).sub(max(shade, 0).mul(3.6)).add(max(shade.negate(), 0).mul(1.5));
    const dried = mix(float(0.72), float(1.1), smoothstep(0.32, 0.64, broad.mul(0.62).add(vast.mul(0.38)))) as Any;
    return mix(float(1), long.clamp(0.42, 1.24), isSeen).mul(dried);
}
