import { useEffect, useLayoutEffect, useRef } from "react";
import { type Camera, Vector3 } from "three";
import { footing, lineZ, isAskCornered, readAcross, readNameHigh, readOpen, readPlaceAt, readRoof, readShape, readWheels, type Shape } from "../views/lineUp";
import { shown } from "../views/scene";
import { readHeight } from "../world/land";
import { EmptyPlace } from "./Lobby";

const at = new Vector3();
/** Runs in every picture the page shows, for as long as it is mounted. */
function useEachPicture(run: (seconds: number) => void) {
    const latest = useRef(run);
    latest.current = run;
    useEffect(() => {
        let was = 0;
        let id = requestAnimationFrame(function tick(now) {
            latest.current(was ? Math.min(0.1, (now - was) / 1000) : 0);
            was = now;
            id = requestAnimationFrame(tick);
        });
        return () => cancelAnimationFrame(id);
    }, []);
}

/** Lays a place over the picture where a truck would stand, as wide as the near end of it, and beside mine as far from
 *  the middle of it on either side. In a further row trucks stand before it, and it only asks where the name would be. */
export function putPlace(box: HTMLElement, place: number, shape: Shape, people: number, camera: Camera) {
    const { x, z } = readPlaceAt(place, shape);
    const mine = readAcross(camera, 0);
    const { near, wide } = readAcross(camera, x, z);
    const px = (wide / 2) * innerWidth;
    const isCorner = isAskCornered(px, people, shape, innerHeight);
    const isFar = z < lineZ - 1 || isCorner;
    const foot = at.set(x, readHeight(x, z) + (isFar ? readNameHigh(people, shape, z) : 0), z + (isFar ? 1.5 : 2.2)).project(camera).y;
    box.style.setProperty("--box", `${px.toFixed(1)}px`);
    box.classList.toggle("is-far", isFar);
    box.classList.toggle("is-corner", isCorner);
    box.classList.toggle("is-small", !isFar && px < 90);
    const middle = ((near + mine.middle - mine.near) / 2 + 0.5) * innerWidth;
    //  The words are wider than the truck they stand for: whole on the page, and upright at its edge, clear of the names.
    const wing = isFar ? box.offsetWidth / 2 + 8 : 0;
    const isAtEdge = isFar && shape === "up" && x !== 0;
    const left = isAtEdge ? (x > 0 ? innerWidth - wing : wing) : Math.max(wing, Math.min(innerWidth - wing, middle));
    box.style.setProperty("--middle", `${left.toFixed(1)}px`);
    box.style.setProperty("--foot", `${(((1 - foot) / 2) * innerHeight - (isFar ? 2 : 0)).toFixed(1)}px`);
}

/** The one empty place on the road, as large as the truck that will stand there. It asks for a friend. */
export function FriendPlace({ onPress }: { onPress(): void }) {
    const box = useRef<HTMLDivElement>(null);
    const put = () => {
        const { camera } = footing;
        if (!camera || !box.current) return;
        const people = Math.max(1, shown.cars.length);
        const open = readOpen(people);
        box.current.style.display = open === undefined ? "none" : "";
        if (open !== undefined) putPlace(box.current, open, readShape(), people, camera);
    };
    //  In its place before it is first drawn: the page can show it a picture before the first of these.
    useLayoutEffect(put, []);
    useEachPicture(put);
    return (
        <div className="lob-place" ref={box}>
            <EmptyPlace onPress={onPress} />
        </div>
    );
}

/** Tells the camera where the title ends and how high the menu is, so the trucks stand on that: on the block low on the right, or upright on the bar
 *  under my truck. */
export function Footing() {
    const mark = useRef<HTMLSpanElement>(null);
    const isSet = useRef(false);
    useEachPicture((seconds) => {
        const lobby = mark.current?.nextElementSibling;
        //  The two modes open over the picture for a moment, and nothing makes room for them.
        const block = (lobby?.querySelector(".lob-modes > :last-child") ?? lobby?.querySelector(".lob-block"))?.getBoundingClientRect();
        if (!block?.height) return;
        const shape = readShape();
        const bar = shape === "up" ? lobby?.querySelector(".truck-bar")?.getBoundingClientRect() : undefined;
        const wheels = readWheels(bar?.top ?? block.top, innerHeight, shape);
        const roof = readRoof(lobby?.querySelector(".lob-logo, .lob-title")?.getBoundingClientRect() ?? { right: 0, bottom: 0 }, innerWidth, innerHeight, shape, shown.cars.length);
        (lobby as HTMLElement).style.setProperty("--block", `${block.top.toFixed(0)}px`);
        const share = isSet.current ? Math.min(1, seconds * 8) : 1;
        footing.wheels += (wheels - footing.wheels) * share;
        footing.roof += (roof - footing.roof) * share;
        isSet.current = true;
    });
    return <span ref={mark} hidden />;
}
