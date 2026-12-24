import { Data3DTexture, LinearFilter, RepeatWrapping, RGBAFormat, UnsignedByteType } from "three";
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

/** Settles once a worker has made the noise. */
export const noiseReady = startJob("noise").then((data) => {
    if (!data) return;
    (noise.image.data as Uint8Array).set(data);
    noise.needsUpdate = true;
});

export const readStormNoise = () => noise;
