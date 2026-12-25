import { InstancedBufferAttribute, InstancedBufferGeometry, Mesh, type Group, type NodeMaterial } from "three/webgpu";
import { emptyRow, most } from "./carData";
import { often } from "../effects/send";

/** One shape drawn for many cars. A pixel that may be cut away stops the card
 *  from skipping what is hidden, which cost more than half of the cars' time.
 *  So only a car that has to thin out is drawn with `cut`, the rest solid.
 *  `like` is a batch whose materials this one wears too, so no shader is made twice. */
export function makeBatch(group: Group, geometry: InstancedBufferGeometry, material: NodeMaterial, cut: any, casts: boolean, renderOrder = 0, each = 1, like?: readonly [NodeMaterial, NodeMaterial]) {
    const makeHalf = (made: NodeMaterial) => {
        const shape = new InstancedBufferGeometry();
        for (const [name, attribute] of Object.entries(geometry.attributes)) shape.setAttribute(name, attribute);
        shape.setIndex(geometry.index);
        const slots = new InstancedBufferAttribute(new Float32Array((most + 1) * each), 1);
        slots.setUsage(often);
        shape.setAttribute("slot", slots);
        const mesh = new Mesh(shape, made);
        mesh.frustumCulled = false;
        mesh.receiveShadow = true;
        mesh.renderOrder = renderOrder;
        mesh.visible = false;
        group.add(mesh);
        const half = { shape, slots, mesh, count: 0, casting: 0, isStale: false };
        //  The nearest come first in the list, so its start is what casts.
        mesh.onBeforeShadow = () => {
            shape.instanceCount = half.casting;
        };
        mesh.onAfterShadow = () => {
            shape.instanceCount = half.count;
        };
        return half;
    };
    const thinned = like?.[1] ?? material.clone();
    if (!like) for (const key of ["positionNode", "colorNode", "normalNode", "emissiveNode", "roughnessNode", "aoNode", "opacityNode", "outputNode"]) (thinned as any)[key] = (material as any)[key];
    thinned.maskNode = cut;
    const halves = [makeHalf(like?.[0] ?? material), makeHalf(thinned)] as const;
    return {
        materials: [material, thinned] as const,
        meshes: halves.map(({ mesh }) => mesh),
        casts,
        begin() {
            for (const half of halves) half.count = half.casting = 0;
        },
        put(car: number, isCut: boolean, isCasting = true) {
            const half = halves[isCut ? 1 : 0];
            for (let copy = 0; copy < each; copy++) {
                //  The list seldom changes, and sending it costs more than
                //  drawing what it holds.
                if (half.slots.array[half.count] !== car) {
                    half.slots.array[half.count] = car;
                    half.isStale = true;
                }
                half.count++;
                if (casts && isCasting) half.casting = half.count;
            }
        },
        /** Draws it both ways as nothing at all, so that its shaders are made. After all that is put. */
        warm() {
            this.put(emptyRow, false);
            this.put(emptyRow, true);
        },
        flush() {
            for (const half of halves) {
                half.shape.instanceCount = half.count;
                half.mesh.visible = half.count > 0;
                //  Not even an empty draw where nothing casts.
                half.mesh.castShadow = half.casting > 0;
                if (half.isStale && half.count) {
                    half.slots.needsUpdate = true;
                    half.isStale = false;
                }
            }
        },
        dispose() {
            for (const { shape } of halves) shape.dispose();
        },
    };
}
export type Batch = ReturnType<typeof makeBatch>;
