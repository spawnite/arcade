import { BufferAttribute, Group, InstancedBufferAttribute, InstancedBufferGeometry, Float32BufferAttribute, Mesh, MeshLambertNodeMaterial, Quaternion, Vector3, type BufferGeometry, type MeshStandardNodeMaterial } from "three/webgpu";
import { attribute, cameraPosition, cross, dot, exp, float, length, max, min, mix, normalGeometry, normalize, positionGeometry, screenUV, select, sin, smoothstep, sqrt, transformNormalToView, varying, vec3 } from "three/tsl";
import { makeCowPlace, placeCow, readCowFlights, type CowFlight } from "../../storm/cow";
import type { StormRow } from "../../storm/path";
import { readHeight } from "../../world/land";
import { withAir } from "../air";
import { bendTo, turnBy as turnRound } from "../land/flight";
import { loadModel } from "../car/carModel";
import { puff } from "../effects/particles";
import { often, sendAll } from "../effects/send";
import { shown } from "../scene";
import { atmosphere } from "../sky";
import { sight } from "../sight";
import { isWarming } from "../warm";
import { shineOn } from "./fireShine";

//  The cow a storm carries round (storm/cow.ts says when and where), all of them in one draw.

/** Times life size, so she is read from a truck 40 to 110 m off. */
const size = 1.35;
/** The most in one picture, and metres to which she is drawn. */
const most = 2;
const reach = 320;
/** Metres inside the funnel's dust at which two thirds of her are lost in it. */
const lostWithin = 2.6;

/** As many corners as a shape needs to have its shaders built, until the file is in: its lists are the file's own kinds, or
 *  they would be built again. */
function makeEmpty() {
    const made = new InstancedBufferGeometry();
    for (const [name, wide] of [["position", 3], ["normal", 3], ["uv", 2]] as const) made.setAttribute(name, new Float32BufferAttribute(new Float32Array(3 * wide), wide));
    made.setAttribute("tone", new BufferAttribute(new Uint8Array(3 * 4), 4, true));
    made.setIndex([0, 1, 2]);
    return made;
}

/** The flights of the round that is drawn, found anew when a word of its storms changes, with rows of their own: the round's
 *  record holds for one picture. */
const drawn = { plan: { seed: -1, storms: [] } as { seed: number; storms: StormRow[] }, ends: 0, flights: [] as CowFlight[] };
const fields = ["x", "z", "reach", "from", "into", "joinsAt", "way", "rests"] as const;
function stepFlights() {
    const { plan, ends } = shown;
    const { storms } = drawn.plan;
    const isSame = drawn.plan.seed === plan.seed && drawn.ends === ends && storms.length === plan.storms.length && plan.storms.every((row, at) => fields.every((name) => storms[at]![name] === row[name]));
    if (isSame) return drawn;
    drawn.plan = { seed: plan.seed, storms: plan.storms.map(({ x, z, reach, from, into, joinsAt, way, rests }) => ({ x, z, reach, from, into, joinsAt, way, rests })) as StormRow[] };
    drawn.ends = ends;
    drawn.flights = readCowFlights(drawn.plan, ends);
    return drawn;
}

export function createCow(isBare: boolean) {
    const [place, turned, hides] = Array.from({ length: 3 }, () => new InstancedBufferAttribute(new Float32Array(most * 4), 4).setUsage(often)) as [InstancedBufferAttribute, InstancedBufferAttribute, InstancedBufferAttribute];
    const dress = (geometry: BufferGeometry) => {
        for (const [name, list] of [["cowPlace", place], ["cowTurned", turned], ["cowHides", hides]] as const) geometry.setAttribute(name, list);
        return geometry;
    };
    const at = attribute("cowPlace", "vec4") as any;
    const turn = attribute("cowTurned", "vec4") as any;
    /** The funnel's middle at her height, its radius, and the storm's clock. */
    const hide = attribute("cowHides", "vec4") as any;
    const turnBy = (point: any, way = turn.xyz): any => point.add(cross(way, cross(way, point).add(point.mul(turn.w))).mul(2));
    //  She is limp, which says how heavy she is and that she is no figure of plaster: whichever way she lies, her back sags at
    //  both ends, her neck droops, her legs fold back under her, each in its own time, and her hips come round after her
    //  shoulders. How far down its leg a corner is is in its uv's x, 0 to 1, and how far out on the tail or an ear in its y.
    const loose = attribute("uv", "vec2") as any;
    const down = turnBy(vec3(0, -1, 0), turn.xyz.negate()).toVar() as any;
    const { x: px, y: py, z: pz } = positionGeometry as any;
    const isFront = pz.lessThan(0) as any;
    const isLeft = px.lessThan(0) as any;
    const now = hide.w as any;
    const own = select(isFront, float(0), float(1.9)).add(select(isLeft, float(0), float(0.9))) as any;
    //  As the model has them, in the middle of a leap.
    const stretched = normalize(vec3(0, -1, select(isFront, select(isLeft, float(0.15), float(-0.5)), select(isLeft, float(0.4), float(0.95))))) as any;
    const legs = bendTo(stretched, normalize(down.add(vec3(sin(now.mul(1.3).add(own)).mul(0.22), 0, sin(now.mul(1.7).add(own)).mul(0.34).add(select(isFront, float(0.62), float(0.4)))))), min(loose.x.mul(1.45), 1.2), 1.15);
    const hip = vec3(select(isLeft, float(-0.27), float(0.27)), -0.34, select(isFront, float(-0.5), float(0.52))) as any;
    const neck = bendTo(vec3(0, 0, -1), normalize(down.add(vec3(sin(now.mul(0.9)).mul(0.45), 0, -0.42))), smoothstep(-0.62, -1.02, pz).mul(smoothstep(-0.35, 0.12, py)), 0.95);
    const nape = vec3(0, 0.12, -0.66);
    const twist = pz.mul(sin(now.mul(0.8)).mul(0.2)) as any;
    /** A corner of her as she hangs, or its normal, which has no place. */
    const hang = (point: any, isPlace: boolean): any => {
        const about = (bend: (point: any) => any, joint: any, from: any) => (isPlace ? bend(from.sub(joint)).add(joint) : bend(from));
        const folded = select(loose.x.greaterThan(0), about(legs, hip, point), about(neck, nape, point)) as any;
        return turnRound(folded, vec3(0, 0, 1), twist);
    };
    const tail = down.mul(0.4).add(vec3(sin(now.mul(1.7)).mul(0.2), 0, 0)).mul(loose.y).mul(select(isFront, float(0.15), float(1))) as any;
    const limp = hang(positionGeometry, true).add(tail).add(down.mul(pz.mul(pz)).mul(0.15)) as any;
    //  One right at the lens is not there.
    const seen = smoothstep(3, 6.5, length(at.xyz.sub(cameraPosition))) as any;
    const corner = at.xyz.add(turnBy(limp).mul(size).mul(seen)) as any;
    //  Matt: the least shine draws her outline in bright dots before the dark.
    const material = new MeshLambertNodeMaterial() as unknown as MeshStandardNodeMaterial;
    material.positionNode = corner;
    material.normalNode = normalize(transformNormalToView(varying(turnBy(hang(normalGeometry, false)))));
    const tone = varying(attribute("tone", "vec4")) as any;
    //  Colors as square roots, and the shade in her folds beside them.
    const clean = tone.rgb.mul(tone.rgb).mul(tone.a.mul(0.75).add(0.25)) as any;
    //  She was dragged off a field: earth on her legs and belly and in patches all over, and nothing on her is bright. Her
    //  coat's dark patches go on under her, or from below she is one pale bundle.
    const spot = varying(positionGeometry) as any;
    const under = sin(spot.z.mul(4.1).add(0.6)).mul(sin(spot.x.mul(4.4).add(spot.z.mul(1.7)).add(1.1))) as any;
    const coat = mix(clean, vec3(0.034, 0.022, 0.015), smoothstep(0.1, 0.22, under).mul(smoothstep(0.02, -0.12, spot.y)).mul(smoothstep(-0.72, -0.6, spot.y))) as any;
    const blotch = sin(spot.x.mul(5.3).add(spot.z.mul(3.1))).mul(sin(spot.y.mul(6.7).sub(spot.z.mul(4.3)))).mul(0.5).add(0.5) as any;
    const fleck = sin(spot.x.mul(23).add(spot.y.mul(11))).mul(sin(spot.z.mul(19).sub(spot.y.mul(17)))).mul(0.5).add(0.5) as any;
    const mud = smoothstep(0.45, -0.7, spot.y).mul(0.5).add(blotch.mul(0.34)).add(fleck.mul(0.2)).add(0.08) as any;
    const gray = dot(coat, vec3(0.3, 0.5, 0.2)) as any;
    const paint = mix(mix(vec3(gray), coat, 0.75).mul(0.88), vec3(0.115, 0.082, 0.054), mud.mul(0.7)) as any;
    material.colorNode = paint;
    //  The sky lights what turns its dark side to us, or she is a black lump.
    material.emissiveNode = paint.mul(0.08);
    shineOn(material, at.xyz);
    //  How deep in the storm she is, by how many metres of the way to her lie in the funnel.
    const way = corner.xz.sub(cameraPosition.xz) as any;
    const toMiddle = hide.xy.sub(cameraPosition.xz) as any;
    const long = max(dot(way, way), 0.01) as any;
    const middle = dot(toMiddle, way).div(long) as any;
    const beside = toMiddle.sub(way.mul(middle)) as any;
    const half = sqrt(max(hide.z.mul(hide.z).sub(dot(beside, beside)), 0).div(long)) as any;
    const inside = max(min(middle.add(half), 1).sub(max(middle.sub(half), 0)), 0).mul(length(corner.sub(cameraPosition))) as any;
    const lost = varying(float(1).sub(exp(inside.div(-lostWithin)))) as any;
    withAir(material, float(0.5));
    //  Drawn after the storm, which so shows whole where she is not. Where little of it is nothing hides her.
    material.transparent = true;
    //  Unseen she leaves no hole in the sparks behind her.
    material.alphaTest = 0.02;
    material.opacityNode = lost.mul(smoothstep(0.1, 0.6, (atmosphere.picture.sample(screenUV) as any).a)).oneMinus();

    const mesh = new Mesh(dress(makeEmpty()), material);
    mesh.name = material.name = "cow";
    mesh.frustumCulled = false;
    mesh.renderOrder = 21;
    mesh.castShadow = !isBare;
    void loadModel(new URL("../car/model/cow-fly.bin", import.meta.url).href).then(
        ({ meshes }) => {
            const shape = (isBare && meshes["far"]) || meshes["near"] || Object.values(meshes)[0];
            if (!shape) return;
            shape.deleteAttribute("make");
            mesh.geometry = dress(shape) as InstancedBufferGeometry;
        },
        (error: unknown) => console.error("The cow's file was not read.", error),
    );

    //  What a measuring tool takes away and puts back.
    const object = new Group().add(mesh);
    const places = Array.from({ length: most }, makeCowPlace);
    const spare = makeCowPlace();
    const spun = new Quaternion();
    const by = new Quaternion();
    const [upward, aside, along] = [new Vector3(0, 1, 0), new Vector3(1, 0, 0), new Vector3(0, 0, 1)];
    let wasClock = 0;
    return {
        object,
        /** Once a picture, after the storm. */
        update(eye: { x: number; y: number; z: number }) {
            const { stormClock } = shown;
            const { plan, flights } = stepFlights();
            let count = 0;
            for (const flight of flights) {
                if (flight.from > stormClock) break;
                if (stormClock - flight.thrownAt > 12 || count === most) continue;
                const cow = placeCow(plan, flight, stormClock, places[count]!);
                if (!cow.isUp) {
                    if (wasClock < stormClock && stormClock - wasClock < 0.3 && placeCow(plan, flight, wasClock, spare).isUp) land(spare.x, spare.z, eye);
                    continue;
                }
                if (Math.hypot(cow.x - eye.x, cow.z - eye.z) > reach) continue;
                spun.setFromAxisAngle(upward, cow.yaw).multiply(by.setFromAxisAngle(aside, cow.pitch)).multiply(by.setFromAxisAngle(along, cow.roll));
                place.setXYZW(count, cow.x, cow.y, cow.z, 1);
                turned.setXYZW(count, spun.x, spun.y, spun.z, spun.w);
                hides.setXYZW(count, cow.middleX, cow.middleZ, cow.radius + 1.5, stormClock);
                count++;
            }
            wasClock = stormClock;
            const shape = mesh.geometry as InstancedBufferGeometry;
            shape.instanceCount = Math.max(1, count);
            mesh.visible = count > 0 || isWarming();
            if (count) for (const list of [place, turned, hides]) sendAll(list);
        },
    };
}

/** She comes down far off: earth goes up there, and that is all there is to see. */
function land(x: number, z: number, eye: { x: number; z: number }) {
    if (Math.hypot(x - eye.x, z - eye.z) > reach) return;
    const ground = readHeight(x, z);
    for (let one = 0; one < 16; one++) {
        const turn = (one / 16) * Math.PI * 2;
        const pace = 2 + (one % 4) * 1.4;
        puff(x + Math.cos(turn), ground + 0.4, z + Math.sin(turn), Math.cos(turn) * pace, 1.5 + (one % 3) * 1.6, Math.sin(turn) * pace, 1.6 + (one % 3) * 0.4, 1.8 + (one % 2), 0.5);
    }
}

if (import.meta.env?.DEV && typeof window !== "undefined")
    Object.assign(window, {
        cowDev: {
            /** This round's flights, by the storm's clock and by the room's tick. */
            flights: () => drawn.flights.map((flight) => ({ ...flight, tick: Math.round((flight.from + shown.clock - shown.stormClock) * 60) })),
            place: (index: number, clock = shown.stormClock) => ({ ...placeCow(drawn.plan, drawn.flights[index]!, clock, makeCowPlace()) }),
            /** Where one flight's stands in the picture now, 0 to 1 from its upper left, and metres off, or nothing. */
            seen(index: number) {
                const cow = placeCow(drawn.plan, drawn.flights[index]!, shown.stormClock, makeCowPlace());
                if (!cow.isUp || !sight.camera) return undefined;
                const spot = new Vector3(cow.x, cow.y, cow.z);
                const away = spot.distanceTo(sight.camera.position);
                spot.project(sight.camera);
                return { x: spot.x / 2 + 0.5, y: 0.5 - spot.y / 2, isAhead: spot.z < 1, away, isThrown: cow.isThrown };
            },
        },
    });
