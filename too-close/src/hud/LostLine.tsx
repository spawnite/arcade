import { RoomStatus, useLoading, useRoom, useWorld, type World } from "@spawnite/engine";
import { useFrame } from "@react-three/fiber";
import { useEffect, useRef, useState } from "react";
import { StandingTrait, standings } from "../round/roundRecord";
import { noLine, stepLine } from "./hearRoom";
import "./lostLine.css";

/** Every truck's way to its tornado, which the room alone writes. */
const readWord = (world: World) => world.query(standings).reduce((sum, car) => sum + car.get(StandingTrait)!.distance, 0);

/** Says that the room is not heard, until it is, or until the engine gives the line up: then the site says so. */
export function LostLine() {
    const world = useWorld();
    const [isLost, setLost] = useState(false);
    const line = useRef(noLine);
    const last = useRef({ at: performance.now(), word: 0 });
    //  A hidden page draws nothing, and so may one whose graphics card is gone: what ends the line there comes without a picture.
    useEffect(() => {
        const end = () => {
            line.current = noLine;
            setLost(false);
        };
        document.addEventListener("visibilitychange", end);
        const leave = useRoom.subscribe(({ status }) => {
            if (status !== RoomStatus.Joined && line.current !== noLine) end();
        });
        return () => {
            document.removeEventListener("visibilitychange", end);
            leave();
        };
    }, []);
    useFrame(() => {
        const now = performance.now();
        const seconds = (now - last.current.at) / 1000;
        last.current.at = now;
        const { status, bytesPerSecond } = useRoom.getState();
        const isWatched = status === RoomStatus.Joined && !useLoading.getState().covered && document.visibilityState === "visible";
        const was = line.current.isLost;
        line.current = stepLine(line.current, { seconds, isWatched, isEmpty: bytesPerSecond === 0 });
        if (line.current.isLost) {
            const word = readWord(world);
            //  The count of bytes comes once a second: the word itself is quicker.
            if (was && word !== last.current.word) line.current = { ...noLine, stood: line.current.stood };
            last.current.word = word;
        }
        if (line.current.isLost !== was) setLost(line.current.isLost);
    });
    return isLost ? (
        <div className="lost-line" role="status">
            Connection lost. Waiting for it to come back
        </div>
    ) : null;
}
