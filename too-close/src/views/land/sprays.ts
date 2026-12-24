import { DataTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RGBAFormat, UnsignedByteType } from "three";
import { texture } from "three/tsl";
import { forFilm } from "../film";
import { startJob } from "../load/jobs";
import { columns, rows, type Spray } from "./leaves";

export { Spray } from "./leaves";

//  The leaves' sheet (leaves.ts), empty until a worker has drawn it.
const sheet = new DataTexture(null, 1, 1, RGBAFormat, UnsignedByteType);
sheet.colorSpace = NoColorSpace;
sheet.magFilter = LinearFilter;
sheet.minFilter = LinearMipmapLinearFilter;
sheet.generateMipmaps = false;
sheet.anisotropy = forFilm(16, 4);
sheet.flipY = false;

/** Settles once the leaves are drawn. */
export const leavesReady = startJob("leaves").then((levels) => {
    const whole = levels?.[0];
    if (!whole) return;
    sheet.image = whole as never;
    sheet.mipmaps = levels as never;
    sheet.needsUpdate = true;
});

export const readSprays = (at: any): any => texture(sheet, at);
/** The low corner of a spray on the sheet, and how much of the sheet it is. */
export const sprayAt = (spray: Spray) => [(spray % columns) / columns, Math.floor(spray / columns) / rows] as const;
export const spraySize = [1 / columns, 1 / rows] as const;
