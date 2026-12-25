import { isPhone } from "../phone";
import { forFilm } from "../film";
import { readFile } from "../load/file";
import { startJob } from "../load/jobs";
import type { PackedMesh, PackedModel } from "./carFile";
import {
    BufferAttribute,
    InstancedBufferGeometry,
    RepeatWrapping,
    type Texture,
} from "three/webgpu";
import { loadImageTexture } from "@spawnite/engine";

//  The shapes model/build.py writes, read off the page's thread (carFile.ts).

export interface CarModel extends Omit<PackedModel, "meshes"> {
    meshes: Record<string, InstancedBufferGeometry>;
}

const readBody = async (address: string) => {
    const packed = await readFile(address);
    return packed && startJob("model", packed);
};
/** Files asked for ahead of the scene that wants them, each handed out once. */
const early = new Map<string, Promise<PackedModel | undefined>>();
/** Starts on bodies the first scene is sure to want. */
export function askEarly(addresses: readonly string[]) {
    if (typeof Worker !== "undefined") for (const address of addresses) early.set(address, readBody(address));
}

export async function loadModel(address: string): Promise<CarModel> {
    const asked = early.get(address) ?? readBody(address);
    early.delete(address);
    const read = await asked;
    if (!read) throw new Error(`${address} was not read.`);
    const made: CarModel = { ...read, meshes: {} };
    for (const [name, { index, ...lists }] of Object.entries(read.meshes)) {
        const geometry = new InstancedBufferGeometry();
        for (const [key, list] of Object.entries(lists)) {
            const isByte = list instanceof Uint8Array;
            geometry.setAttribute(key, new BufferAttribute(list, isByte ? 4 : key === "uv" ? 2 : 3, isByte));
        }
        geometry.setIndex(new BufferAttribute(index, 1));
        geometry.instanceCount = 0;
        made.meshes[name] = geometry;
    }
    return made;
}

/** A sheet of plain numbers, its first row at the top. */
export function loadSheet(address: string, isTiled = false): Texture {
    const sheet = loadImageTexture(address, { flipY: false }).clone();
    sheet.anisotropy = forFilm(16, isTiled ? 2 : 12);
    if (isTiled) sheet.wrapS = sheet.wrapT = RepeatWrapping;
    //  Unpacked, one of the bodies' is 17 MB, and only a lost card would ask for it again. So once it
    //  is sent, an image element of the same file, which stays packed until then, takes its place.
    sheet.onUpdate = () => {
        const unpacked = sheet.image as unknown;
        if (typeof ImageBitmap === "undefined" || !(unpacked instanceof ImageBitmap)) return;
        sheet.onUpdate = null;
        const file = new Image();
        file.onload = () => {
            sheet.image = file;
            unpacked.close();
        };
        file.src = address;
    };
    return sheet;
}

let grime: Texture | undefined;
/** The dirt that cars, ruts and spray are drawn with, one for all of them. */
export const loadGrime = () => (grime ??= loadSheet(isPhone ? `${import.meta.env.BASE_URL}assets/grime-small.webp` : new URL("./model/grime.webp", import.meta.url).href, true));

/** The plainest level's shapes of the bodies `loadModel` read: fewer triangles over the same
 *  corners, by body and then by mesh and nearness, such as "skin.small" (tools/plainCars.mjs). */
export async function loadPlain(address: string) {
    const packed = await readFile(address);
    const orders = packed && (await startJob("plain", packed));
    if (!orders) throw new Error(`${address} was not read.`);
    return (name: string, whole: InstancedBufferGeometry, part: number) => {
        //  "*" is the one truck in a file of its own.
        const order = orders[name.startsWith("*") ? (Object.keys(orders).find((each) => each.endsWith(name.slice(1))) ?? name) : name];
        if (!order) throw new Error(`${address} lacks ${name}. Run tools/plainCars.mjs again.`);
        const mesh = Object.fromEntries(Object.entries(whole.attributes).map(([key, { array }]) => [key, array])) as unknown as PackedMesh;
        return { mesh, order, part };
    };
}
