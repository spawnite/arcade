import { CarMode, slam } from "../car/drive";
import type { ShownCar } from "./scene";

/** Whether a leaning car's lunge is going the player's way: near enough along
 *  its flank, on the side it leans to, that it lands unless somebody moves. */
export function isAimedAt(rival: ShownCar, mine: ShownCar) {
    //  One that is out of a match goes through who is in.
    if (rival.isOut !== mine.isOut) return false;
    if (rival.slamAge >= slam.windUp + slam.lunge || rival.mode !== CarMode.Ground || mine.mode !== CarMode.Ground) return false;
    //  Where the two will stand as the lunge lands, so one coming up from
    //  behind is told of as early as one alongside.
    const left = Math.max(0, slam.windUp + slam.closing - rival.slamAge) * 0.85;
    const dx = mine.position.x - rival.position.x + (mine.velocity.x - rival.velocity.x) * left;
    const dz = mine.position.z - rival.position.z + (mine.velocity.z - rival.velocity.z) * left;
    const along = -dx * Math.sin(rival.yaw) - dz * Math.cos(rival.yaw);
    const across = (dx * Math.cos(rival.yaw) - dz * Math.sin(rival.yaw)) * rival.slamSide;
    const passing = -(mine.velocity.x - rival.velocity.x) * Math.sin(rival.yaw) - (mine.velocity.z - rival.velocity.z) * Math.cos(rival.yaw);
    return Math.abs(passing) < slam.pass * 1.4 && Math.abs(along) < slam.along * 2 && across > 0 && across < 9;
}

/** The side a slam with no side of its own goes to, 1 right and -1 left: that
 *  of the nearest car on the ground, one alongside before one ahead or behind. */
export function readSlamSide(mine: ShownCar, cars: readonly ShownCar[]) {
    let least = Infinity;
    let side = 1;
    for (const car of cars) {
        if (car === mine || car.mode === CarMode.Lifted || car.isOut !== mine.isOut) continue;
        const dx = car.position.x - mine.position.x;
        const dz = car.position.z - mine.position.z;
        const along = -dx * Math.sin(mine.yaw) - dz * Math.cos(mine.yaw);
        const across = dx * Math.cos(mine.yaw) - dz * Math.sin(mine.yaw);
        const far = Math.abs(across) + Math.abs(along) * 2;
        if (far >= least) continue;
        least = far;
        side = across < 0 ? -1 : 1;
    }
    return side;
}
