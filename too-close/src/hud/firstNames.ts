import { type PerspectiveCamera, Vector3 } from "three";
import { shown } from "../views/scene";
import { winnerStage } from "../views/camera/winner";

/** The words over each of the first trucks on the page, by its seat. */
const words = new Map<number, HTMLElement>();
export const keepWords = (seat: number) => (element: HTMLElement | null) => {
    if (element) words.set(seat, element);
    return () => void words.delete(seat);
};

/** Metres over the ground that the words stand: over a truck with its load. */
const over = 2.75;
const place = new Vector3();
const readAcross = (camera: PerspectiveCamera, seat: number) => {
    const stand = winnerStage.stands.get(seat);
    const truck = shown.cars.find((car) => car.seat === seat);
    if (!stand || !truck) return undefined;
    place.set(stand.x, truck.position.y + over, stand.z).project(camera);
    return { left: (place.x + 1) / 2, top: (1 - place.y) / 2 };
};

/** Puts them over their trucks, once a picture. Each has half the way to the next one, and what is left to the picture's edge. */
export function stepFirstNames(camera: PerspectiveCamera) {
    if (words.size === 0) return;
    const at = new Map([...words.keys()].map((seat) => [seat, readAcross(camera, seat)]));
    for (const [seat, element] of words) {
        const own = at.get(seat);
        element.classList.toggle("is-in", !!own);
        if (!own) continue;
        const near = Math.min(...[...at].map(([other, each]) => (other !== seat && each ? Math.abs(each.left - own.left) : 1)));
        const wide = Math.min(near * 0.96, 1.96 * Math.min(own.left, 1 - own.left));
        Object.assign(element.style, { left: `${(own.left * 100).toFixed(2)}%`, top: `${(own.top * 100).toFixed(2)}%`, width: `${(Math.max(0.05, wide) * 100).toFixed(2)}%` });
    }
}
