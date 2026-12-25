import { forFilm } from "../film";
import { DataTexture, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, NearestFilter, NoColorSpace, RepeatWrapping, RGBAFormat, UnsignedByteType } from "three";
import { texture, vec4 } from "three/tsl";
import { type Crop, patternSpan } from "../../world/fields";
import { startJob } from "../load/jobs";
import { size } from "./fieldPaint";

//  The farmland drawn into three sheets the ground and the grass read: how
//  far each spot lies from a border, a lane, a yard and a creek, what color
//  and height grows there, and how its rows run.

function sheet(isHalf: boolean, isNearest: boolean) {
    const made = new DataTexture(null, size, size, RGBAFormat, isHalf ? HalfFloatType : UnsignedByteType);
    made.colorSpace = NoColorSpace;
    made.wrapS = made.wrapT = RepeatWrapping;
    made.magFilter = isNearest ? NearestFilter : LinearFilter;
    made.minFilter = isNearest ? NearestFilter : isHalf ? LinearFilter : LinearMipmapLinearFilter;
    made.generateMipmaps = !isNearest && !isHalf;
    made.anisotropy = isHalf || isNearest ? 1 : forFilm(16, 8);
    return made;
}

const nearSheet = sheet(true, false);
const tintSheet = sheet(false, false);
const waySheet = sheet(false, true);
//  Nothing grows until a worker has painted them.
let near = new Uint16Array(0);
let ways = new Uint8Array(0);

/** Settles once the sheets are painted. */
export const fieldsReady = startJob("fields").then((painted) => {
    if (!painted) return;
    ({ near, ways } = painted);
    for (const [made, data] of [[nearSheet, near], [tintSheet, painted.tints], [waySheet, ways]] as const) {
        made.image = { data, width: size, height: size } as never;
        made.needsUpdate = true;
    }
});

/** x metres inside a field's border, y to a lane, z to a creek, w inside a yard. */
export const readNear = (p: any): any => texture(nearSheet, p.div(patternSpan));
/** rgb what grows, w how high it stands in metres. */
export const readTint = (p: any, slopes?: readonly [any, any]): any => {
    const plain = texture(tintSheet, p.div(patternSpan)) as any;
    const held = (slopes ? plain.grad(slopes[0].div(patternSpan), slopes[1].div(patternSpan)) : plain) as any;
    return vec4(held.rgb.mul(held.rgb), held.a.mul(255 / 200));
};
/** x the crop, y 1 where rows run along z, z the field's own number, w its
 *  bend in metres, over 30 for a circle. */
export const readWay = (p: any): any => {
    const held = texture(waySheet, p.div(patternSpan)) as any;
    return vec4(held.x.mul(255 / 40).add(0.1).floor(), held.y, held.z, held.w.mul(255 / 8));
};
/** Whether `holdsCrop` can be asked yet. */
export const areFieldsPainted = () => ways.length > 0;
/** Whether any of `crop` grows in the square of `half` metres round x, z. */
export function holdsCrop(x: number, z: number, half: number, crop: Crop) {
    const steps = 6;
    for (let row = 0; row <= steps; row++)
        for (let column = 0; column <= steps; column++) {
            const u = Math.floor(((x - half + (column / steps) * half * 2) / patternSpan) * size);
            const v = Math.floor(((z - half + (row / steps) * half * 2) / patternSpan) * size);
            const at = ((((v % size) + size) % size) * size + (((u % size) + size) % size)) * 4;
            if (ways[at] === crop * 40 && !isBorder(at)) return true;
        }
    return false;
}
/** Outside every field, by the half float's sign. */
const isBorder = (at: number) => ((near[at] ?? 0) & 0x8000) !== 0;
