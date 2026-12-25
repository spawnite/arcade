import { findEntityWorld, readGameSeconds, readInput, readTickIndex, readWorldTick } from "@spawnite/engine/core";
import { driving } from "../../car/inputs";
import { canDriveIn } from "../../round/roundRecord";
import { readHeight } from "../../world/land";
import { readUnder } from "../effects/soil";
import { hear, type ChaseNote } from "../events";
import { shown, type ShownCar } from "../scene";
import { sight } from "../sight";
import { stormUniforms } from "../storm/atmosphere";

// Store the column names once in code, not eight times per picture. Keep
// full precision, including the zero ages that trigger blows and landings.
export const columns = [
    "seat", "isMine", "yaw", "steer", "speed", "slide", "mode", "isTumbling", "isRolling",
    "isBoosting", "isDrifting", "boost", "slamAge", "slamSide", "shovedBy", "blowAge",
    "struckAge", "contactAge", "contactSeat", "contactSpeed", "contactSide", "wallAge", "wallSpeed", "isWall", "share",
    "distance", "landedAge", "above", "falling", "isComingDown", "paint", "honkedAt", "isHornHeld",
] as const satisfies readonly (keyof ShownCar)[];

function readCar(car: ShownCar) {
    const { position, velocity, rotation } = car;
    return [
        Number(car.entity), position.x, position.y, position.z, velocity.x, velocity.y, velocity.z,
        rotation.x, rotation.z, ...columns.map((key) => car[key]),
    ];
}

function readDriver(mine: ShownCar) {
    const { x, z } = mine.position;
    const { isPaved, green, wet } = readUnder(x, z);
    return {
        throttle: canDriveIn(shown.phase) ? readInput(mine.entity, driving.inputs.throttle) : 0,
        height: readHeight(x, z),
        ground: { isPaved, green, wet },
    };
}

export type Driver = ReturnType<typeof readDriver>;
type Note = ChaseNote & { clock: number };

function currentWorld() {
    const car = shown.mine ?? shown.cars[0];
    return car && findEntityWorld(car.entity);
}

function readPicture(notes: Note[], audio?: number) {
    const { frame, clock, delta, phase, stormClock, storm, cars, mine } = shown;
    const world = currentWorld();
    const right = sight.camera?.matrixWorld.elements;
    const { x, y, z } = stormUniforms.flash.value;
    return {
        frame, clock, delta, phase, stormClock, audio,
        step: world && readTickIndex(readWorldTick(world)),
        seconds: world ? readGameSeconds(world) : clock,
        storm: [storm.x, storm.z],
        news: shown.news.storms.length > 1 ? structuredClone(shown.news) : undefined,
        right: right && [right[0], right[2]],
        flash: [x, y, z],
        driver: mine && readDriver(mine),
        cars: cars.map(readCar),
        notes,
    };
}

export type Picture = ReturnType<typeof readPicture>;

/** The page may be stepping without a gesture or even without an audio
 * device. Record the inputs before the live mix checks its audio clock. */
export function recordHeldSound(sound?: { step(): void; dispose(): void }, context?: AudioContext) {
    const pictures: Picture[] = [];
    Object.assign(window, { heldSound: pictures });
    let notes: Note[] = [];
    const stop = hear((note) => {
        const world = currentWorld();
        notes.push({ ...note, prop: note.prop && { ...note.prop }, clock: world ? readGameSeconds(world) : shown.clock });
    });
    return {
        step() {
            // A held page keeps drawing as it waits for the next tick.
            // Retain any notes from those draws for the advancing picture.
            if (shown.delta > 0) {
                pictures.push(readPicture(notes, context?.currentTime));
                notes = [];
            }
            sound?.step();
        },
        dispose() {
            stop();
            sound?.dispose();
        },
    };
}
