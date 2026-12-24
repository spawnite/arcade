//  Reads the files model/build.py and tools/plainCars.mjs write. No three.js
//  here: a worker runs this (load/load.worker.ts).

interface Head {
    meshes: Record<string, { corners: number; index: number }>;
    neck?: [number, number, number];
    mast?: [number, number, number];
}

/** One mesh's lists, by the name the card knows each by. */
export interface PackedMesh {
    position: Float32Array<ArrayBuffer>;
    normal: Float32Array<ArrayBuffer>;
    uv: Float32Array<ArrayBuffer>;
    tone: Uint8Array<ArrayBuffer>;
    make: Uint8Array<ArrayBuffer>;
    index: Uint32Array<ArrayBuffer>;
}

export interface PackedModel extends Omit<Head, "meshes"> {
    meshes: Record<string, PackedMesh>;
}

const reach = 4;

type Packed = Uint8Array<ArrayBuffer>;
const unpack = async (packed: Packed) => new Uint8Array(await new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream("deflate"))).arrayBuffer());

/** Reads a packed body: numbers in columns, each a step from the one before. */
export async function readModel(packed: Packed): Promise<PackedModel> {
    const file = await unpack(packed);
    const line = file.indexOf(10);
    const { meshes, ...rest } = JSON.parse(new TextDecoder().decode(file.subarray(0, line))) as Head;
    const made: PackedModel = { ...rest, meshes: {} };
    let from = line + 1;
    for (const [name, { corners, index }] of Object.entries(meshes)) {
        /** `count` columns into every `count`th number of a list. */
        const read = <List extends Float32Array | Uint8Array>(into: List, count: number, wide: number, scale: number) => {
            for (let each = 0; each < count; each++) {
                let sum = 0;
                for (let corner = 0; corner < corners; corner++) {
                    const step = (file[from + corner] ?? 0) + (wide > 1 ? (file[from + corners + corner] ?? 0) * 256 : 0);
                    sum += step & 1 ? -(step + 1) / 2 : step / 2;
                    //  A one-byte step wraps round.
                    into[corner * count + each] = (wide > 1 ? sum : scale < 1 ? (sum << 24) >> 24 : sum & 255) * scale;
                }
                from += corners * wide;
            }
            return into;
        };
        //  In the file's own order: each read moves on.
        const lists = {
            position: read(new Float32Array(corners * 3), 3, 2, reach / 16383),
            normal: read(new Float32Array(corners * 3), 3, 1, 1 / 127),
            uv: read(new Float32Array(corners * 2), 2, 2, 1 / 16383),
            tone: read(new Uint8Array(corners * 4), 4, 1, 1),
            make: read(new Uint8Array(corners * 4), 4, 1, 1),
        };
        const order = new Uint32Array(index);
        let top = 0;
        for (let k = 0; k < index; k++) {
            const at = top - ((file[from + k] ?? 0) + (file[from + index + k] ?? 0) * 256 + (file[from + index * 2 + k] ?? 0) * 65536);
            order[k] = at;
            if (at === top) top++;
        }
        from += index * 3;
        made.meshes[name] = { ...lists, index: order };
    }
    return made;
}

/** The plainest level's shapes of the bodies `loadModel` read: fewer triangles over the same
 *  corners, by body and then by mesh and nearness, such as "skin.small" (tools/plainCars.mjs). */
export async function readPlain(packed: Packed) {
    const file = await unpack(packed);
    const line = file.indexOf(10);
    const head = JSON.parse(new TextDecoder().decode(file.subarray(0, line))) as Record<string, Record<string, number>>;
    const orders: Record<string, Uint16Array<ArrayBuffer>> = {};
    let from = line + 1;
    for (const [body, lists] of Object.entries(head))
        for (const [name, length] of Object.entries(lists)) {
            const order = new Uint16Array(length);
            let at = 0;
            for (let k = 0; k < length; k++) {
                at = (at + (file[from + k] ?? 0) + (file[from + length + k] ?? 0) * 256) & 65535;
                order[k] = at;
            }
            from += length * 2;
            orders[`${body}.${name}`] = order;
        }
    return orders;
}
