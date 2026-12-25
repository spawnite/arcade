import "@spawnite/ui/brand-face.css";
import { useFrame } from "@react-three/fiber";
import { Hud, readGameSeconds, readInput, useCapturedCursor, useFullscreen, useWorld, useWorldRead, type World } from "@spawnite/engine";
import { useCallback, useEffect, useRef } from "react";
import type { PerspectiveCamera } from "three";
import { readLocalCar } from "../car/car";
import { driving } from "../car/inputs";
import { isInLobby } from "../round/entry";
import { findRound, isMatchOn, Line, readMyStanding, RoundPhase, readRound } from "../round/roundRecord";
import { Moment } from "../views/camera/moment";
import { readIsHeld, readMoment } from "../views/camera/watch";
import { drawing } from "../views/level";
import { shown } from "../views/scene";
import { AfterRound } from "./AfterRound";
import { buildHud } from "./chaseHud";
import { AskRoyale } from "./AskRoyale";
import { AskSecond } from "./AskSecond";
import { holdAnimations } from "./gameClock";
import { stepFirstNames } from "./firstNames";
import { makeMatchReader } from "./match";
import { KeepArrival } from "./KeepArrival";
import { KeepAwake } from "./KeepAwake";
import { LostLine } from "./LostLine";
import { KeepTruck } from "./KeepTruck";
import { Dust } from "./Dust";
import { Finish } from "./Finish";
import { readIsEnding } from "./ownEnd";
import { OutCard } from "./OutCard";
import { SayBought } from "./SayBought";
import { SayGoodbye } from "./SayGoodbye";
import { SayOpening } from "./SayOpening";
import { SayPhone } from "./SayPhone";
import { SayTrip } from "./SayTrip";
import { keepMouse, takeMouse } from "./keepMouse";
import { keepSettled } from "./settled";
import { PageShows } from "./PageShows";
import { Speaking } from "./Speaking";
import { StartLine } from "./StartLine";
import { Thumbs } from "./Thumbs";
import { HoldWide } from "./HoldWide";
import { WaitLine } from "./WaitLine";
import { useIsTouch } from "./byFinger";

/** From the count to the storm's end. */
function readIsDriving(world: World) {
    const round = readRound(findRound(world));
    return !!round && round.line === Line.Off && round.phase !== RoundPhase.Over;
}

/** While driving nothing on the screen is for the mouse, but for one who is out: the next match has its button there. */
const readIsCaptured = (world: World) => readIsDriving(world) && !isInLobby(world) && !(isMatchOn(readRound(findRound(world))) && readMyStanding(world)?.isOut);

/** Whether the picture is of my own truck, and I look at that and not at the lobby. */
const readIsMine = (world: World) => readMoment() === Moment.None && !shown.isLined && !isInLobby(world);

/** Whether this page's driver steers or drives now. */
function readIsSteered(world: World) {
    const car = readLocalCar(world);
    return !!car && (readInput(car, driving.inputs.throttle) !== 0 || readInput(car, driving.inputs.steer) !== 0);
}

/** Whether this page's driver holds the slide. */
function readIsSliding(world: World) {
    const car = readLocalCar(world);
    return !!car && readInput(car, driving.inputs.drift);
}

/** The interface over the picture, stepped after the frame's cars and
 *  camera stand. */
export function ChaseHud() {
    const hud = useRef<ReturnType<typeof buildHud>>(undefined);
    //  The host mounts later than this component, so its ref builds the HUD.
    const host = useCallback((element: HTMLDivElement | null) => {
        hud.current?.dispose();
        hud.current = element ? buildHud(element) : undefined;
    }, []);
    const isTouch = useIsTouch();
    //  Space sounds the horn on the line, and would press again a button the
    //  mouse has pressed. One reached by Tab keeps its focus.
    useEffect(() => {
        const letGo = ({ detail }: MouseEvent) => {
            if (detail > 0 && document.activeElement instanceof HTMLButtonElement) document.activeElement.blur();
        };
        window.addEventListener("click", letGo);
        return () => window.removeEventListener("click", letGo);
    }, []);
    const world = useWorld();
    const isDriving = useWorldRead(readIsDriving);
    const isMine = useWorldRead(readIsMine);
    const isEnding = useWorldRead(readIsEnding);
    const isGone = useWorldRead(isInLobby);
    //  The mouse stays in the window, unseen. By finger there is none, and one held is the engine's to let go, with no menu.
    const isCaptured = useWorldRead(readIsCaptured);
    useCapturedCursor(isCaptured && !isTouch);
    useEffect(() => (isCaptured && !isTouch ? takeMouse(() => readIsCaptured(world)) : undefined), [isCaptured, isTouch, world]);
    const screenNow = useFullscreen();
    const screen = useRef(screenNow);
    screen.current = screenNow;
    useEffect(() => keepMouse(() => readIsCaptured(world), () => screen.current), [world]);
    const readMatch = useRef(makeMatchReader());
    const passed = useRef(0);
    useFrame(({ camera }) => {
        passed.current += shown.delta;
        //  Each step lays the page out again, so a phone at full speed takes every second one.
        if (drawing.isBare && passed.current > 0 && passed.current < 0.022) return;
        //  Who chose the lobby while friends play on sees nothing of the match over it.
        if (isInLobby(world)) return;
        //  The words change with the picture, behind the dust.
        if (readIsHeld()) return;
        const round = readRound(findRound(world));
        //  My place on the board is mine too once my truck has left the match.
        const seat = (round?.phase === RoundPhase.Over ? readMyStanding(world) : shown.mine)?.seat ?? -1;
        const match = readMatch.current(world, round, seat, shown.clock);
        keepSettled(seat, match);
        hud.current?.step(camera as PerspectiveCamera, round, isTouch, passed.current, !isTouch && readIsSteered(world), match, readIsSliding(world));
        passed.current = 0;
        stepFirstNames(camera as PerspectiveCamera);
        holdAnimations(readGameSeconds(world));
    });
    return (
        <Hud>
            <KeepTruck />
            <KeepArrival />
            <SayGoodbye />
            <SayPhone />
            <SayTrip />
            <SayOpening />
            <PageShows />
            {import.meta.env.VITE_ASKS && <AskSecond />}
            {import.meta.env.VITE_ASKS && <AskRoyale />}
            <Speaking />
            {/* The mouse goes through to the picture, which hides and holds it. */}
            <div ref={host} style={{ position: "absolute", inset: 0, pointerEvents: "none", opacity: isGone ? 0 : 1 }} />
            <WaitLine isTouch={isTouch} />
            <StartLine isTouch={isTouch} />
            <SayBought />
            <AfterRound isTouch={isTouch} />
            {/* What becomes of me is read on the dust too. */}
            <Dust />
            <Finish isTouch={isTouch} />
            <OutCard isTouch={isTouch} />
            <Thumbs isTouch={isTouch} isDriving={isDriving && isMine} isEnding={isEnding} />
            <KeepAwake isDriving={isTouch && isDriving} />
            <HoldWide isTouch={isTouch} />
            <LostLine />
        </Hud>
    );
}
