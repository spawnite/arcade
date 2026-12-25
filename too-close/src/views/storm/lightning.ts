import { Color, PointLight, type DirectionalLight, type HemisphereLight, type Vector3 } from "three/webgpu";
import { finish } from "../camera/finish";
import { flashesAt, winnerStage } from "../camera/winner";
import { shown } from "../scene";
import { sunWay } from "../sunBox";
import { stormUniforms } from "./atmosphere";
import { birth } from "./birth";
import { fire, fireLook } from "./fire";
import { storms } from "./storms";

/** What is left of the day where the storm burns, by its color. */
const dim = [0.23, 0.135, 0.082] as const;
/** How much of the day is gone for who stands `far` metres from the fire, 0 to 1; it dims the sky that they see too. */
function seeDusk(far: number) {
    const lost = Math.max(fire.heat.value, birth.hush * 0.6) * (0.6 + 0.4 * Math.min(1, Math.max(0, (420 - far) / 300)));
    stormUniforms.dusk.value.set(1 + (dim[0] - 1) * lost, 1 + (dim[1] - 1) * lost, 1 + (dim[2] - 1) * lost);
    stormUniforms.sunColor.value.setRGB(1, 0.68, 0.3).multiplyScalar(1 - 0.6 * lost);
    return lost;
}

/** The day's light, the fire's, and the open sky's in the day and in its smoke. The fire's is far paler than its flames: the
 *  film's curve makes any redder one a flat red on the soil, and no paint shows under it. */
const [day, blaze, open, smoke] = [new Color("#ffcb90"), new Color("#ffb274"), new Color("#8a9ed0"), new Color("#b0a8a4")];
/** The day goes brown round a storm that burns, and the light that throws the shadows is the fire's for a truck near it:
 *  one more light would cost every picture of every round. Gives back how much of the sky's light is left. */
export function stepDaylight(sun: DirectionalLight, sky: HemisphereLight, middle: Vector3) {
    sunWay.copy(stormUniforms.sun.value);
    const storm = shown.storms[fire.own];
    const [x, z] = storm && (fire.heat.value > 0 || birth.hush > 0) ? [storm.x - middle.x, storm.z - middle.z] : [1e4, 0];
    const far = Math.hypot(x, z);
    const lost = seeDusk(far);
    const near = Math.min(1, Math.max(0, (230 - far) / 130)) * fire.heat.value;
    if (near > 0) {
        const high = Math.max(13, far * 0.17);
        const long = Math.hypot(far, high);
        sunWay.multiplyScalar(1 - near);
        sunWay.x += (x / long) * near;
        sunWay.y += (high / long) * near;
        sunWay.z += (z / long) * near;
        sunWay.normalize();
    }
    sun.color.lerpColors(day, blaze, near);
    sun.intensity = 4.6 * (1 - 0.8 * lost) * (1 - near) + (near * 9 * fireLook.y) / (1 + (far / 60) ** 2);
    sky.color.lerpColors(open, smoke, lost);
    //  On the last picture the fire draws the edges of the first three, and the sky fills less.
    if (winnerStage.isUp) sun.intensity *= 2.4;
    return (1 - 0.45 * lost) * (winnerStage.isUp ? 0.6 : 1);
}

//  Light that is not the sun's: a sheet of lightning inside the cloud every
//  few seconds, one as two storms become one, and the blue-green arc of a power pole as it goes down.

const roll = (at: number) => {
    const value = Math.sin(at * 127.1 + 11.7) * 43758.5453;
    return value - Math.floor(value);
};
/** Seconds in which at most one sheet goes. */
const slot = 4.2;
/** A stutter: how bright so long after it began. */
const flicker = (age: number) =>
    age < 0 || age > 0.75
        ? 0
        : Math.max(
              Math.exp(-age * 22),
              age > 0.09 ? 0.75 * Math.exp(-(age - 0.09) * 15) : 0,
              age > 0.27 ? Math.exp(-(age - 0.27) * 8) : 0,
          );

export const arc = new PointLight("#dbe9ff", 0, 40, 1.8);
let arcAge = 9;

/** A pole went down at this place. */
export function strikeArc(x: number, y: number, z: number) {
    arc.position.set(x, y, z);
    arcAge = 0;
}

export function stepLightning(sky: HemisphereLight, skyLight: number) {
    //  The same sheet on every page: from the round's own clock.
    const now = Math.max(0, shown.stormClock);
    const turn = Math.floor(now / slot);
    const key = shown.seed + turn * 17.3;
    //  None in a round's first seconds: the first picture after Go is the storm's own dark.
    const goes = turn > 0 && roll(key) < 0.62;
    const begins = turn * slot + roll(key + 3) * (slot - 0.8);
    const sheet = goes ? flicker(now - begins) * (0.55 + roll(key + 5) * 0.6) : 0;
    //  Two storms that become one light up from within, whatever sheet was due.
    //  The last two do not flicker, and no sheet goes beside what begins in them (birth.ts): the cloud stays cold until the light has climbed.
    const isBorn = storms.isBurning && birth.glow < 1;
    const joining = isBorn ? 0 : flicker(shown.news.joinedAge ?? Infinity) * 0.1;
    //  While it burns the cloud lights up faint and warm: cold light would look like another day.
    const warm = fire.heat.value;
    const light = isBorn ? joining : Math.max(sheet, joining) * (1 - 0.6 * warm);
    const angle = roll(key + 7) * Math.PI * 2;
    const far = isBorn || joining > sheet ? 0 : 40 + roll(key + 9) * 260;
    stormUniforms.flash.value.set(shown.storm.x + Math.cos(angle) * far, shown.storm.z + Math.sin(angle) * far, light * 2.6, isBorn ? 1 : warm);
    sky.intensity = skyLight + light * 2.2;
    arcAge += shown.delta;
    //  The same light is the fire's while the storm burns: one more would cost every picture of every round.
    const isFire = storms.isBurning;
    arc.color.set(isFire ? "#ffa85e" : "#dbe9ff");
    arc.distance = isFire ? Math.max(20, birth.reach) : 40;
    arc.decay = isFire ? 1.45 : 1.8;
    if (isFire) {
        const { x, z } = shown.storms[fire.own]!;
        const now = shown.clock;
        arc.position.set(x + Math.sin(now * 7.3), 11 + Math.sin(now * 11.9), z + Math.cos(now * 5.7));
        arc.intensity = (warm * 1000 + birth.pulse * 2400) * fireLook.y * (0.86 + 0.09 * Math.sin(now * 9.1) + 0.05 * Math.sin(now * 23.7));
    } else arc.intensity = arcAge < 0.7 ? 620 * flicker(arcAge) * (0.7 + 0.3 * Math.sin(arcAge * 190)) : 0;
    //  As a match is decided it is at the winner's truck, gold, for everybody who sees that truck.
    const winner = finish.age >= 0 ? shown.cars.find(({ seat }) => seat === finish.winner) : undefined;
    if (winner) {
        const { x, y, z } = winner.position;
        arc.position.set(x, y + 3.4, z);
        arc.color.set("#ffc13d");
        //  A ring of a few metres: farther out it would turn the whole field yellow.
        arc.distance = 9;
        arc.decay = 2;
        arc.intensity = 200 + 1300 * Math.exp(-finish.age * 3.5);
    }
    //  On the last picture it lights the first three from the eye's side, against a storm that burns behind: they are dark
    //  shapes before it until a flash shows them.
    if (winnerStage.isUp) {
        const { x, y, z } = winnerStage.light;
        arc.position.set(x, y, z);
        arc.color.set("#ffd3a0");
        arc.distance = 34;
        arc.decay = 2;
        const lit = Math.min(1, Math.max(0, (winnerStage.age - flashesAt) / 0.5));
        arc.intensity = 20 + 290 * lit + 1700 * flicker(winnerStage.age - flashesAt);
    }
}

//  Dev only: a tool holds the flash lit to take its still.
if (import.meta.env?.DEV && typeof window !== "undefined") Object.assign(window, { lightDev: { flash: stormUniforms.flash.value, storm: stormUniforms } });
