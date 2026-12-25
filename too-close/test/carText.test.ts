import { BoxGeometry, BufferAttribute, Mesh, PerspectiveCamera, Scene, Texture, WebGPURenderer, type NodeMaterial } from "three/webgpu";
import { expect, test } from "vitest";
import { makeGlass, makeParts, makeSkin, makeWheel, neckNode, type Fit } from "../src/views/car/carSkin";

//  A browser takes seconds to build a long shader, and the lobby waits for the cars'. A `select` whose sides
//  both read the step before writes that step out twice, so a chain of them doubles at each: `kept` in carData.ts.

/** Letters of one car shader, both its stages. The longest has 76,000. */
const most = 90_000;

/** The text three writes for a material, with no card. */
function writeText(material: NodeMaterial, isWebGL: boolean) {
    const renderer = new WebGPURenderer({ forceWebGL: isWebGL }) as any;
    renderer.hasFeature = renderer.hasCompatibility = () => false;
    renderer.backend.capabilities = Object.assign(renderer.backend.capabilities ?? {}, { getUniformBufferLimit: () => 65_536 });
    const shape = new BoxGeometry();
    const corners = shape.getAttribute("position").count;
    for (const [name, size] of Object.entries({ tone: 4, make: 4, slot: 1, wheel: 1 })) shape.setAttribute(name, new BufferAttribute(new Float32Array(corners * size), size));
    const scene = new Scene();
    const mesh = new Mesh(shape, material);
    scene.add(mesh);
    const builder = renderer.backend.createNodeBuilder(mesh, renderer);
    builder.scene = scene;
    builder.camera = new PerspectiveCamera();
    builder.material = builder.context.material = material;
    builder.build();
    return { vertex: builder.vertexShader as string, pixel: builder.fragmentShader as string };
}

const fit: Fit = { number: [0, 0.8, 0.5], gate: [0.8, 0.4], plate: 0.6, out: [1.2, 1], name: [1.4, 0.9], wipers: { front: [[0, 1, 0.5], [0.3, 1, 0.5]], rear: [0, 1, 0.4] } };
const sheets = { lines: new Texture(), grime: new Texture(), numbers: new Texture(), words: new Texture() };
const neck = neckNode([0, 1.2, 0]);
const foot = neckNode([0, 1.8, 1.3]);
const materials = {
    skin: () => makeSkin(sheets, neck, foot, fit),
    parts: () => makeParts(sheets, neck, foot, fit),
    glass: () => makeGlass(sheets, neck, foot, fit),
    wheel: () => makeWheel(sheets),
};

for (const [name, make] of Object.entries(materials))
    test.each([["WebGL", true], ["WebGPU", false]] as const)(`the car's ${name} stays a short shader on %s`, (api, isWebGL) => {
        const { vertex, pixel } = writeText(make(), isWebGL);
        expect(vertex.length).toBeGreaterThan(1000);
        expect(pixel.length).toBeGreaterThan(1000);
        const letters = vertex.length + pixel.length;
        expect(letters, `the car's ${name} on ${api} grew to ${letters} letters (corners ${vertex.length}, pixels ${pixel.length}), over ${most}: is a step of a chain of choices not kept?`).toBeLessThan(most);
    });
