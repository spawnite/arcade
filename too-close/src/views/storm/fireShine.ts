import type { MeshStandardNodeMaterial } from "three/webgpu";
import { clamp, dot, length, mix, smoothstep, varying, vec3 } from "three/tsl";
import { burning } from "./atmosphere";
import { fire } from "./fire";

/** Lights a thing in the air by the storm that burns, by how near its middle `place` is: the day's cold sky leaves its
 *  paint, and its dark side glows as deep as the fire is near. */
export function shineOn(material: MeshStandardNodeMaterial, place: any) {
    const away = length(place.sub(vec3(burning.x, place.y.mul(0.45), burning.y))) as any;
    const near = varying(smoothstep(105, 18, away).mul(fire.heat)) as any;
    const paint = material.colorNode as any;
    const gray = clamp(dot(paint, vec3(0.3, 0.5, 0.2)), 0, 0.6) as any;
    material.colorNode = mix(paint, vec3(1.5, 0.72, 0.34).mul(gray), near.mul(0.75));
    material.emissiveNode = ((material.emissiveNode ?? paint.mul(0)) as any).mul(near.oneMinus()).add(vec3(0.62, 0.15, 0.018).mul(gray.add(0.04)).mul(near));
}
