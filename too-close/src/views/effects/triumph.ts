import { readHeight } from "../../world/land";
import { finish } from "../camera/finish";
import { at, fountains, namedAt, winnerStage } from "../camera/winner";
import { shown } from "../scene";
import { spark } from "./particles";

/** Sparks as the winner's place comes, and how many a second go on rising for so many seconds. */
const [burst, rising, rises] = [110, 70, 1.6];
let was = -1;

const any = (wide: number) => (Math.random() - 0.5) * wide;

/** Gold sparks leave the winner's truck on all sides, on every page: who won is seen where it happened. */
export function stepTriumph() {
    stepFountains();
    const { age, winner } = finish;
    const isNew = age >= 0 && was < 0;
    was = age;
    if (age < 0 || age > rises) return;
    const car = shown.cars.find(({ seat }) => seat === winner);
    if (!car) return;
    const { position, velocity } = car;
    const some = shown.delta * rising * (1 - age / rises);
    for (let left = isNew ? burst : Math.floor(some + Math.random()); left > 0; left--) {
        const [round, heat] = [Math.random() * Math.PI * 2, Math.random()];
        const [out, up] = isNew ? [6 + Math.random() * 9, 5 + Math.random() * 11] : [1 + Math.random() * 3, 6 + Math.random() * 6];
        const [x, z] = [Math.sin(round), Math.cos(round)];
        spark(
            position.x + x * 1.2 + any(0.6), position.y + 0.9 + Math.random(), position.z + z * 1.2 + any(0.6),
            velocity.x + x * out, up, velocity.z + z * out,
            0.8 + Math.random() * 0.9, 0.8 + Math.random() * 1.1, 4 + heat * 3, 2.3 + heat * 1.6, 0.35 + heat * 0.5,
        );
    }
}

/** On the last picture two fountains of gold go up behind the winner's truck, one at each side, as it leaps: it lands between them, and
 *  they are over as the list comes. */
const [gush, gushes] = [240, 0.75];
const between = ([from, to]: readonly [number, number]) => from + Math.random() * (to - from);
function stepFountains() {
    const { isUp, age, middle, way } = winnerStage;
    const since = age - namedAt[1];
    if (!isUp || since < 0 || since > gushes) return;
    const { rights, near, wide, up, spread, lean, lives } = fountains;
    for (const right of rights) {
        const { x, z } = at(middle, way, right, near);
        const ground = readHeight(x, z);
        for (let left = Math.floor(shown.delta * gush * (1 - since / gushes) + Math.random()); left > 0; left--) {
            const [heat, across, along] = [Math.random(), lean + any(spread * 2), any(spread * 2)];
            const [vx, vz] = [Math.cos(way) * across + Math.sin(way) * along, -Math.sin(way) * across + Math.cos(way) * along];
            spark(x + any(wide * 2), ground + 0.2, z + any(wide * 2), vx, between(up), vz, between(lives), 0.8 + Math.random() * 0.8, 4 + heat * 3, 2.3 + heat * 1.6, 0.35 + heat * 0.5);
        }
    }
}
