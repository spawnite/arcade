import { funnelMark } from "./roundMap";
import { make, setClass, setData, setStyle, setText } from "./write";

//  My tornado's mark in the picture: a small pin in my own truck's paint on the storm itself, and at the edge an arrow
//  of the same paint while it is out of the picture. What is not mine has a few quiet words.

const inPaint = (shape: string) =>
    `<svg viewBox="-4 -4 40 52"><path d="${shape}" fill="#0c0e0e" stroke="#0c0e0e" stroke-width="7" stroke-linejoin="round"/><path d="${shape}" fill="var(--paint)" stroke="#f3ead9" stroke-width="3.6" stroke-linejoin="round"/></svg>`;
const pinMark = inPaint("M16 43 C13 33 3 27 3 16 A13 13 0 0 1 29 16 C29 27 19 33 16 43Z");
const arrowMark = inPaint("M16 6 L29 38 L16 31 L3 38Z");

function readLight(paint: string) {
    const [r, g, b] = [1, 3, 5].map((at) => parseInt(paint.slice(at, at + 2), 16)) as [number, number, number];
    return r * 0.3 + g * 0.59 + b * 0.11;
}
/** Whether dark letters read better on a paint than light ones. */
export const isPale = (paint: string) => readLight(paint) > 120;
/** Whether a plate in that paint would sink into the storm behind it. */
export const isDark = (paint: string) => readLight(paint) < 72;

export interface Told {
    isMine: boolean;
    words: string;
    /** My metres to it, or nothing. */
    far: string;
    paint: string;
    side: string;
}

/** The mark of one storm: my pin where it is mine, with my metres to it and its name while that is told, a few quiet words where it is not. */
export function makeFlag(into: HTMLElement) {
    const root = make("chase-flag", into);
    const way = make("chase-flag-way", root);
    const pin = make("chase-flag-pin", root);
    pin.innerHTML = pinMark + arrowMark;
    const plate = make("chase-flag-plate", root);
    make("chase-flag-funnel", plate).innerHTML = funnelMark;
    const name = make("chase-flag-name", plate);
    const metres = make("chase-flag-far", plate);
    const box = { half: 0, tall: 0 };
    return {
        root,
        way,
        pin,
        box,
        readBox: () => root.offsetWidth > 0 && Object.assign(box, { half: root.offsetWidth / 2, tall: root.offsetHeight }),
        step({ isMine, words, far, paint, side }: Told) {
            setClass(root, "is-mine", isMine);
            setStyle(root, "--paint", isMine ? paint : "transparent");
            setData(root, "side", side);
            if (side !== "in") setData(root, "beside", "");
            setText(name, words);
            setText(metres, far);
        },
    };
}

/** Over the board: the same mark, and the round whose points these are. */
export function makeBoardHead(board: HTMLElement) {
    const root = make("chase-head", board);
    make("chase-head-funnel", root).innerHTML = funnelMark;
    const name = make("chase-head-name", root);
    const round = make("chase-head-round", root);
    return {
        step(words: { name: string; round: string; isDouble: boolean } | undefined, paint: string) {
            setStyle(root, "display", words ? "" : "none");
            if (!words) return;
            setStyle(root, "--paint", paint);
            setText(name, words.name);
            setText(round, words.round);
            setClass(root, "is-double", words.isDouble);
        },
    };
}
