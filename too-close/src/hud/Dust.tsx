import { useFrame } from "@react-three/fiber";
import { useWorld } from "@spawnite/engine";
import { useCallback, useRef } from "react";
import { isInLobby } from "../round/entry";
import { readDust, readMoment } from "../views/camera/watch";
import "./moments.css";

const wide = 256;
const high = 128;

/** A wall of dust, whole in its middle third and torn at both ends: made once, laid across the picture and pushed over it. */
function paintDust(canvas: HTMLCanvasElement) {
    canvas.width = wide;
    canvas.height = high;
    const draw = canvas.getContext("2d");
    if (!draw) return;
    const image = draw.createImageData(wide, high);
    const lattice = Array.from({ length: 4096 }, (_, index) => Math.abs(Math.sin(index * 91.7 + 13.1) * 43758.5) % 1);
    const at = (x: number, y: number) => lattice[(((y & 63) << 6) | (x & 63)) >>> 0]!;
    const noise = (x: number, y: number) => {
        const [left, top] = [Math.floor(x), Math.floor(y)];
        const [u, v] = [x - left, y - top].map((each) => each * each * (3 - 2 * each)) as [number, number];
        const upper = at(left, top) + (at(left + 1, top) - at(left, top)) * u;
        const lower = at(left, top + 1) + (at(left + 1, top + 1) - at(left, top + 1)) * u;
        return upper + (lower - upper) * v;
    };
    for (let y = 0; y < high; y++)
        for (let x = 0; x < wide; x++) {
            const billow = noise(x / 9, y / 16) * 0.6 + noise(x / 4 + 7, y / 7 + 3) * 0.28 + noise(x / 2, y / 3.5 + 9) * 0.12;
            const fromEnd = Math.min(x, wide - 1 - x) / (wide / 3);
            const light = 0.55 + billow * 0.75;
            const pixel = (y * wide + x) * 4;
            image.data[pixel] = 84 * light;
            image.data[pixel + 1] = 72 * light;
            image.data[pixel + 2] = 59 * light;
            image.data[pixel + 3] = 255 * Math.min(1, Math.max(0, (fromEnd - billow * 0.62) / 0.3));
        }
    draw.putImageData(image, 0, 0);
}

/** Over a cut from one place to another the storm's dust goes across the picture: nobody ever flies there. */
export function Dust() {
    const world = useWorld();
    const element = useRef<HTMLCanvasElement>(null);
    const mount = useCallback((canvas: HTMLCanvasElement | null) => {
        element.current = canvas;
        if (canvas) paintDust(canvas);
        return () => void delete document.documentElement.dataset["moment"];
    }, []);
    const isCalm = useRef(globalThis.matchMedia?.("(prefers-reduced-motion: reduce)"));
    const was = useRef("");
    //  After the scene's own (StormViews.tsx), which steps the dust in the same picture: before it, this would lag by one.
    useFrame(() => {
        const moment = readMoment();
        const root = document.documentElement;
        if ((root.dataset["moment"] ?? "") !== moment) moment ? (root.dataset["moment"] = moment) : delete root.dataset["moment"];
        const canvas = element.current;
        if (!canvas) return;
        const { cover: now, isLeaving, isUnder } = readDust();
        canvas.classList.toggle("is-under", isUnder);
        //  Who looks at the lobby has no part in the match behind it.
        const cover = isInLobby(world) ? 0 : now;
        //  Three pictures wide with its whole third in the middle, so at 0 it covers all of it.
        const at = cover === 0 ? "none" : isCalm.current?.matches ? `0 ${cover}` : `${((1 - cover) * (isLeaving ? 200 : -200)) / 3}% 1`;
        if (at === was.current) return;
        was.current = at;
        const [shift = "", opacity = "0"] = at.split(" ");
        canvas.style.opacity = at === "none" ? "0" : opacity;
        canvas.style.transform = at === "none" ? "translateX(-100%)" : `translateX(${shift})`;
    });
    return <canvas ref={mount} className="moment-dust" aria-hidden />;
}
