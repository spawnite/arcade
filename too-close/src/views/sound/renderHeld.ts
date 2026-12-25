// Entry point for tools/heldSound.mjs. Runs in an empty page with a private
// copy of the scene, never alongside a game or its event listeners.
import { PerspectiveCamera, Quaternion, Vector3 } from "three";
import { makeNews } from "../../storm/news";
import { emit } from "../events";
import { shown, type ShownCar } from "../scene";
import { sight } from "../sight";
import { stormUniforms } from "../storm/atmosphere";
import { ChaseSound } from "./chaseSound";
import { columns, type Picture } from "./heldSound";

function restoreScene() {
    const single = makeNews();
    const camera = new PerspectiveCamera();
    // Impacts follows each airborne car by object identity until touchdown.
    const cars = new Map<number, ShownCar>();
    return (picture: Picture) => {
        const { frame, clock, delta, phase, stormClock, storm, right, flash } = picture;
        Object.assign(shown, { frame, clock, delta, phase, stormClock });
        shown.news = picture.news ?? single;
        [shown.storm.x, shown.storm.z] = storm;
        sight.camera = right ? camera : undefined;
        if (right) [camera.matrixWorld.elements[0], camera.matrixWorld.elements[2]] = right;
        stormUniforms.flash.value.fromArray(flash);
        shown.cars.length = 0;
        shown.mine = undefined;
        for (const row of picture.cars) {
            const id = Number(row[0]);
            let car = cars.get(id);
            if (!car) {
                // Only the columns read by sound cross the page boundary.
                car = { position: new Vector3(), velocity: new Vector3(), rotation: new Quaternion() } as ShownCar;
                cars.set(id, car);
            }
            const [x, y, z, vx, vy, vz, qx, qz] = row.slice(1, 9).map(Number);
            car.position.set(x, y, z);
            car.velocity.set(vx, vy, vz);
            car.rotation.set(qx, 0, qz, 0);
            columns.forEach((key, index) => Reflect.set(car, key, row[index + 9]));
            shown.cars.push(car);
            if (car.isMine) shown.mine = car;
        }
        for (const note of picture.notes) emit(note);
    };
}

const rate = 48000;
const block = 128;

/** Run the live graph between pictures, including the lead-in before a cut.
 * Each pause is measured from sample zero. Rounding to a Web Audio block
 * never accumulates across frames, and the cut itself is sample exact. */
export async function renderHeld(pictures: Picture[], samples: number[], first: number, end: number) {
    const context = new OfflineAudioContext(2, end, rate);
    const sound = new ChaseSound(context.destination, true);
    await sound.mix.ready();
    const restore = restoreScene();
    let rendering: Promise<AudioBuffer> | undefined;
    let error = 0;
    for (const [index, picture] of pictures.entries()) {
        const sample = samples[index];
        const at = Math.round(sample / block) * block;
        if (at > context.currentTime * rate + 0.5 && at < end) {
            const stopped = context.suspend(at / rate);
            if (rendering) await context.resume();
            else rendering = context.startRendering();
            await stopped;
        }
        error = Math.max(error, Math.abs(Math.round(context.currentTime * rate) - sample));
        restore(picture);
        sound.step(picture.driver);
    }
    if (rendering) await context.resume();
    const rendered = await (rendering ?? context.startRendering());
    sound.dispose();

    const left = rendered.getChannelData(0);
    const right = rendered.getChannelData(1);
    const stereo = new Int16Array((end - first) * 2);
    for (let i = first; i < end; i++) {
        stereo[2 * (i - first)] = Math.round(left[i] * 32767);
        stereo[2 * (i - first) + 1] = Math.round(right[i] * 32767);
    }
    const bytes = new Uint8Array(stereo.buffer);
    let raw = "";
    for (let i = 0; i < bytes.length; i += 32768)
        raw += String.fromCharCode(...bytes.subarray(i, i + 32768));
    return { pcm: btoa(raw), error };
}
