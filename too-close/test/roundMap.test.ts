// @vitest-environment node
import { expect, it } from "vitest";
import { layMap } from "../src/hud/roundMap";
import { landHalf } from "../src/storm/path";

const storm = (x: number, z: number, into = -1) => ({ x, z, isMine: false, into });
const me = { x: 100, z: 50, yaw: 0 };

it("has north up, and me where I am on the land", () => {
    const { me: mine, storms } = layMap({ x: 0, z: 0 }, 0, { ...me, yaw: Math.PI / 2 }, [storm(0, -400), storm(-400, 0)], []);
    expect([mine!.x > 0, mine!.y > 0]).toEqual([true, true]);
    //  A yaw of a quarter looks to the west.
    expect(mine!.turn).toBeCloseTo(-Math.PI / 2);
    expect([storms[0]!.x, storms[0]!.y < 0, storms[1]!.x < 0]).toEqual([0, true, true]);
});

it("has what is ahead of me up as it turns with me, and me in the middle", () => {
    //  I look to the west, and one storm stands there. Beside a storm I make room for its sign.
    const laid = layMap(me, Math.PI / 2, { ...me, yaw: Math.PI / 2 }, [storm(me.x - 450, me.z), storm(me.x, me.z - 450)], []);
    expect(laid.me).toEqual({ x: 0, y: 0, turn: 0 });
    expect([laid.storms[0]!.x, laid.storms[0]!.y < -0.6]).toEqual([expect.closeTo(0), true]);
    expect([laid.storms[1]!.x > 0.6, laid.storms[1]!.y]).toEqual([true, expect.closeTo(0)]);
});

it("keeps everything on the round, from any corner of the land to the other", () => {
    const corner = { x: landHalf, z: landHalf };
    const { storms, trucks } = layMap(corner, 0.7, undefined, [storm(-landHalf, -landHalf)], [{ x: -landHalf, z: landHalf }]);
    for (const { x, y } of [storms[0]!, trucks[0]!]) expect(Math.hypot(x, y)).toBeLessThan(0.95);
});

it("keeps my own storm and the trucks of it apart from the rest", () => {
    const { storms, trucks } = layMap({ x: 0, z: 0 }, 0, undefined, [storm(300, 0), { ...storm(-300, 0), isMine: true }], [{ x: 0, z: 90, isRival: true }, { x: 0, z: -90 }]);
    expect([storms.map((each) => each!.isMine), trucks.map((each) => each.isRival)]).toEqual([[false, true], [true, false]]);
});

it("keeps a friend's paint on their dot", () => {
    const { trucks } = layMap({ x: 0, z: 0 }, 0, undefined, [], [{ x: 0, z: 90, friend: "#ff8020" }, { x: 0, z: -90 }]);
    expect(trucks.map(({ friend }) => friend)).toEqual(["#ff8020", undefined]);
});

it("shows the trucks at a storm around it, never under it", () => {
    const { storms, trucks } = layMap({ x: 0, z: 0 }, 0, undefined, [storm(200, 0)], [{ x: 200, z: 0 }, { x: 180, z: 10 }]);
    for (const { x, y } of trucks) expect(Math.hypot(x - storms[0]!.x, y - storms[0]!.y)).toBeGreaterThan(0.19);
});

it("keeps my arrow off the funnel I drive at, on my side of it", () => {
    const { me: mine, storms } = layMap({ x: 0, z: 40 }, 0, { x: 0, z: 40, yaw: 0 }, [storm(0, 0)], []);
    expect([mine!.x, mine!.y - storms[0]!.y]).toEqual([0, expect.any(Number)]);
    expect(mine!.y - storms[0]!.y).toBeGreaterThan(0.25);
});

it("keeps the trucks beside me clear of my arrow, each on its own side", () => {
    const { trucks } = layMap({ x: 0, z: 0 }, 0, { x: 0, z: 0, yaw: 0 }, [], [{ x: 6, z: 0 }, { x: 0, z: 8 }, { x: 0, z: 0 }, { x: 400, z: 0 }]);
    for (const { x, y } of trucks.slice(0, 3)) expect(Math.hypot(x, y)).toBeCloseTo(0.13);
    expect([trucks[0]!.x > 0, trucks[1]!.y > 0, trucks[3]!.x > 0.3]).toEqual([true, true, true]);
});

it("joins two storms by a line while both stand", () => {
    const at = [storm(0, 0), storm(300, 0, 0)];
    expect(layMap({ x: 0, z: 0 }, 0, undefined, at, []).joins).toEqual([[expect.objectContaining({ y: 0 }), expect.objectContaining({ x: 0, y: 0 })]]);
    expect(layMap({ x: 0, z: 0 }, 0, undefined, [at[0], undefined], []).joins).toEqual([]);
});

/** The final eight as a film of one has them, by their metres from the storm (the line at the foot of its picture), and the way each stands from it. */
const final = [[21, 200], [33, 95], [34, 150], [41, 20], [45, 60], [47, 300], [56, 245]] as const;
const myMetres = 43;
const from = (at: { x: number; z: number }, metres: number, way: number) => ({ x: at.x + Math.sin((way * Math.PI) / 180) * metres, z: at.z - Math.cos((way * Math.PI) / 180) * metres });
/** The farthest the drawn sign goes from its middle, its light edge too, and how large the dot and the arrow are drawn. */
const signGoes = (size: number) => (Math.hypot(30, 23) + 6.5) * (size / 64);
const [dot, arrow] = [0.034, 0.1];
const turned = (one: number, other: number) => Math.abs(Math.atan2(Math.sin(one - other), Math.cos(one - other)));

it.each([
    ["the final", [{ x: 120, z: -90 }]],
    ["the first round, at my own of four", [{ x: 120, z: -90 }, { x: -250, z: 60 }, { x: 60, z: 330 }, { x: -200, z: -340 }]],
])("shows all eight around my storm, each on its true side and the nearer ones nearer: %s", (_, places) => {
    const at = places[0]!;
    for (const turn of [0, 1.1, -2.4])
        for (const myWay of [345, 180, 120]) {
            const mine = from(at, myMetres, myWay);
            const { storms, trucks, me: arrowAt } = layMap(mine, turn, { ...mine, yaw: 0 }, places.map((place, index) => ({ ...storm(place.x, place.z), isMine: index === 0 })), final.map(([metres, way]) => ({ ...from(at, metres, way), isRival: true })));
            const sign = storms[0]!;
            const far = ({ x, y }: { x: number; y: number }) => Math.hypot(x - sign.x, y - sign.y);
            const way = ({ x, y }: { x: number; y: number }) => Math.atan2(x - sign.x, sign.y - y);
            expect(far(arrowAt!)).toBeGreaterThan(signGoes(sign.size) + arrow);
            trucks.forEach((truck, index) => {
                expect(far(truck), `dot ${index} under the sign`).toBeGreaterThan(signGoes(sign.size) + dot);
                expect(Math.hypot(truck.x - arrowAt!.x, truck.y - arrowAt!.y), `dot ${index} under my arrow`).toBeGreaterThan(0.12);
                //  Only one that would lie under my arrow gives way, to its own side.
                const isBesideMe = turned((final[index]![1] * Math.PI) / 180, (myWay * Math.PI) / 180) < 0.6;
                expect(turned(way(truck), (final[index]![1] * Math.PI) / 180 + turn)).toBeLessThan(isBesideMe ? 0.5 : 0.02);
            });
            const rank = trucks.map(far);
            expect(rank).toEqual([...rank].sort((a, b) => a - b));
            expect(rank.at(-1)! - rank[0]!).toBeCloseTo((56 - 21) / (landHalf * 1.25), 2);
        }
});

it("draws my own sign large from afar and small beside it, and nothing jumps on the way", () => {
    const at = { x: 0, z: 0 };
    const rival = { x: 20, z: 30, isRival: true };
    let last: { size: number; me: number; rival: number } | undefined;
    const seen: number[] = [];
    for (let metres = 500; metres > 20; metres -= 1) {
        const mine = from(at, metres, 180);
        const { storms, trucks, me: arrowAt } = layMap(mine, 0, { ...mine, yaw: 0 }, [{ ...storm(0, 0), isMine: true }], [rival]);
        const [sign, truck] = [storms[0]!, trucks[0]!];
        const now = { size: sign.size, me: arrowAt!.y - sign.y, rival: Math.hypot(truck.x - sign.x, truck.y - sign.y) };
        expect(now.rival).toBeGreaterThan(signGoes(sign.size) + dot);
        if (last) for (const key of ["size", "me", "rival"] as const) expect(Math.abs(now[key] - last[key]), `${key} at ${metres} m`).toBeLessThan(0.02);
        last = now;
        seen.push(sign.size);
    }
    expect([seen[0]! >= 0.36, seen.at(-1)! <= 0.23]).toEqual([true, true]);
});

it("keeps what stands at a sign on the map's edge on the round", () => {
    const { storms, trucks } = layMap({ x: -landHalf, z: 0 }, 0, undefined, [{ ...storm(landHalf, 0), isMine: true }], [0, 60, 90, 120, 180, 270].map((way) => from({ x: landHalf, z: 0 }, 30, way)));
    for (const truck of trucks) {
        expect(Math.hypot(truck.x, truck.y)).toBeLessThan(0.95);
        expect(Math.hypot(truck.x - storms[0]!.x, truck.y - storms[0]!.y)).toBeGreaterThan(signGoes(storms[0]!.size) + dot - 0.001);
    }
});

/** Where the storm and the eight stood 4 s before the end of a match of computer drivers: all on one side of it. */
const ended = { storm: { x: 54, z: -39 }, trucks: [[74, -40], [83, -51], [83, -62], [88, -58], [82, -49], [91, -47], [82, -55], [85, -65]].map(([x, z]) => ({ x: x!, z: z! })) };

it("shows every truck by itself, off the sign and my arrow, where all eight of a real final drive on one side of it", () => {
    for (const [mine, me] of ended.trucks.entries()) {
        const { storms, trucks, me: arrowAt } = layMap(me, 0.4, { ...me, yaw: 0.4 }, [{ ...storm(ended.storm.x, ended.storm.z), isMine: true }], ended.trucks.filter((_, index) => index !== mine).map((each) => ({ ...each, isRival: true })));
        const [sign] = storms;
        expect(Math.hypot(arrowAt!.x - sign!.x, arrowAt!.y - sign!.y)).toBeGreaterThan(signGoes(sign!.size) + arrow);
        for (const truck of trucks) {
            expect(Math.hypot(truck.x - sign!.x, truck.y - sign!.y)).toBeGreaterThan(signGoes(sign!.size) + dot);
            expect(Math.hypot(truck.x - arrowAt!.x, truck.y - arrowAt!.y)).toBeGreaterThan(0.12);
            //  Two that stand side by side touch at the most.
            for (const other of trucks) if (other !== truck) expect(Math.hypot(truck.x - other.x, truck.y - other.y)).toBeGreaterThan(dot * 1.8);
        }
    }
});

it("moves the crowd as smoothly as it drives", () => {
    //  All go round the storm at 25 m/s, one of them through the others.
    const { x, z } = ended.storm;
    let last: { x: number; y: number }[] | undefined;
    let farthest = 0;
    const shifts = { seconds: 1 / 60, bySeat: new Map() };
    for (let at = 0; at < 4; at += 1 / 60) {
        const places = ended.trucks.map((each, index) => {
            const [far, way] = [Math.hypot(each.x - x, each.z - z), Math.atan2(each.z - z, each.x - x) + ((index === 3 ? 1.4 : 1) * 25 * at) / 40];
            return { x: x + Math.cos(way) * far, z: z + Math.sin(way) * far, isRival: true, seat: index };
        });
        const { trucks } = layMap(places[0]!, 0.4, { ...places[0]!, yaw: 0.4 }, [{ ...storm(x, z), isMine: true }], places.slice(1), shifts);
        if (last) for (const [index, truck] of trucks.entries()) farthest = Math.max(farthest, Math.hypot(truck.x - last[index]!.x, truck.y - last[index]!.y));
        last = trucks;
    }
    //  One that slips past my arrow goes there in some pictures, not in one.
    expect(farthest).toBeLessThan(0.06);
});

it("turns with me at once, the dots that give way too", () => {
    const shifts = { seconds: 1 / 60, bySeat: new Map() };
    const [me, ...rest] = ended.trucks;
    const lay = (turn: number, eased?: typeof shifts) => layMap(me!, turn, { ...me!, yaw: 0 }, [{ ...storm(ended.storm.x, ended.storm.z), isMine: true }], rest.map((each, seat) => ({ ...each, seat })), eased).trucks;
    lay(0, shifts);
    const [eased, plain] = [lay(1.5, shifts), lay(1.5)];
    for (const [index, { x, y }] of eased.entries()) expect(Math.hypot(x - plain[index]!.x, y - plain[index]!.y)).toBeLessThan(0.01);
});
