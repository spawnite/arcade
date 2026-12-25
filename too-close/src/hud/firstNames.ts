import { type PerspectiveCamera, Vector3 } from "three";
import { shown } from "../views/scene";
import { listedAt, namedAt, winnerStage } from "../views/camera/winner";

/** The words over each of the first trucks on the page, by its seat. */
const words = new Map<number, HTMLElement>();
export const keepWords = (seat: number) => (element: HTMLElement | null) => {
    if (element) words.set(seat, element);
    return () => void words.delete(seat);
};

/** The match's list beside them. */
let list: HTMLElement | null = null;
export const keepList = (element: HTMLElement | null) => {
    list = element;
    return () => void (list = null);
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

/** How wide each name is, in heights of its letters, as it was measured last. */
const wides = new WeakMap<Element, { of: string | null; wide: number }>();
function readWide(name: Element) {
    const known = wides.get(name);
    if (known && known.of === name.textContent) return known.wide;
    const wide = (name.scrollWidth + 1) / (parseFloat(getComputedStyle(name).fontSize) || 1);
    wides.set(name, { of: name.textContent, wide });
    return wide;
}

/** Puts them over their trucks, once a picture, and tells each at its second of the picture's own time, the list last: a page that
 *  draws slowly tells them late, and the leap and the sounds with them. Each has half the way to the next one, and what is left to the picture's edge. */
export function stepFirstNames(camera: PerspectiveCamera) {
    const { age, isUp, stands } = winnerStage;
    //  With no winner's truck there is no line-up to wait for.
    list?.classList.toggle("is-told", !isUp || age >= listedAt);
    if (words.size === 0) return;
    const seats = [...stands.keys()];
    const at = new Map([...words.keys()].map((seat) => [seat, readAcross(camera, seat)]));
    for (const [seat, element] of words) {
        const own = at.get(seat);
        element.classList.toggle("is-in", !!own);
        element.classList.toggle("is-told", age >= (namedAt[seats.indexOf(seat) + 1] ?? Infinity));
        if (!own) continue;
        const near = Math.min(...[...at].map(([other, each]) => (other !== seat && each ? Math.abs(each.left - own.left) : 1)));
        const wide = Math.max(0.05, Math.min(near * 0.96, 1.96 * Math.min(own.left, 1 - own.left)));
        Object.assign(element.style, { left: `${(own.left * 100).toFixed(2)}%`, top: `${(own.top * 100).toFixed(2)}%`, width: `${(wide * 100).toFixed(2)}%` });
        const name = element.querySelector("b");
        name?.style.setProperty("--fits", `${((wide * innerWidth) / readWide(name)).toFixed(1)}px`);
    }
}
