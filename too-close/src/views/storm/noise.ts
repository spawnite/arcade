import { Data3DTexture, DataArrayTexture, LinearFilter, LinearMipmapLinearFilter, RedFormat, RepeatWrapping, RGBAFormat, UnsignedByteType } from "three";
import { startJob } from "../load/jobs";
import { size } from "./noiseData";

//  One tiling 3D noise every cloud, funnel and dust reads: red a soft
//  billow with worley cut out of it, green and blue finer worley, alpha
//  smooth value noise.

const noise = new Data3DTexture(new Uint8Array(size ** 3 * 4), size, size, size);
noise.format = RGBAFormat;
noise.type = UnsignedByteType;
noise.wrapS = noise.wrapT = noise.wrapR = RepeatWrapping;
noise.magFilter = LinearFilter;
noise.minFilter = LinearFilter;
noise.generateMipmaps = false;
noise.unpackAlignment = 1;
//  Sent even while empty: the card has no stand-in for a cube.
noise.needsUpdate = true;

/** Its red alone, for what takes many looks a dot and asks no more of each: a quarter of the bytes to fetch. */
const red = new Data3DTexture(new Uint8Array(size ** 3), size, size, size);
red.format = RedFormat;
red.type = UnsignedByteType;
red.wrapS = red.wrapT = red.wrapR = RepeatWrapping;
red.magFilter = LinearFilter;
red.minFilter = LinearFilter;
red.generateMipmaps = false;
red.unpackAlignment = 1;
red.needsUpdate = true;

/** Flat cuts through it, for what reads it at one depth alone: half the price of the cube, and it blurs far off. Two to
 *  each sheet of the flames, and what each color of a cut is: its channel of the noise, and how far on from the sheet's own place. */
export const cuts = [[[3, 0], [3, 0.13], [3, 0.21], [3, 0.71]], [[0, 0.51], [0, 0.77], [0, 0.29], [0, 0.51]]] as const;
export const cutSeeds = [0.13, 0.6, 0.83] as const;
const flat = new DataArrayTexture(new Uint8Array(size * size * 4 * cuts.length * cutSeeds.length), size, size, cuts.length * cutSeeds.length);
flat.format = RGBAFormat;
flat.type = UnsignedByteType;
flat.wrapS = flat.wrapT = RepeatWrapping;
flat.magFilter = LinearFilter;
flat.minFilter = LinearMipmapLinearFilter;
flat.generateMipmaps = true;
flat.unpackAlignment = 1;
flat.needsUpdate = true;
function cut(from: Uint8Array) {
    const to = flat.image.data as Uint8Array;
    cutSeeds.forEach((seed, sheet) =>
        cuts.forEach((colors, layer) =>
            colors.forEach(([channel, on], color) => {
                const deep = Math.floor(((seed + on) % 1) * size) * size * size;
                const start = (sheet * cuts.length + layer) * size * size;
                for (let at = 0; at < size * size; at++) to[(start + at) * 4 + color] = from[(deep + at) * 4 + channel]!;
            }),
        ),
    );
    flat.needsUpdate = true;
}

/** Settles once a worker has made the noise. */
export const noiseReady = startJob("noise").then((data) => {
    if (!data) return;
    (noise.image.data as Uint8Array).set(data);
    noise.needsUpdate = true;
    const billow = red.image.data as Uint8Array;
    for (let at = 0; at < billow.length; at++) billow[at] = data[at * 4]!;
    red.needsUpdate = true;
    cut(data);
});

export const readStormNoise = () => noise;
export const readRedNoise = () => red;
export const readFlatNoise = () => flat;
