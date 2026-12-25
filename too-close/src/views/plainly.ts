import type { BufferGeometry, Light, Mesh, NodeMaterial, Object3D } from "three/webgpu";
import { MeshLambertNodeMaterial } from "three/webgpu";
import { lights } from "three/tsl";
import { aloftOf, withPlainAir } from "./air";

//  Bare, a thing every level shares wears a plain twin of its material: matt,
//  its air worked out at the corners, one pass, and lit by this game's own three
//  lights. The engine lights a scene with a sun and a sky of its own, which this
//  game turns to nothing, but their shadows and clouds stay in every shader.
//  The other levels keep the material itself, and take no more than these lights.

/** What a twin draws in place of its material's own nodes. */
const nodes = new WeakMap<object, Partial<NodeMaterial>>();
const shapes = new WeakMap<object, BufferGeometry>();
export function plainNodes(material: NodeMaterial, own: Partial<NodeMaterial>) {
    nodes.set(material, own);
}
/** `plain` stands in for `shape` when bare. */
export function plainShape(shape: BufferGeometry, plain: BufferGeometry) {
    shapes.set(shape, plain);
}

const twins = new WeakMap<object, NodeMaterial>();
const isTwin = new WeakSet<object>();
type Worn = NodeMaterial & { lights: boolean; lightsNode: unknown; isMeshStandardNodeMaterial?: boolean };
function twinOf(material: Worn, own: unknown): NodeMaterial {
    const made = twins.get(material) as Worn | undefined;
    if (made) {
        //  A scene made anew has a sun of its own.
        if (material.lights && made.lightsNode !== own) Object.assign(made, { lightsNode: own, needsUpdate: true });
        return made;
    }
    const twin = (material.isMeshStandardNodeMaterial ? new MeshLambertNodeMaterial().copy(material as never) : material.clone()) as Worn;
    Object.assign(twin, nodes.get(material));
    twin.name = material.name;
    twin.forceSinglePass = true;
    const aloft = aloftOf(material);
    if (aloft) withPlainAir(twin, aloft.much);
    if (material.lights) twin.lightsNode = own as never;
    twins.set(material, twin);
    isTwin.add(twin);
    return twin;
}

const worn = new WeakMap<Mesh, { material: Mesh["material"]; geometry: BufferGeometry }>();
export function makeWardrobe(own: Light[]) {
    const node = lights(own) as unknown;
    /** Puts all under `root` in its plain twin, or back in its own, lit by this game's lights alone. */
    return (root: Object3D, isBare: boolean) =>
        root.traverse((one) => {
            const mesh = one as Mesh;
            if (!mesh.material) return;
            if (!isBare) {
                const was = worn.get(mesh);
                if (was) Object.assign(mesh, was);
                worn.delete(mesh);
                for (const each of [mesh.material].flat() as Worn[]) if (each.lights && each.lightsNode !== node) Object.assign(each, { lightsNode: node, needsUpdate: true });
                return;
            }
            const { material, geometry } = mesh;
            if (isTwin.has([material].flat()[0]!)) return;
            worn.set(mesh, { material, geometry });
            mesh.material = (Array.isArray(material) ? material.map((each) => twinOf(each as Worn, node)) : twinOf(material as Worn, node)) as never;
            mesh.geometry = shapes.get(geometry) ?? geometry;
        });
}
