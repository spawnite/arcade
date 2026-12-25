import {
    cameraPosition,
    clamp,
    exp,
    float,
    Fn,
    length,
    max,
    mix,
    normalize,
    output,
    positionWorld,
    pow,
    renderGroup,
    select,
    smoothstep,
    uniform,
    varying,
    vec2,
    vec3,
    vec4,
} from "three/tsl";
import type { NodeMaterial } from "three/webgpu";
import { skyBehind, stormUniforms } from "./storm/atmosphere";
import { fire } from "./storm/fire";
import { readFootAway } from "./storm/near";

//  The air between the eye and the land: every surface fades toward the sky
//  behind it, warm where the low sun stands and cold away from it, and
//  browner near the funnel's foot, so the land and the sky are one picture.

/** Dust hangs round the foot. */
const readDust = (place: any, distance: any): any => {
    const off = readFootAway(vec2(place.x, place.z));
    return smoothstep(58, 18, off)
        .mul(clamp(float(1).sub(place.y.div(26)), 0, 1))
        .mul(0.32)
        .mul(smoothstep(8, 70, distance));
};
const dustTint = vec3(0.16, 0.105, 0.058).mul(stormUniforms.dusk);

/** Metres at which it has taken two thirds of a thing, and how sharply it closes in. */
const thick = uniform(1080).setGroup(renderGroup);
const closing = uniform(1.9).setGroup(renderGroup);
/** Draws the haze in to `view` metres, past which nothing on the land is drawn. */
export function setAir(view: number) {
    [thick.value, closing.value] = view === Infinity ? [1080, 1.9] : [view * 0.68, 2.4];
}
const readShare = (distance: any): any => clamp(float(1).sub(exp(pow(distance.div(thick), closing).negate())), 0, 0.94);

export const readAir = /*@__PURE__*/ Fn(([color, place]: [any, any]) => {
    const away = place.sub(cameraPosition);
    const distance = length(away);
    const way = normalize(vec3(away.x, max(away.y, distance.mul(0.02)), away.z));
    //  The far land goes into light, not into gray: the storm stands dark on a
    //  bright, plain sky line.
    const air = skyBehind(way).mul(mix(float(0.86), float(1), smoothstep(500, 1500, distance)));
    //  Clear for the first few fields, so the land reads from the air, then
    //  thick enough to take the far tree lines.
    const hazed = mix(color, air, readShare(distance));
    return mix(hazed, dustTint, readDust(place, distance));
});

/** The rain and dust that a storm carries: gray, or the brown of its own smoke where it burns. */
const rain = mix(vec3(0.105, 0.1, 0.098), vec3(0.15, 0.052, 0.014), fire.heat) as any;

/** Puts `material` in the storm's air. What is `aloft`, 0 to 1, flies in the
 *  funnel's own rain and dust, which dims it within a field's length. */
export function withAir<T extends NodeMaterial>(material: T, aloft?: any): T {
    const plain = readAir(output.rgb, positionWorld) as any;
    //  One bad number would spread over the whole frame in the bloom.
    const seen = aloft ? mix(plain, rain, smoothstep(22, 105, length(positionWorld.sub(cameraPosition))).mul(aloft).mul(0.62)) as any : plain;
    const sum = seen.r.add(seen.g).add(seen.b);
    material.outputNode = vec4(
        select(sum.greaterThanEqual(0).and(sum.lessThan(300)), seen, vec3(0.03)),
        output.a,
    );
    material.fog = false;
    airs.set(material, { much: aloft });
    return material;
}
const airs = new WeakMap<object, { much?: any }>();
/** What `withAir` was told of a material, if it wears the air at all. */
export const aloftOf = (material: object) => airs.get(material);

/** `color` in the air at `place`, which is worked out at the corners. */
export function readPlainAir(color: any, place: any): any {
    const away = place.sub(cameraPosition) as any;
    const distance = length(away) as any;
    const way = normalize(vec3(away.x, max(away.y, distance.mul(0.02)), away.z)) as any;
    const air = varying(vec4((skyBehind(way) as any).mul(mix(float(0.86), float(1), smoothstep(500, 1500, distance))), readShare(distance))) as any;
    const dust = varying(readDust(place, distance)) as any;
    return mix(mix(color, air.rgb, air.a), dustTint, dust);
}

/** `withAir` worked out at the corners: for a sheet whose corners stand close. */
export function withPlainAir<T extends NodeMaterial>(material: T, aloft?: any): T {
    const plain = readPlainAir(clamp(output.rgb, 0, 100), positionWorld);
    const lost = aloft && (varying(smoothstep(22, 105, length(positionWorld.sub(cameraPosition))).mul(aloft).mul(0.62)) as any);
    material.outputNode = vec4(lost ? mix(plain, rain, lost) : plain, output.a);
    material.fog = false;
    return material;
}

/** The air of what never stands past the first fields: the dust alone, worked
 *  out at the corners, since the far sky is under a hundredth of it there. */
export function withNearAir<T extends NodeMaterial>(material: T): T {
    const dust = varying(readDust(positionWorld, length(positionWorld.sub(cameraPosition)))) as any;
    material.outputNode = vec4(mix(clamp(output.rgb, 0, 100), dustTint, dust), output.a);
    material.fog = false;
    return material;
}
