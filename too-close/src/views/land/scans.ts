import { runAfterLoadingScreen } from "@spawnite/engine";
import { forFilm } from "../film";
import { startJob } from "../load/jobs";
import { isPhone } from "../phone";
import { slopesOf, workedOut } from "../where";
import { readScan } from "./scanRead";
import { DataArrayTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, RGBAFormat, UnsignedByteType } from "three";
import { float, Fn, If, int, texture, vec3 } from "three/tsl";

//  Scanned surfaces, packed by tools/pack_scans.py: a color layer holds each
//  spot over the scan's own mean, so what reads it keeps its own palette, and
//  a detail layer holds the slope and the height.

export enum Ground {
    Straw = 0,
    Turf = 1,
    Soil = 2,
    Mud = 3,
    Asphalt = 4,
    Gravel = 5,
}
export enum Build {
    Planks = 0,
    Siding = 1,
    Tin = 2,
    Rust = 3,
    Shingles = 4,
    Brick = 5,
    Bark = 6,
}

function load(file: string, size: number, layers: number, canWait = false) {
    const data = new Uint8Array(size * size * layers * 4).fill(128);
    const made = new DataArrayTexture(data, size, size, layers);
    made.format = RGBAFormat;
    made.type = UnsignedByteType;
    made.colorSpace = NoColorSpace;
    made.wrapS = made.wrapT = RepeatWrapping;
    made.magFilter = LinearFilter;
    made.minFilter = LinearMipmapLinearFilter;
    made.generateMipmaps = true;
    made.anisotropy = forFilm(16, 8);
    made.needsUpdate = true;
    const read = async () => {
        try {
            const answer = await fetch(`${import.meta.env.BASE_URL}assets/${file}`);
            if (!answer.ok) throw new Error(`${file} answered ${answer.status}`);
            const [packed, height] = [await answer.arrayBuffer(), size * layers];
            //  One that waits comes beside the pictures, so another thread reads it. The first ones hold nothing but the load.
            const points = canWait ? await startJob("scan", packed, size, height) : await readScan(packed, size, height);
            if (!points) return;
            data.set(points);
            made.needsUpdate = true;
        } catch (reason) {
            console.error(`${file} did not load`, reason);
        }
    };
    if (typeof createImageBitmap === "function" && typeof document !== "undefined") {
        if (canWait) runAfterLoadingScreen(() => void read());
        else void read();
    }
    return made;
}

const ground = isPhone ? load("land-ground-small.webp", 512, 6) : load("land-ground.webp", 1024, 6);
//  The plainest level reads the slopes in the ruts alone, once there are any.
const groundDetail = isPhone ? load("land-ground-detail-small.webp", 512, 6, true) : load("land-ground-detail.webp", 1024, 6);
const build = load("land-build.webp", 512, 7);
const buildDetail = load("land-build-detail.webp", 512, 7, isPhone);

type Slopes = readonly [any, any];
const look = (from: DataArrayTexture, uv: any, layer: any, slopes?: Slopes): any => {
    const held = (texture(from, uv) as any).depth(int(layer));
    return (slopes ? held.grad(...slopes) : held).rgb;
};
const readColor = (from: DataArrayTexture, uv: any, layer: any, slopes?: Slopes): any => {
    const held = look(from, uv, layer, slopes);
    return held.mul(held).mul(4);
};
/** xy the slope, z the height 0 to 1. */
const readDetail = (from: DataArrayTexture, uv: any, layer: any, slopes?: Slopes): any => {
    const held = look(from, uv, layer, slopes);
    return vec3(held.xy.sub(0.5).mul(2), held.z);
};
export const readGroundScan = (uv: any, layer: any) => readColor(ground, uv, layer);
export const readGroundDetail = (uv: any, layer: any) => readDetail(groundDetail, uv, layer);
export const readBuildScan = (uv: any, layer: any) => readColor(build, uv, layer);
export const readBuildDetail = (uv: any, layer: any) => readDetail(buildDetail, uv, layer);
/** A scan read only where `is` holds, and `plain` elsewhere. How sharp it is there is told by its slopes, taken before. */
const readWhere = (read: typeof readColor, from: DataArrayTexture, plain: () => any) => (is: any, uv: any, layer: any): any =>
    (Fn(() => {
        const slopes = slopesOf(uv);
        //  What picks the scan is read by others too.
        const which = workedOut(layer, float(0));
        const said = plain().toVar() as any;
        If(is, () => {
            said.assign(read(from, uv, which, slopes));
        });
        return said;
    }) as any)().toVar();
export const readGroundScanWhere = readWhere(readColor, ground, () => vec3(1));
export const readGroundDetailWhere = readWhere(readDetail, groundDetail, () => vec3(0, 0, 0.5));
export const readBuildScanWhere = readWhere(readColor, build, () => vec3(1));
export const readBuildDetailWhere = readWhere(readDetail, buildDetail, () => vec3(0, 0, 0.5));
void float;
