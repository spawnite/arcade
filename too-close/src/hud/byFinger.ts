import { InputType, setInput, useCoarsePointer, usePreferredInput } from "@spawnite/engine";
import { useEffect, useMemo, useRef, useSyncExternalStore, type PointerEvent } from "react";
import type { driving } from "../car/inputs";

/** Pixels a mouse moves before it counts as used, as the engine has it. */
const mouseMoves = 16;

/** Hears whether a key or a mouse was used on `target` yet. */
export function makeFirstHand(target: Pick<Window, "addEventListener" | "removeEventListener">) {
    let [isUsed, moved] = [false, 0];
    const told = new Set<() => void>();
    const use = () => {
        isUsed = true;
        for (const type of heard) target.removeEventListener(type, hear, true);
        for (const tell of told) tell();
    };
    const hear = (event: Event) => {
        const { type, pointerType, movementX = 0, movementY = 0 } = event as globalThis.PointerEvent;
        //  A finger's press is the engine's to tell, and a tap makes no wheel and no key.
        if (type.startsWith("pointer") && pointerType === "touch") return;
        if (type === "pointermove" && (moved += Math.abs(movementX) + Math.abs(movementY)) < mouseMoves) return;
        use();
    };
    const heard = ["keydown", "pointerdown", "pointermove", "wheel"];
    for (const type of heard) target.addEventListener(type, hear, { capture: true, passive: true });
    return {
        readIsUsed: () => isUsed,
        /** What the engine told of a hand counts as well. */
        use: () => void (isUsed || use()),
        subscribe(tell: () => void) {
            told.add(tell);
            return () => void told.delete(tell);
        },
    };
}

//  From the page's first moment, so a key pressed as the game loads counts.
const firstHand = typeof window === "undefined" ? undefined : makeFirstHand(window);
const never = () => () => {};

/** Whether the player plays by finger: the thumbs' controls, and no word of a
 *  key. A keyboard or a gamepad on a tablet takes it back. Before the first
 *  press the main pointer tells: some phones claim a mouse that is not there,
 *  and the engine takes them for a computer until they are touched. */
export function useIsTouch() {
    const isCoarse = useCoarsePointer();
    const input = usePreferredInput();
    const isUsed = useSyncExternalStore(firstHand?.subscribe ?? never, firstHand?.readIsUsed ?? (() => true));
    useEffect(() => {
        if (input !== InputType.KeyboardAndMouse) firstHand?.use();
    }, [input]);
    return isCoarse && (input === InputType.Touch || (input === InputType.KeyboardAndMouse && !isUsed));
}

/** The pedal under a thumb: the truck drives by itself, and a stick pulled
 *  back, more down than across, brakes it and then backs it up. */
export const readPedal = ({ x, y }: { x: number; y: number }) => (y < -0.5 && -y > Math.abs(x) ? -1 : 1);

/** Milliseconds a tapped button is held: a few steps, on a slow phone too. */
export const tapHolds = 120;

type Input = typeof driving.inputs.horn;

/** A button of the car's held from code. A tap shorter than a few steps is
 *  held for those; a touch the browser took lets go at once. */
export function makeHold(set: (isDown: boolean, isCanceled: boolean) => void) {
    let pressedAt: number | undefined;
    let ending: ReturnType<typeof setTimeout> | undefined;
    const end = (isCanceled: boolean) => {
        clearTimeout(ending);
        ending = undefined;
        pressedAt = undefined;
        set(false, isCanceled);
    };
    return {
        press() {
            if (ending !== undefined) end(false);
            if (pressedAt !== undefined) return;
            pressedAt = Date.now();
            set(true, false);
        },
        letGo(isCanceled = false) {
            if (pressedAt === undefined) return;
            const left = pressedAt + tapHolds - Date.now();
            if (isCanceled || left <= 0) end(isCanceled);
            else ending ??= setTimeout(() => end(false), left);
        },
    };
}

/** `input` held by a finger: let go when what holds it is gone from the screen. */
export function useHold(input: Input) {
    const hold = useMemo(() => makeHold((isDown, isCanceled) => (isCanceled ? setInput(input, false, { canceled: true }) : setInput(input, isDown))), [input]);
    useEffect(() => () => hold.letGo(true), [hold]);
    return hold;
}

/** What a plain button takes to hold `input` while it is down. A key or a
 *  screen reader presses it as a tap. */
export function useHoldButton(input: Input) {
    const hold = useHold(input);
    const liftedAt = useRef(-Infinity);
    useEffect(() => {
        const lose = () => hold.letGo(true);
        window.addEventListener("blur", lose);
        document.addEventListener("visibilitychange", lose);
        return () => {
            window.removeEventListener("blur", lose);
            document.removeEventListener("visibilitychange", lose);
        };
    }, [hold]);
    const lift = (isCanceled: boolean) => {
        liftedAt.current = performance.now();
        hold.letGo(isCanceled);
    };
    return {
        around: {
            onPointerDown: ({ target, pointerId }: PointerEvent) => {
                hold.press();
                //  A finger is the button's until it lifts. A mouse is only when asked for.
                (target as Element).setPointerCapture(pointerId);
            },
            onPointerUp: () => lift(false),
            onPointerCancel: () => lift(true),
        },
        onPress: () => {
            //  The click that follows a finger's own press.
            if (performance.now() - liftedAt.current < 700) return;
            hold.press();
            hold.letGo();
        },
    };
}

/** Presses a button of the car's from code, as one tap of its key. */
export function tapInput(input: Input) {
    setInput(input, true);
    window.setTimeout(() => setInput(input, false), tapHolds);
}
