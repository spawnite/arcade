import { DataTexture, FloatType, Group, HalfFloatType, InstancedBufferGeometry, Mesh, MeshLambertNodeMaterial, NearestFilter, NodeMaterial, QuadMesh, RenderTarget, RGBAFormat, Vector2, BufferGeometry, Float32BufferAttribute, type PerspectiveCamera, type Renderer } from "three/webgpu";
import { attribute, cameraPosition, clamp, cos, dot, float, floor, fract, instanceIndex, length, max, min, mix, normalize, outputStruct, positionGeometry, positionWorld, pow, sin, smoothstep, step, texture, texture3D, transformNormalToView, uniform, uniformArray, uv, varying, vec2, vec3, vec4 } from "three/tsl";
import { Crop } from "../../world/fields";
import { readHeight, roadHalf, roadSpacing } from "../../world/land";
import { withNearAir } from "../air";
import { forFilm } from "../film";
import { stormUniforms } from "../storm/atmosphere";
import { readStormNoise } from "../storm/noise";
import { around, readBlack, readFlame, readStrip } from "../storm/fire";
import { readPull, readRings } from "../storm/near";
import { canBeMany } from "../storm/storms";
import { Blade, readBlades } from "./blades";
import { areFieldsPainted, holdsCrop, readNear, readTint, readWay } from "./fieldMap";
import { readHeightNode, readRoadOff } from "./heightNodes";
import { byCrop, rakedHigh, readRows, readStray, readSunbreak, readSwath, readWildTint, readWindrow } from "./landView";
import { makeCards, makeCorn, makeFlower } from "./plants";
import { readScar } from "./scar";
import { isInSight, lookFrom } from "./seen";
import { readTrod } from "./ruts";
import { drawTracks } from "./tracks";

//  What grows round the camera: plants on sheets that wrap as the camera
//  moves, each standing by the field map, bent by the wind the funnel drives
//  and laid flat the way a car went over it. Fine grass and wheat are drawn
//  on cards, and a row crop and the wild flowers are built leaf by leaf.

enum Plant {
    /** Grass, wheat and stubble round the car. */
    Card,
    /** The same and the row crops, out to where the ground alone takes over. */
    FarCard,
    Corn,
    Flower,
}
interface Sheet {
    plant: Plant;
    shape: BufferGeometry;
    count: number;
    /** Tiles across, and metres from the middle to the edge. */
    side: number;
    reach: number;
}
const farCards = makeCards(2, 2.5, [0, 1]);
const sheets: readonly Sheet[] = forFilm(
    //  Thicker, and all but the far sheet farther: where that one ends shows.
    [
        { plant: Plant.Card, shape: makeCards(3, 0.92, [0, 0.45, 1]), count: 260000, side: 9, reach: 76 },
        { plant: Plant.FarCard, shape: farCards, count: 150000, side: 5, reach: 120 },
        { plant: Plant.Corn, shape: makeCorn(8), count: 180000, side: 11, reach: 96 },
        { plant: Plant.Flower, shape: makeFlower(3), count: 40000, side: 7, reach: 64 },
    ],
    [
        { plant: Plant.Card, shape: makeCards(3, 0.92, [0, 0.45, 1]), count: 44000, side: 5, reach: 38 },
        { plant: Plant.FarCard, shape: farCards, count: 62000, side: 5, reach: 120 },
        { plant: Plant.Corn, shape: makeCorn(8), count: 34000, side: 6, reach: 44 },
        { plant: Plant.Flower, shape: makeFlower(3), count: 8000, side: 4, reach: 32 },
    ],
);
/** Bare: tufts here and there on a painted field, no more than a phone draws. */
const bareSheets: readonly Sheet[] = [
    { plant: Plant.Card, shape: makeCards(2, 1.5, [0, 1]), count: 7000, side: 5, reach: 34 },
    { plant: Plant.Corn, shape: makeCorn(5), count: 4500, side: 5, reach: 34 },
];
const tableWide = 512;

/** The sheets laid one under another in the table, and each plant's own seed:
 *  its place in the sheet and two numbers of its own. */
const layOut = (sheets: readonly Sheet[]) => {
    let state = 7;
    const random = () => {
        state = (state * 16807) % 2147483647;
        return state / 2147483647;
    };
    const parts = sheets.map((sheet) => {
        //  Spread evenly over a tile, then pushed about, so no hole shows.
        const across = Math.round(Math.sqrt(sheet.count / sheet.side ** 2));
        const each = across ** 2;
        return { ...sheet, across, each, rows: Math.ceil((each * sheet.side ** 2) / tableWide), from: 0 };
    });
    let rows = 0;
    for (const part of parts) {
        part.from = rows;
        rows += part.rows;
    }
    const seeds = new Float32Array(tableWide * rows * 4);
    for (const { side, across, each, from } of parts) {
        const order = Array.from({ length: each }, (_, index) => index);
        for (let tile = 0; tile < side ** 2; tile++)
            for (const index of order) {
                const u = ((index % across) + random() * 0.98) / across;
                const v = (Math.floor(index / across) + random() * 0.98) / across;
                seeds.set([((tile % side) + u) / side, (Math.floor(tile / side) + v) / side, random(), random()], (from * tableWide + tile * each + index) * 4);
            }
    }
    return { parts, rows, seeds };
};
type Laid = ReturnType<typeof layOut>;

/** The nearest copy of a plant's tile to the camera. */
const readFirst = (seed: any, side: any, size: any, middle: any): any => {
    const heart = seed.xy.mul(side).floor().add(0.5).mul(float(size).div(side));
    return seed.xy.mul(size).add(floor(middle.sub(heart).div(size).add(0.5)).mul(size));
};

/** A target's whole picture in bands that lie one under another, each `from` and `to` a share of its height. */
function makeBands(bands: readonly (readonly [number, number])[]) {
    const made = new BufferGeometry();
    const each = (read: (v: number, side: number) => number[]) => bands.flatMap(([from, to]) => [...read(from, 0), ...read(to, 0), ...read(to, 1), ...read(from, 1)]);
    made.setAttribute("position", new Float32BufferAttribute(each((v, side) => [side * 2 - 1, 1 - v * 2, 0]), 3));
    made.setAttribute("uv", new Float32BufferAttribute(each((v, side) => [side, v]), 2));
    made.setIndex(bands.flatMap((_, at) => [0, 1, 2, 0, 2, 3].map((corner) => at * 4 + corner)));
    return made;
}

/** Every plant, worked out once a frame in one small target, one texel a
 *  plant. The corners only read it: a plant has up to 90 of them, and each
 *  would look up the land, the noise and the wind again. */
function makeTable({ parts, rows, seeds }: Laid, middle: any, high: any, isBare: boolean) {
    const held = new DataTexture(seeds as never, tableWide, rows, RGBAFormat, FloatType);
    held.needsUpdate = true;
    const seed = (texture(held, uv()) as any).toVar();
    const row = uv().y.mul(rows);
    /** One of the sheets' own values by the row it is written on. */
    const bySheet = (read: (part: (typeof parts)[number]) => number): any => parts.slice(1).reduce((found: any, part) => row.greaterThan(part.from).select(float(read(part)), found), float(read(parts[0] as (typeof parts)[number])));
    const isFar = bySheet(({ plant }) => Number(plant === Plant.FarCard)).toVar() as any;
    const isCorn = bySheet(({ plant }) => Number(plant === Plant.Corn)).toVar() as any;
    const isFlower = bySheet(({ plant }) => Number(plant === Plant.Flower)).toVar() as any;
    const reach = bySheet((part) => part.reach).toVar() as any;
    const full = bySheet((part) => part.reach * (1 - 1 / part.side)).toVar() as any;
    const first = readFirst(seed, bySheet((part) => part.side), reach.mul(2), middle).toVar();
    //  One that would stand on the road stands in its verge instead, so the
    //  verge is twice as thick for nothing.
    const crowd = (value: any): any => {
        const share = fract(value.div(roadSpacing).add(0.5)).sub(0.5).mul(roadSpacing);
        const inside = share.abs();
        return value.add(step(inside, roadHalf + 0.9).mul(share.sign()).mul(roadHalf + 0.9 + 0.2));
    };
    const firstOff = readRoadOff(first) as any;
    const isAcross = firstOff.x.lessThan(firstOff.y);
    const set = vec2(isAcross.select(crowd(first.x), first.x), isAcross.select(first.y, crowd(first.y))).toVar() as any;
    const near = readNear(set).toVar() as any;
    const way = readWay(set).toVar() as any;
    const crop = way.x;
    const isRows = byCrop(crop, [0, 0, 1, 0, 0, 0]);
    const isWheat = byCrop(crop, [0, 1, 0, 0, 0, 0]);
    const isHay = byCrop(crop, [0, 0, 0, 0, 1, 0]);
    const isStubble = byCrop(crop, [0, 0, 0, 0, 0, 1]);
    const lines = readRows(set, near, way);
    //  Row crops stand in their rows, and the last few rows go round the field.
    const inward2 = vec2((readNear(set.add(vec2(1, 0))) as any).x.sub((readNear(set.sub(vec2(1, 0))) as any).x), (readNear(set.add(vec2(0, 1))) as any).x.sub((readNear(set.sub(vec2(0, 1))) as any).x)) as any;
    const round2 = inward2.div(max(length(inward2), 0.01));
    const nudge = floor(lines.across.div(0.94).add(0.5)).mul(0.94).sub(lines.across).mul(0.93).mul(isRows).mul(step(0.3, near.x));
    const place = set.add(lines.isTurned.select(round2.mul(nudge), lines.isAlongZ.select((vec2 as any)(nudge, 0), (vec2 as any)(0, nudge)))).toVar() as any;
    //  From high up the fine plants go, and the ground stands for them.
    const flatAway = place.sub(middle) as any;
    const away = length(vec3(flatAway.x, flatAway.y, high));
    const noise = readStormNoise();
    const off = readRoadOff(place) as any;
    const road = min(off.x, off.y);
    const clump = texture3D(noise, vec3(place.x.div(11), 0.4, place.y.div(11))).r.toVar() as any;
    const ragged = texture3D(noise, vec3(place.x.div(3.1), 0.8, place.y.div(3.1))).r.toVar() as any;
    const tint = readTint(place).toVar() as any;
    const scar = readScar(place) as any;
    const trod = readTrod(place, seed.w, max(isHay, isStubble).mul(step(0, near.x)), isBare);
    //  The ground's own border, some plants a step past it.
    const field = smoothstep(-0.2, 0.3, near.x.add(readStray(texture3D(noise, vec3(place.x.div(7.3), 0.2, place.y.div(7.3))).r)).add(seed.z.sub(0.5).mul(1.5))).toVar() as any;
    //  Each plant goes at a distance of its own, so no line shows where one
    //  sheet hands over to the next.
    const own = fract(seed.z.mul(7.31).add(seed.w.mul(3.7))) as any;
    const edge = smoothstep(full, full.mul(0.86), away.add(own.mul(full).mul(0.34)));
    const handed = mix(float(1), smoothstep(full.mul(0.2), full.mul(0.25), away.add(own.mul(full).mul(0.12))).mul(smoothstep(13, 3, high)), isFar);
    const verge = smoothstep(roadHalf + 0.75, roadHalf + 2.6, road.add(ragged.sub(0.5).mul(1.9)));
    const lane = near.y;
    const isLane = smoothstep(2.6, 1.9, lane);
    const inRut = smoothstep(0.75, 0.45, lane.sub(0.88).abs());
    const yard = smoothstep(-1, 1, near.w);
    const stream = near.z;
    const windrow = readWindrow(lines.across, float(0.5)).mul(isHay).mul(field).toVar() as any;
    const swath = readSwath(lines.across, ragged).mul(isStubble).mul(field).toVar() as any;
    //  Bare soil, ruts, open water and a yard's trodden middle grow nothing.
    const wildTall = mix(float(0.3), float(0.95), smoothstep(0.24, 0.66, clump.mul(0.7).add(ragged.mul(0.3)))).mul(mix(float(0.42), float(1), smoothstep(roadHalf + 1, roadHalf + 4.6, road))).add(smoothstep(7, 3.4, stream).mul(0.55));
    const open = verge
        .mul(inRut.mul(isLane).oneMinus())
        .mul(isLane.mul(0.72).oneMinus())
        .mul(mix(float(1), step(0.62, clump.add(seed.z.mul(0.35))).mul(0.4), yard))
        .mul(smoothstep(1.7, 2.7, stream.add(ragged.sub(0.5))));
    //  By the torn strip whole tufts are left between bare ones, each plant with
    //  its own hold on the ground.
    const hold = seed.z.mul(0.3).add(clump.sub(0.5).mul(0.9)).add(ragged.sub(0.5).mul(0.7)).add(0.2) as any;
    const kept = mix(float(1), smoothstep(0.08, -0.08, scar.sub(max(hold, 0.03))), step(0.02, scar)) as any;
    const hem = smoothstep(0.01, 0.24, scar) as any;
    //  Seen from above, short stuff on cards is only lines.
    const isLow = max(max(isHay.mul(windrow.oneMinus()), isStubble), byCrop(crop, [1, 0, 0, 0, 0, 0])).mul(field) as any;
    //  And from the side, cut ground far off is scraps on bare land: there the
    //  ground's own color says it better.
    const cut = max(isHay, isStubble).mul(field) as any;
    const isByCar = smoothstep(50, 30, away.add(own.mul(14))) as any;
    const stands = open.mul(mix(float(1), smoothstep(7, 0.5, high), isLow)).mul(mix(float(1), isByCar, cut)).mul(edge).mul(handed).mul(kept) as any;
    const inRows = isRows.mul(field).toVar() as any;
    //  Thin and low along its border, where the machine turned.
    const hemmed = mix(float(0.7), float(1), smoothstep(0, 3.6, near.x.add(ragged.sub(0.5).mul(3)))) as any;
    //  Wheat has the sprayer's two wheel lines through it, and lies over in
    //  patches where rain and wind have had it.
    const wheat = isWheat.mul(field) as any;
    const trail = smoothstep(0.42, 0.26, lines.across.div(24).fract().sub(0.5).mul(24).abs().sub(1).abs()).mul(wheat) as any;
    const patch = texture3D(noise, vec3(place.x.div(31), 0.23, place.y.div(31))) as any;
    const lodged = smoothstep(0.6, 0.7, patch.r.add(ragged.sub(0.5).mul(0.16))).mul(wheat).toVar() as any;
    const flowers = field.oneMinus().mul(step(0.5, texture3D(noise, vec3(place.x.div(23), 0.11, place.y.div(23))).g.add(seed.w.sub(0.5).mul(0.3))));
    const share = mix(mix(mix(inRows.oneMinus(), float(1), isFar), step(0.5, inRows), isCorn), flowers, isFlower);
    const cropTall = tint.w.mul(hemmed).add(windrow.mul(0.13).mul(smoothstep(1.5, 9, high).mul(0.5).oneMinus())) as any;
    //  A field is no lawn: it stands high in one place and thin in the next.
    const uneven = mix(mix(float(0.8), float(1.16), clump).mul(mix(float(0.88), float(1.1), ragged)), float(0.96), isFar.mul(0.6));
    const tall = mix(mix(wildTall.mul(0.92), cropTall.mul(uneven), field), wildTall.mul(1.05).add(0.1), isFlower).mul(mix(float(0.78), float(1.22), seed.z)) as any;
    //  The wind goes in to the funnel and round it, in gusts that run through
    //  the crop: from 90 metres in, everything points at the storm.
    const pull = readPull(place);
    const far = pull.far.toVar() as any;
    const inward = pull.inward.toVar() as any;
    const round = vec2(inward.y, inward.x.negate()) as any;
    const near90 = smoothstep(96, 24, far).toVar() as any;
    //  Round the foot it is pressed to the dirt before it is torn out.
    const pressed = smoothstep(37, 21, far.add(clump.sub(0.5).mul(16))).toVar() as any;
    const above = smoothstep(1.5, 9, high) as any;
    const height = tall.mul(stands).mul(pressed.mul(above).mul(1.4).oneMinus().max(0)).mul(share).mul(mix(float(1), float(0.5), pressed)).mul(trod.z).mul(max(trail, swath.y).mul(0.93).oneMinus()).mul(lodged.mul(0.38).oneMinus()).mul(mix(float(1), float(1.06), isFar)) as any;
    const gust = texture3D(noise, vec3(place.x.div(46).sub(round.x.mul(stormUniforms.seconds).mul(0.3)), stormUniforms.seconds.mul(0.05), place.y.div(46).sub(round.y.mul(stormUniforms.seconds).mul(0.3)))).r.toVar() as any;
    const shiver = sin(stormUniforms.seconds.mul(15).add(seed.w.mul(40)).add(place.x)).mul(near90.mul(0.15).add(0.03));
    const stiff = mix(float(1), float(0.74), inRows);
    //  How far over it goes, in radians, and which way.
    const over = mix(gust.mul(0.62).add(0.05), gust.mul(0.62).add(0.52).add(pressed.mul(0.5)), near90).add(shiver).add(max(lodged.mul(0.75), hem.mul(0.8))).mul(stiff).mul(max(windrow, swath.x).mul(0.6).oneMinus()).mul(max(windrow, isHay).mul(above).mul(0.75).oneMinus());
    const blown = round.mul(mix(float(0.9), float(0.4), near90)).add(inward.mul(mix(float(0.5), float(0.95), near90))).mul(over);
    const loose = vec2(cos(seed.w.mul(6.283)), sin(seed.w.mul(6.283))).mul(seed.z.mul(0.2).add(max(windrow, swath.x).mul(1.1))) as any;
    const isLaid = clamp(length(trod.xy).mul(1.6), 0, 1) as any;
    const bend = mix(blown as any, trod.xy, isLaid).add(loose) as any;
    const kind = mix(mix(float(Blade.Grass), float(Blade.Seeded), step(0.42, clump.add(seed.z.sub(0.5).mul(0.7))).mul(step(0.5, tall))), mix(mix(float(Blade.Grass), float(Blade.Wheat), isWheat), float(Blade.Broad), isRows), step(0.5, field)) as any;
    //  A card in a row crop lies along its row.
    const turned = isRows.mul(field).greaterThan(0.5).select(lines.isAlongZ.select(0.25, 0).add(seed.w.sub(0.5).mul(0.05)).add(0.03), seed.w.mul(0.9).add(0.03));
    const cropTint = mix(tint.xyz.mul(isWheat.mul(0.14).oneMinus()), vec3(0.36, 0.265, 0.105), max(max(windrow, isHay.mul(0.2)), swath.x.mul(0.75)));
    const lush = mix(readWildTint(place, near.z) as any, cropTint, field) as any;
    //  The gold sun takes green to lime: a little gray keeps it a leaf.
    const grown = mix((vec3 as any)(dot(lush, vec3(0.32, 0.5, 0.18))), lush, 0.8) as any;
    const vary = mix(float(1), float(0.35), isFar).mul(above.mul(0.6).oneMinus()).mul(isWheat.mul(field).mul(0.62).oneMinus());
    const color = grown
        .mul(mix(vec3(1), mix(vec3(0.84, 0.86, 0.82), vec3(1.1, 1.08, 1.02), smoothstep(0.35, 0.65, patch.g)), wheat))
        .mul(readSunbreak(place) as any)
        .mul(mix(float(1), mix(float(0.7), float(1.28), seed.z), vary))
        .mul(mix(vec3(1), mix(vec3(1.14, 0.95, 0.74), vec3(0.86, 1.05, 1), seed.w), vary))
        .mul(mix(vec3(1), vec3(0.62, 0.5, 0.4), hem.mul(seed.w.mul(0.5).add(0.5))))
        //  Broken stalks dry to straw.
        .mul(mix(vec3(1), isBare ? vec3(1) : vec3(1.42, 1.12, 0.82), isLaid)) as any;
    //  On the strip behind the burning storm each plant burns down from its root and is left as black stubs.
    let [tallNow, colorNow, last] = [height, color, gust.mul(near90.add(0.35)) as any];
    if (canBeMany) {
        const strip = readStrip(place).toVar() as any;
        const licks = texture3D(noise, vec3(place.x.div(7), stormUniforms.seconds.mul(0.55), place.y.div(7))).r as any;
        const isIn = readBlack(strip, ragged).toVar() as any;
        const eaten = smoothstep(0, 0.45, strip.y.add(seed.z.sub(0.5).mul(0.2))) as any;
        const hot = isIn.mul(clamp(eaten.oneMinus().mul(0.75).add(smoothstep(4, 0.3, strip.x).mul(0.4)).add(licks.sub(0.5).mul(1.6)), 0, 1)).mul(smoothstep(1, 0.95, strip.y)) as any;
        tallNow = height.mul(isIn.mul(mix(float(0.25), float(0.8), eaten)).oneMinus());
        colorNow = color.mul(mix(vec3(1), vec3(0.09, 0.08, 0.075), isIn));
        //  What burns has no gust of its own to show: below 0 it is how hot it is.
        last = hot.greaterThan(0.02).select(hot.negate(), last);
    }
    //  Where it stands is kept as a step from its even place: half floats hold
    //  a few metres to the millimetre, and a mile of land not at all.
    const moved = place.sub(first) as any;
    const target = new RenderTarget(tableWide, rows, { count: 3, type: HalfFloatType, format: RGBAFormat, magFilter: NearestFilter, minFilter: NearestFilter, depthBuffer: false, generateMipmaps: false });
    const material = new NodeMaterial();
    material.name = "grass table";
    material.fragmentNode = outputStruct(
        vec4(moved.x, moved.y, (readHeightNode(place) as any).add(windrow.mul(windrow).mul(rakedHigh * 0.8).mul(trod.z)), tallNow),
        //  The last holds two: whole when a car laid it flat, and how pressed it is.
        vec4(bend.x, bend.y, kind.add(turned), pressed.mul(0.9).add(trod.w)),
        vec4(colorNow, last),
    ) as never;
    material.depthTest = material.depthWrite = false;
    material.vertexNode = vec4((positionGeometry as any).xy, 0, 1);
    //  No QuadMesh: that one lays its own three corners over any shape.
    const { camera } = new QuadMesh(undefined as never);
    const quad = new Mesh(makeBands(parts.map(({ from }, at) => [from / rows, (parts[at + 1]?.from ?? rows) / rows])), material);
    quad.frustumCulled = false;
    return {
        seeds: held,
        pages: target.textures,
        /** Works out the plants of the sheets from `first` to `last`: nobody reads the rows of one that is out of the picture. */
        draw(renderer: Renderer, first: number, last: number) {
            quad.geometry.setDrawRange(first * 6, (last - first + 1) * 6);
            const before = renderer.getRenderTarget();
            renderer.setRenderTarget(target);
            renderer.render(quad as never, camera);
            renderer.setRenderTarget(before);
        },
    };
}

/** One kind of plant round the camera, in square tiles that each wrap as one,
 *  so a tile behind the camera costs nothing. */
function makeSheet(part: Laid["parts"][number], rows: number, table: ReturnType<typeof makeTable>, middle: any, high: any) {
    const { plant, shape, side, reach, each } = part;
    const isCard = plant === Plant.Card || plant === Plant.FarCard;
    const isFar = plant === Plant.FarCard;
    const geometry = new InstancedBufferGeometry();
    geometry.setIndex(shape.index);
    for (const name of ["position", "facing", "side"]) geometry.setAttribute(name, shape.getAttribute(name));
    const tiles = Array.from({ length: side ** 2 }, (_, tile) => ({ tile, x: (((tile % side) + 0.5) / side) * reach * 2, z: ((Math.floor(tile / side) + 0.5) / side) * reach * 2, away: 0 }));
    /** The tiles in the picture, the nearest first, so they hide what is behind
     *  them before it is filled. One draw takes them all. */
    const seenTiles = uniformArray(tiles.map(({ tile }) => tile), "float");
    const material = new MeshLambertNodeMaterial({ side: 2 });
    //  How many of a tile's plants stand: drawn in a scattered order, so fewer
    //  still cover it evenly.
    const standing = uniform(each, "uint");
    const slot = instanceIndex.div(standing) as any;
    const member = (instanceIndex as any).sub(slot.mul(standing)).mul(7919).mod(each);
    const inTable = (seenTiles.element(slot) as any).mul(each).add(float(member)).add(0.5).toVar() as any;
    const row = floor(inTable.div(tableWide));
    const cell = vec2(inTable.sub(row.mul(tableWide)).div(tableWide), row.add(part.from + 0.5).div(rows)) as any;
    const seed = (texture as any)(table.seeds, cell).level(0).toVar() as any;
    const [stood, blown, painted] = table.pages.map((page) => ((texture as any)(page, cell).level(0) as any).toVar()) as [any, any, any];
    const size = reach * 2;
    const full = reach * (1 - 1 / side);
    const place = readFirst(seed, float(side), size, middle).add(stood.xy).toVar() as any;
    const height = stood.w;
    const flatAway = place.sub(middle) as any;
    const away = length(vec3(flatAway.x, flatAway.y, high)) as any;
    const turn = fract(blown.z).sub(0.03).mul(6.283);
    const c = cos(turn);
    const s = sin(turn);
    const turnBy = (x: any, z: any): any => vec2(x.mul(c).sub(z.mul(s)), x.mul(s).add(z.mul(c)));
    const facing = attribute("facing", "vec3") as any;
    const sideAt = attribute("side", "vec2") as any;
    const up = positionGeometry.y as any;
    //  Low plants are small all round, and far ones stand for their neighbors.
    const wide = isCard ? mix(float(0.78), float(1.1), smoothstep(0.1, 0.8, height)) : float(plant === Plant.Corn ? 1.15 : 1).mul(away.div(plant === Plant.Corn ? 90 : 34).add(1)).mul(seed.z.mul(0.4).add(0.8));
    //  Far off a row is one long card, so the rows still show as rows.
    const isBroad = step(Blade.Broad - 0.5, blown.z) as any;
    const kept = isFar ? isBroad.mul(step(0.5, sideAt.y)).oneMinus() : float(1);
    const spread = (turnBy(positionGeometry.x, positionGeometry.z) as any).mul(wide).mul(kept).toVar() as any;
    const isLaid = step(0.95, blown.w) as any;
    //  It goes over in a bow: upright at the root, the most at the tip.
    const over = max(length(blown.xy), 0.001).toVar() as any;
    const angle = min(over, 2.2).mul(up) as any;
    const heading = blown.xy.div(over).toVar() as any;
    //  What a car went over is combed the way it went.
    const along = dot(spread, heading) as any;
    const flat = mix(spread, heading.mul(along.abs().mul(1.15)).add(spread.sub(heading.mul(along)).mul(0.3)), isLaid) as any;
    const goes = heading.mul(sin(angle).mul(up).mul(height)) as any;
    const stands = max(cos(angle).mul(up), up.mul(0.05)).mul(height).mul(isLaid.mul(0.8).oneMinus()) as any;
    //  One that does not stand is drawn in on one spot, so none of it is filled.
    const isOut = height.lessThan(0.03);
    material.positionNode = isOut.select(vec3(place.x, stood.z.sub(4), place.y), vec3(place.x.add(flat.x).add(goes.x), stood.z.add(stands).sub(0.02), place.y.add(flat.y).add(goes.y)));

    const color = varying(painted.xyz) as any;
    const tip = varying(up) as any;
    const last = varying(clamp(painted.w, canBeMany ? -1 : 0, 1)) as any;
    const gust = canBeMany ? max(last, 0) : last;
    const trodden = varying(max(fract(blown.w).div(0.9), isLaid.mul(0.5))) as any;
    const isFlat = varying(isLaid) as any;
    const across = varying(sideAt.x) as any;
    const seenPart = varying(sideAt.y) as any;
    const own = varying(seed.w) as any;
    const eye = normalize(positionWorld.sub(cameraPosition)) as any;
    const sunFlat = normalize(vec2(stormUniforms.sun.x, stormUniforms.sun.z)) as any;
    const eyeFlat = normalize(eye.xz) as any;
    //  A crop stands up to the low sun: seen from the sun's side it is lit like
    //  a wall. The ground's own shading does the same, so the two meet.
    const faced = sunFlat.mul(smoothstep(0.35, -0.75, dot(eyeFlat, sunFlat)).mul(0.5)) as any;
    //  From above, as from afar, a stand is one color and not its tips.
    const above = smoothstep(1.5, 9, high) as any;
    const far01 = varying(max(smoothstep(isFar ? 34 : 14, isFar ? full * 0.8 : 46, away), above.mul(0.9))) as any;
    //  Light through the blades when the sun is behind them.
    const toSun = max(dot(eye, stormUniforms.sun), 0) as any;
    const through = pow(toSun, 5) as any;
    let shown: any;
    let bright: any;
    if (isCard) {
        const kind = varying(floor(blown.z)) as any;
        const blade = (readBlades as any)(floor(kind.add(0.5)), across, tip).toVar() as any;
        //  Far off a card's blades blur together, so the cut lets more by.
        material.maskNode = blade.a.greaterThan(mix(float(isFar ? 0.3 : 0.42), float(0.13), far01));
        const isEar = smoothstep(0.4, 0.8, blade.b) as any;
        const hue = mix(vec3(1.18, 0.96, 0.7), vec3(0.84, 1.04, 0.98), blade.g) as any;
        //  Dark at the root, where the rest of the stand shades it.
        const deep = mix(float(0.24), float(1.3), smoothstep(0, 0.85, tip)) as any;
        const own1 = blade.r.mul(2.3).mul(deep) as any;
        shown = color.mul(mix(own1, float(0.94), far01.mul(kind.greaterThan(2.5).select(0.45, 0.86)))).mul(mix(hue, vec3(1), max(far01.mul(0.7), kind.sub(1).abs().sub(1).abs().oneMinus().max(0).mul(0.6))));
        const seedTint = kind.greaterThan(1.5).select(vec3(1.22, 1.1, 0.92), mix(vec3(1.9, 1.35, 1.0), vec3(1.35, 0.92, 0.8), own)) as any;
        shown = shown.mul(mix(vec3(1), seedTint, isEar.mul(above.mul(0.8).oneMinus()).mul(isFlat.mul(0.6).oneMinus())));
        bright = shown.mul(vec3(1, 0.74, 0.34)).mul(tip.mul(0.8).add(0.2)).mul(through.mul(0.85).add(0.05)).mul(above.mul(0.7).oneMinus());
        const jitter = blade.g.sub(0.5).mul(far01.oneMinus()) as any;
        material.normalNode = transformNormalToView(normalize(vec3(faced.x.add(jitter.mul(0.9)), 1, faced.y.sub(jitter.mul(0.7)))));
    } else if (plant === Plant.Corn) {
        const turned = turnBy(facing.x, facing.z) as any;
        const leaf = normalize(varying(vec3(turned.x.add(blown.x.mul(up).mul(0.6)), facing.y, turned.y.add(blown.y.mul(up).mul(0.6))))) as any;
        const side01 = across.sub(0.5).mul(2) as any;
        //  Its two halves fold up from a pale rib.
        const rib = smoothstep(0.16, 0.05, side01.abs()) as any;
        const outward = varying(vec3((turnBy(facing.z, facing.x.negate()) as any).x, 0, (turnBy(facing.z, facing.x.negate()) as any).y)) as any;
        const folded = normalize(leaf.add(outward.mul(side01.sign()).mul(0.4))) as any;
        const towardEye = dot(folded, eye).negate() as any;
        const seen = folded.mul(clamp(towardEye.mul(5), -1, 1)) as any;
        const streak = sin(side01.mul(21)).mul(0.06).mul(far01.oneMinus());
        const deep = mix(float(0.2), float(1.32), smoothstep(0.04, 0.72, tip)) as any;
        const hue = mix(vec3(1.2, 1, 0.62), vec3(0.8, 1.02, 0.9), fract(own.mul(7).add(seenPart.mul(3.7)))) as any;
        shown = color.mul(hue).mul(deep).mul(rib.mul(0.45).add(streak).add(1)).mul(mix(float(1.18), float(1), far01));
        //  A dry tip here and there.
        const dry = smoothstep(0.72, 1, seenPart.add(own.mul(0.3))).mul(smoothstep(0.5, 0.9, fract(own.mul(13).add(seenPart.mul(9))))) as any;
        shown = mix(shown, vec3(0.13, 0.1, 0.045).mul(deep), dry.mul(0.5));
        const sunSide = dot(seen, stormUniforms.sun) as any;
        const lit = clamp(sunSide.negate().mul(1.6), 0, 1).mul(smoothstep(0.12, 0.7, tip)) as any;
        bright = shown.mul(vec3(2.1, 1.75, 0.5)).mul(lit.mul(toSun.mul(0.9).add(0.35))).add(shown.mul(0.05));
        material.normalNode = transformNormalToView(normalize(mix(seen, vec3(faced.x, 1, faced.y), mix(float(0.42), float(0.85), far01))));
    } else {
        //  Daisies, goldenrod and coneflowers.
        const petal = own.lessThan(0.5).select(vec3(0.6, 0.58, 0.5), own.lessThan(0.82).select(vec3(0.5, 0.31, 0.04), vec3(0.25, 0.11, 0.22))) as any;
        const heart = own.lessThan(0.5).select(vec3(0.6, 0.36, 0.03), vec3(0.12, 0.05, 0.02)) as any;
        shown = seenPart.lessThan(0.4).select(vec3(0.05, 0.075, 0.02), seenPart.lessThan(1.4).select(petal, heart));
        bright = shown.mul(through.mul(0.6).add(0.06));
        material.normalNode = transformNormalToView(normalize(vec3(faced.x, 1, faced.y)));
    }
    material.colorNode = shown.mul(mix(float(0.9), float(1.3), gust)).mul(mix(vec3(1), vec3(0.66, 0.53, 0.42), trodden)).mul(mix(vec3(1), vec3(0.95, 0.82, 0.66), isFlat));
    //  The closest car's ring is light on the ground: the blades catch some of
    //  it low down, and their tips stand dark in front of it.
    const caught = mix(float(0.36), float(0.05), smoothstep(0.05, 0.75, tip)) as any;
    const drawRing = (out: any, stroke: any) => smoothstep(1.35, 0.3, out.abs()).mul(0.95).mul(stroke).add(smoothstep(-7, 0, out).mul(smoothstep(0.4, 0, out)).mul(0.05)).mul(caught) as any;
    material.emissiveNode = bright.add(readRings(place, drawRing, (value) => varying(value))) as any;
    //  It burns at its root, and its tips stand dark in front of that.
    if (canBeMany) {
        const hot = max(last.negate(), 0).toVar() as any;
        material.emissiveNode = (material.emissiveNode as any).mul(hot.oneMinus()).add(readFlame(hot.mul(mix(float(1), float(0.45), tip))).mul(around.w).mul(0.35).mul(smoothstep(0, 0.2, hot)));
    }
    withNearAir(material);
    const group = new Group();
    const mesh = new Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.receiveShadow = !isFar;
    mesh.onBeforeRender = (used) => {
        drawer = used as never;
    };
    group.add(mesh);
    const known = new Map<number, boolean>();
    /** Whether a tile's own ground grows any of this sheet's crop. */
    const grows = (x: number, z: number, half: number) => {
        //  An answer is kept for good, so none is kept before the fields are there.
        if (plant !== Plant.Corn || !areFieldsPainted()) return true;
        const key = Math.round(x) * 100003 + Math.round(z);
        let found = known.get(key);
        if (found === undefined) {
            if (known.size > 4000) known.clear();
            found = holdsCrop(x, z, half + 1, Crop.Rows);
            known.set(key, found);
        }
        return found;
    };
    return {
        group,
        setShare(share: number) {
            standing.value = Math.max(1, Math.round(each * share));
        },
        /** Leaves out the tiles out of the picture. */
        show(x: number, z: number, above: number) {
            const half = (reach / side) * 1.42;
            const seen = tiles.filter((tile) => {
                const atX = tile.x + Math.floor((x - tile.x) / size + 0.5) * size;
                const atZ = tile.z + Math.floor((z - tile.z) / size + 0.5) * size;
                tile.away = Math.hypot(atX - x, atZ - z);
                return Math.hypot(tile.away, above) - half < full && !(isFar && above > 13) && isInSight(atX, readHeight(atX, atZ), atZ, half + 4) && grows(atX, atZ, reach / side);
            });
            seen.sort((a, b) => a.away - b.away).forEach(({ tile }, slot) => (seenTiles.array[slot] = tile as never));
            geometry.instanceCount = seen.length * standing.value;
            mesh.visible = seen.length > 0;
        },
    };
}

/** What the page draws with, known from the first frame on. */
let drawer: Renderer | undefined;

export function createGrass(isBare: boolean) {
    const middle = uniform(new Vector2());
    const high = uniform(0);
    const laid = layOut(isBare ? bareSheets : sheets);
    const table = makeTable(laid, middle, high, isBare);
    const drawn = laid.parts.map((part) => makeSheet(part, laid.rows, table, middle, high));
    return {
        objects: drawn.map(({ group }) => group),
        setShare(share: number) {
            for (const sheet of drawn) sheet.setShare(share);
        },
        update(camera: PerspectiveCamera) {
            //  Centred ahead of the camera, where the blades are seen.
            const e = camera.matrixWorld.elements;
            const fx = -(e[8] ?? 0);
            const fz = -(e[10] ?? 1);
            const flat = Math.hypot(fx, fz) || 1;
            const x = camera.position.x + (fx / flat) * 20;
            const z = camera.position.z + (fz / flat) * 20;
            middle.value.set(x, z);
            high.value = Math.max(0, camera.position.y - readHeight(camera.position.x, camera.position.z) - 8) * 0.8;
            lookFrom(camera);
            let [first, last] = [drawn.length, -1];
            for (const [at, sheet] of drawn.entries()) {
                sheet.show(x, z, high.value);
                if (!sheet.group.children[0]?.visible) continue;
                [first, last] = [Math.min(first, at), at];
            }
            if (!drawer) return;
            drawTracks(drawer);
            if (last >= 0) table.draw(drawer, first, last);
        },
    };
}
