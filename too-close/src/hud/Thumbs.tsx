import { Joystick, readControlled, readGameSeconds, readLocalPlayer, setInput, Tap, TouchButtonLayout, TouchControls, useAction, useWorldRead, type World } from "@spawnite/engine";
import { useCallback, useEffect, useState, type CSSProperties } from "react";
import { CarTrait } from "../car/car";
import { CarMode, slam } from "../car/drive";
import { driving } from "../car/inputs";
import { findRound, RoundPhase, readRound } from "../round/roundRecord";
import { readSlamSide } from "../views/duel";
import { shown } from "../views/scene";
import { readPedal, tapInput, useHold } from "./byFinger";
import { keepSteered, readSteered } from "./keptSteer";
import "./thumbs.css";

const { boost, drift, horn, slamLeft, slamRight, steer, throttle } = driving.inputs;

const readMine = (world: World) => {
    const player = readLocalPlayer(world);
    return player ? readControlled(world, player, CarTrait)[0]?.get(CarTrait) : undefined;
};
const readIsUp = (world: World) => readMine(world)?.mode === CarMode.Lifted;
/** What boost is left, in twentieths, so the button is drawn again only as it shows. */
const readBoost = (world: World) => Math.round((readMine(world)?.boost ?? 1) * 20) / 20;
/** Seconds until the next slam, in tenths. */
const readSlamLeft = (world: World) => {
    const at = readMine(world)?.slamAt ?? -1;
    return at < 0 ? 0 : Math.max(0, Math.ceil((at + slam.cooldown - readGameSeconds(world)) * 10) / 10);
};
const readIsReady = (world: World) => readRound(findRound(world))?.phase === RoundPhase.Ready;

/** Whether the truck may drive by itself. Whoever saw the count drives off
 *  with the others. Whoever comes into a running storm is placed beside it at
 *  the first touch, as a keyboard's player is at the first key. */
function useIsUnderWay() {
    const isReady = useWorldRead(readIsReady);
    const [isUnderWay, setUnderWay] = useState(false);
    useEffect(() => {
        if (isUnderWay) return;
        const go = () => setUnderWay(true);
        if (isReady) return go();
        window.addEventListener("pointerdown", go);
        return () => window.removeEventListener("pointerdown", go);
    }, [isReady, isUnderWay]);
    return isUnderWay;
}

function Buttons() {
    const isUp = useWorldRead(readIsUp);
    const left = useWorldRead(readBoost);
    const rest = useWorldRead(readSlamLeft);
    useAction(driving.actions.slam, {
        onPress: () => {
            if (shown.mine) tapInput(readSlamSide(shown.mine, shown.cars) < 0 ? slamLeft : slamRight);
        },
    });
    const hold = useHold(horn);
    useAction(driving.actions.honk, { onPress: hold.press, onRelease: ({ canceled }) => hold.letGo(canceled) });
    return (
        <>
            <Tap input={boost} row>
                <span className="thumb-boost" style={{ "--left": left } as CSSProperties}>
                    Boost
                </span>
            </Tap>
            {/* In the wind there is only the boost. */}
            <Tap input={driving.actions.slam} row disabled={isUp || rest > 0} cooldown={{ seconds: slam.cooldown, remainingSeconds: rest }} />
            <Tap input={drift} row disabled={isUp} />
        </>
    );
}

/** The left thumb's stick, and the truck that drives by itself. */
function Stick({ isEnding }: { isEnding: boolean }) {
    const isUnderWay = useIsUnderWay();
    const [pedal, setPedal] = useState(1);
    //  The truck drives off by itself, so whoever never steered on this phone is told what the stick is for.
    const [isNew, setNew] = useState(() => !readSteered());
    useEffect(() => setInput(throttle, isUnderWay ? pedal : 0), [isUnderWay, pedal]);
    useEffect(
        () => () => {
            setInput(throttle, 0);
            setInput(steer, 0);
        },
        [],
    );
    const onSteer = useCallback((push: { x: number; y: number }) => {
        setInput(steer, push.x);
        setPedal(readPedal(push));
        if (Math.hypot(push.x, push.y) < 0.3) return;
        keepSteered();
        setNew(false);
    }, []);
    return <Joystick label="Steer" className={`thumb-stick${isEnding ? " is-ending" : isNew ? " is-new" : ""}`} onSteer={onSteer} />;
}

/** A phone's controls: the stick at the left thumb, and boost, slide, slam and
 *  the horn round the right one. On the start line there are none. After the match's last second the thumbs still drive,
 *  and nothing of it is seen: the picture is my place's then. */
export function Thumbs({ isTouch, isDriving, isEnding }: { isTouch: boolean; isDriving: boolean; isEnding: boolean }) {
    return (
        <>
            <TouchControls buttons={{ layout: TouchButtonLayout.Arc, primary: boost, className: `thumb-arc${isEnding ? " is-ending" : ""}`, hidden: !isDriving || !isTouch }} />
            {isTouch && isDriving ? (
                <>
                    <Stick isEnding={isEnding} />
                    <Buttons />
                </>
            ) : null}
        </>
    );
}
