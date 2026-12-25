import { Node, NodeUpdateType, type NodeMaterial } from "three/webgpu";

/** The meshes that were in the last picture. */
const drawn = new Set<unknown>();

/** Three asks a node for its `updateAfter` only when it did draw the mesh, not when it left it out since its shader is
 *  still being made. `onAfterRender` comes either way. */
class DrawnNode extends Node {
    static get type() {
        return "DrawnNode";
    }
    readonly inner: Node;
    constructor(inner: Node) {
        super("vec4");
        this.inner = inner;
        this.updateAfterType = NodeUpdateType.OBJECT;
    }
    override setup() {
        return this.inner;
    }
    override updateAfter({ object }: { object: unknown }) {
        drawn.add(object);
        return undefined;
    }
}

/** Makes `material` say which of its meshes were drawn. In what it puts out, since its shadow has none of that. */
export function tellDrawn<T extends NodeMaterial>(material: T): T {
    if (material.outputNode) material.outputNode = new DrawnNode(material.outputNode as never) as never;
    return material;
}
export const isDrawn = (mesh: unknown) => drawn.has(mesh);
/** Once a picture, after it was asked. */
export const forgetDrawn = () => drawn.clear();
