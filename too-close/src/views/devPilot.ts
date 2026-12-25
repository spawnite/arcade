import { restMind, think, type Mind, type SeenCar } from "../bots/think";
import { RoundPhase } from "../round/roundRecord";
import { shown } from "./scene";

//  For a script that plays by the keys, in development alone: what a
//  computer driver would do in this page's car, from what the page draws.

const mind: Mind = { ...restMind, thinkAt: Infinity };
const seen: SeenCar[] = [];

function advise(set: Partial<Mind> & { rivalName?: string; isPeaceful?: boolean; isOnlyRival?: boolean }) {
    const { mine } = shown;
    if (!mine) return undefined;
    const { rivalName, isPeaceful, isOnlyRival, ...rest } = set;
    Object.assign(mind, rest, { chases: shown.on });
    if (rivalName !== undefined)
        mind.rival =
            rivalName === "closest"
                ? shown.leader
                : (shown.cars.find((car) => car.name === rivalName)?.seat ?? -1);
    if (isPeaceful) mind.nextSlamAt = Infinity;
    else if (mind.nextSlamAt === Infinity) mind.nextSlamAt = 0;
    seen.length = 0;
    for (const car of shown.cars)
        seen.push({
            x: car.position.x,
            z: car.position.z,
            vx: car.velocity.x,
            vz: car.velocity.z,
            yaw: car.yaw,
            mode: isOnlyRival && car.seat !== mind.rival ? 1 : car.mode,
            seat: car.seat,
            slamAt: shown.clock - car.slamAge,
            slamSide: car.slamSide,
            shovedAt: shown.clock - car.shovedAge,
            shovedBy: car.shovedBy,
        });
    const wanted = think(
        mind,
        {
            position: mine.position,
            velocity: mine.velocity,
            yaw: mine.yaw,
            yawRate: mine.yawRate,
            mode: mine.mode,
            modeAt: shown.clock - mine.modeAge,
            boost: mine.boost,
        },
        mine.seat,
        seen,
        shown.storms,
        shown.leader,
        shown.phase === RoundPhase.Storm,
        shown.clock,
    );
    return { ...wanted, nextSlamAt: mind.nextSlamAt };
}

if (import.meta.env?.DEV && typeof window !== "undefined")
    (window as unknown as { adviseDev: unknown }).adviseDev = advise;
