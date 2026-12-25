import { InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshBasicNodeMaterial, PlaneGeometry, DoubleSide } from "three/webgpu";
import { abs, attribute, clamp, float, normalize, pow, positionGeometry, smoothstep, varying, vec2, vec3 } from "three/tsl";
import { most } from "./carData";
import { halfLong, halfWide } from "../../car/bodies";
import { often } from "../effects/send";
import { isWarming } from "../warm";
import { readHeightNode } from "../land/heightNodes";
import { readSunbreak } from "../land/landView";
import { stormUniforms } from "../storm/atmosphere";

//  Bare, no shadows are drawn, and under a sun this low a car without its long
//  one floats. So each car lays one soft strip on the field, away from the sun.

type Any = any;

/** Metres it reaches: shorter than the true one, which would cross the road. */
const reach = 9;

export function makeCasts() {
    const plane = new PlaneGeometry(2, 1, 4, 9);
    const geometry = new InstancedBufferGeometry();
    geometry.index = plane.index;
    geometry.setAttribute("position", plane.getAttribute("position"));
    //  Where a car stands, half how wide it is to the sun, and how much of it there is.
    const list = new InstancedBufferAttribute(new Float32Array(most * 4), 4).setUsage(often) as InstancedBufferAttribute;
    geometry.setAttribute("thrown", list);
    const own = attribute("thrown", "vec4") as Any;
    const away = normalize(vec2(stormUniforms.sun.x, stormUniforms.sun.z)).negate() as Any;
    const flat = positionGeometry as Any;
    const along = flat.y.add(0.5) as Any;
    const place = own.xy.add(away.mul(along.mul(reach))).add(vec2(away.y, away.x.negate()).mul(flat.x.mul(own.z).mul(1.25))) as Any;
    const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide });
    material.fog = false;
    material.positionNode = vec3(place.x, (readHeightNode(place) as Any).add(0.16), place.y);
    material.colorNode = vec3(0.012, 0.012, 0.016);
    const far = varying(along) as Any;
    const side = abs(varying(flat.x)) as Any;
    //  Sharp at the car, soft at its end, and weaker where a cloud has the sun already.
    const edge = smoothstep(1, float(0.5).sub(far.mul(0.45)), side) as Any;
    const light = varying(smoothstep(0.8, 1.3, (readSunbreak(place) as Any).x).mul(0.45).add(0.5).mul(own.w)) as Any;
    material.opacityNode = edge.mul(pow(clamp(far.oneMinus(), 0, 1), 0.8)).mul(smoothstep(0, 0.1, far)).mul(light).mul(0.98);
    material.polygonOffset = true;
    material.polygonOffsetFactor = -4;
    material.polygonOffsetUnits = -24;
    const mesh = new Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = 1;
    return {
        mesh,
        /** Car number `index` at x, z, heading `yaw`, `much` of it on the ground. */
        put(index: number, x: number, z: number, yaw: number, much: number) {
            const sun = stormUniforms.sun.value;
            //  The sine of the way it heads against the way the sun looks.
            const turned = Math.abs(Math.sin(yaw) * sun.z - Math.cos(yaw) * sun.x) / Math.hypot(sun.x, sun.z);
            list.setXYZW(index, x, z, halfWide * Math.sqrt(1 - Math.min(1, turned * turned)) + halfLong * turned, much);
        },
        flush(count: number) {
            geometry.instanceCount = Math.max(count, isWarming() ? 1 : 0);
            mesh.visible = geometry.instanceCount > 0;
            list.needsUpdate = true;
        },
    };
}
