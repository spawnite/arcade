import { BufferAttribute, BufferGeometry, InstancedBufferAttribute, InstancedMesh, Matrix4, Quaternion, Vector3 } from "three/webgpu";
import { attribute } from "three/tsl";
import { makeBroken } from "../effects/gouge";
import { readUnder } from "../effects/soil";
import { most } from "./carData";
import { tireRadius } from "./carShape";
import { readDrawn, readSoft } from "./ride";
import { often } from "../effects/send";
import { isWarming } from "../warm";

//  Soft ground gives under a tire: the tire stands a little in it, and what
//  it pushed out lies heaped along both its sides and before it.

const long = 15;
const wide = 13;
/** Half the tire's width, and half the heap's length and width. */
const tire = 0.135;
const reachZ = 0.62;
const reachX = 0.36;
const smooth = (from: number, to: number, value: number) => {
    const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
    return t * t * (3 - 2 * t);
};
const bell = (value: number, across: number) => Math.exp(-((value / across) ** 2));

/** One heap: the wheel at its middle, rolling to -z. */
function shape() {
    const place = new Float32Array(long * wide * 3);
    const broken = new Float32Array(long * wide);
    const order: number[] = [];
    for (let row = 0; row < long; row++)
        for (let column = 0; column < wide; column++) {
            const at = row * wide + column;
            const x = ((column / (wide - 1)) * 2 - 1) * reachX;
            const z = ((row / (long - 1)) * 2 - 1) * reachZ;
            const lump = 1 + Math.sin(x * 23 + z * 17) * 0.22 + Math.sin(z * 31 - x * 9) * 0.2;
            const banks = bell(Math.abs(x) - tire - 0.055, 0.06) * smooth(-0.42, -0.1, z) * (1 - 0.45 * smooth(0.1, 0.6, z));
            const bow = bell(z + 0.25, 0.09) * bell(x, 0.19) * 0.75;
            const high = Math.max(banks, bow) * 0.085 * lump;
            const rim = Math.max(Math.abs(x) / reachX, Math.abs(z) / reachZ);
            place.set([x, high - smooth(0.7, 1, rim) * 0.03 + 0.012, z], at * 3);
            broken[at] = Math.min(1, Math.max(high * 15, 0.75 * (1 - smooth(0.4, 0.8, Math.abs(x) / reachX)))) * (1 - smooth(0.62, 1, rim));
            if (row < long - 1 && column < wide - 1) order.push(at, at + wide, at + 1, at + 1, at + wide, at + wide + 1);
        }
    const made = new BufferGeometry();
    made.setAttribute("position", new BufferAttribute(place, 3));
    made.setAttribute("broken", new BufferAttribute(broken, 1));
    made.setIndex(order);
    made.computeVertexNormals();
    return made;
}

export function makeFooting() {
    const geometry = shape();
    /** The soil's color, and how much of the heap there is. */
    const soil = new InstancedBufferAttribute(new Float32Array(most * 4 * 4), 4).setUsage(often) as InstancedBufferAttribute;
    geometry.setAttribute("soil", soil);
    const own = attribute("soil", "vec4") as any;
    const mesh = new InstancedMesh(geometry, makeBroken(own.rgb, own.a.mul(attribute("broken", "float"))), most * 4);
    mesh.instanceMatrix.setUsage(often);
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    mesh.count = 0;
    const slope = new Vector3();
    const up = new Vector3(0, 1, 0);
    const lean = new Quaternion();
    const turn = new Quaternion();
    const at = new Vector3();
    const size = new Vector3();
    const matrix = new Matrix4();
    let count = 0;
    return {
        mesh,
        begin() {
            count = 0;
        },
        /** A wheel at `from`, its hub's place, on a car that heads `yaw`. */
        put(from: Matrix4, yaw: number, speed: number) {
            const x = from.elements[12] ?? 0;
            const z = from.elements[14] ?? 0;
            const give = readSoft(x, z);
            if (give <= 0.1) return;
            const land = readDrawn(x, z);
            const deep = land - ((from.elements[13] ?? 0) - tireRadius);
            const much = smooth(-0.02, 0.03, deep) * give;
            if (much <= 0) return;
            slope.set(readDrawn(x - 0.4, z) - readDrawn(x + 0.4, z), 0.8, readDrawn(x, z - 0.4) - readDrawn(x, z + 0.4)).normalize();
            lean.setFromUnitVectors(up, slope).multiply(turn.setFromAxisAngle(up, yaw + (speed < -0.5 ? Math.PI : 0)));
            const { soil: tint, dust, green } = readUnder(x, z);
            //  A hard-pressed or fast tire throws up more of it, and roots hold it down.
            size.set(1, much * (1 + Math.min(0.6, Math.abs(speed) * 0.018)) * (1 - green * 0.5), 1);
            mesh.setMatrixAt(count, matrix.compose(at.set(x, land, z), lean, size));
            const dry = green * 0.45;
            const mix = (k: 0 | 1 | 2) => tint[k] * 1.05 * (1 - dry) + dust[k] * dry;
            soil.setXYZW(count, mix(0), mix(1), mix(2), much * (1 - green * 0.18));
            count++;
        },
        flush() {
            //  Its shader is built on the loading screen, by a heap of no size.
            if (isWarming() && count === 0) mesh.setMatrixAt(count++, matrix.makeScale(0, 0, 0));
            mesh.count = count;
            mesh.visible = count > 0;
            if (count) mesh.instanceMatrix.needsUpdate = soil.needsUpdate = true;
        },
    };
}
