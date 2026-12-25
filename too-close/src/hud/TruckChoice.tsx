import { Button, readControlled, readInput, readLocalPlayer, sendCommand, useProducts, useWorld, useWorldRead, type World } from "@spawnite/engine";
import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { chooseBody } from "../car/chooseBody";
import { driving } from "../car/inputs";
import { bodyItems, paintItems, readPaintItem, type Item } from "../car/items";
import { placeOf, readRowName, rowLength, shellAt } from "../car/row";
import { trucks } from "../car/trucks";
import { StandingTrait, standings } from "../round/roundRecord";
import { keepItem, readKeptTruck } from "./keptTruck";
import { OfferBought } from "./SayBought";
import "./truckChoice.css";

const findMyCar = (world: World) => {
    const player = readLocalPlayer(world);
    return player ? readControlled(world, player, StandingTrait)[0] : undefined;
};

/** What this page's truck wears, and who has each other paint. */
function readTruck(world: World) {
    const car = findMyCar(world);
    const mine = car?.get(StandingTrait);
    if (!mine) return null;
    const wearers = paintItems.map(() => "");
    for (const each of world.query(standings)) {
        const { paint, name, isPerson } = each.get(StandingTrait)!;
        if (each !== car && isPerson) wearers[paint] = name || "somebody";
    }
    return { body: placeOf(mine), paint: mine.paint, wearers };
}

const readSteer = (world: World) => {
    const car = findMyCar(world);
    return car ? Math.sign(Math.round(readInput(car, driving.inputs.steer))) : 0;
};
const readSlam = (world: World) => {
    const car = findMyCar(world);
    return car ? Number(readInput(car, driving.inputs.slamRight)) - Number(readInput(car, driving.inputs.slamLeft)) : 0;
};

/** Calls `turn` once for each press of an axis: 1 or -1. */
function usePresses(way: number, turn: (way: number) => void) {
    const was = useRef(way);
    const latest = useRef(turn);
    latest.current = turn;
    useEffect(() => {
        if (way !== was.current && way !== 0) latest.current(way);
        was.current = way;
    }, [way]);
}

/** The next place that way which is free, or the same one where none is. */
export function findNext(from: number, way: number, count: number, isFree: (index: number) => boolean) {
    for (let far = 1; far < count; far++) {
        const index = (((from + way * far) % count) + count) % count;
        if (isFree(index)) return index;
    }
    return from;
}

/** The two choices as one player makes them. The room decides, and what it takes is kept for the next time. */
function useTruck() {
    const world = useWorld();
    //  What was asked for last, for a second press before the first is answered.
    const asked = useRef<Partial<Record<Item["kind"], number>>>({});
    const { owns } = useProducts();
    //  The shop's trucks are in the row for whoever owns them.
    const isTheirs = (place: number) => {
        const shell = shellAt(place);
        return !shell || owns(shell);
    };
    const latest = useRef(isTheirs);
    latest.current = isTheirs;
    const ask = useCallback(
        async (kind: Item["kind"], index: number) => {
            asked.current[kind] = index;
            const status = await (kind === "paint" ? sendCommand(world, trucks.commands.choosePaint, { paint: index }).then((said) => said.status) : chooseBody(world, index));
            if (asked.current[kind] === index) delete asked.current[kind];
            //  A truck of the shop is kept by the platform.
            const item = (kind === "paint" ? paintItems : bodyItems)[index];
            if (status === "accepted" && item) keepItem(item);
        },
        [world],
    );
    const step = useCallback(
        (kind: Item["kind"], way: number) => {
            const truck = readTruck(world);
            if (!truck) return;
            const from = asked.current[kind] ?? truck[kind];
            const count = kind === "paint" ? paintItems.length : rowLength;
            const to = findNext(from, way, count, (index) => (kind === "body" ? latest.current(index) : !truck.wearers[index]));
            if (to !== from) void ask(kind, to);
        },
        [world, ask],
    );
    return { truck: useWorldRead(readTruck), ask, step };
}

/** Why the truck is not in the paint its player chose last: somebody here wears it. */
function TakenPaint({ paint, wearers }: { paint: number; wearers: string[] }) {
    const favorite = readKeptTruck().paint;
    if (favorite < 0 || favorite === paint || !wearers[favorite]) return null;
    return (
        <p className="paints-say" role="status">
            {readPaintItem(favorite).name} is taken. <span>You're {readPaintItem(paint).name.toLowerCase()} this match.</span>
        </p>
    );
}

export interface TruckLooks {
    /** Its place in the arrows' row (car/row.ts). */
    body: number;
    paint: number;
    /** Who else wears each paint, or an empty word. */
    wearers: string[];
}

/** What the own truck is dressed with, drawn from plain values: one small bar under it, the car between two arrows and
 *  the paint beside it, and the way into the shop. The paint opens the twelve over the bar. One another person wears is slashed and does not press. */
export function TruckBlock({ truck: { body, paint, wearers }, horn, shop, ask, step }: { truck: TruckLooks; /** By finger, the horn. */ horn?: ReactNode; shop?: ReactNode; ask(kind: Item["kind"], index: number): void; step(kind: Item["kind"], way: number): void }) {
    const [isOpen, setOpen] = useState(false);
    return (
        <div className="truck">
            <TakenPaint paint={paint} wearers={wearers} />
            {isOpen ? (
                <div className="paints" role="group" aria-label="Paint">
                    {paintItems.map((item, index) => {
                        const wearer = wearers[index];
                        return (
                            //  Never the engine's own `disabled`: it draws a color half clear, which makes the orange a brown.
                            <Button
                                key={item.id}
                                className={`paint${index === paint ? " is-mine" : ""}${wearer ? " is-taken" : ""}`}
                                label={wearer ? `${item.name}, taken by ${wearer}` : item.name}
                                pressed={index === paint}
                                onPress={() => wearer || ask("paint", index)}
                            >
                                <span className="paint-swatch" style={{ "--swatch": item.color } as CSSProperties} />
                            </Button>
                        );
                    })}
                </div>
            ) : null}
            <div className="truck-bar">
                <Button className="truck-turn" label="Last car" onPress={() => step("body", -1)}>
                    <span className="truck-arrow is-back" />
                </Button>
                <span className="truck-name" role="status">
                    {readRowName(body)}
                </span>
                <Button className="truck-turn" label="Next car" onPress={() => step("body", 1)}>
                    <span className="truck-arrow" />
                </Button>
                {/* The engine's Button takes its inside out and puts a new one in when its label changes, and for that
                    moment there are two of it: so the paint's name is said beside it. */}
                <span className="truck-says" role="status">
                    {readPaintItem(paint).name} paint
                </span>
                <Button className="truck-paint" label="Paint" pressed={isOpen} onPress={() => setOpen(!isOpen)}>
                    <span className="truck-swatch" style={{ background: readPaintItem(paint).color }} />
                    <span className={`truck-arrow ${isOpen ? "is-up" : "is-down"}`} />
                </Button>
                {horn}
                {shop}
            </div>
            <OfferBought />
        </div>
    );
}

/** The own truck's choices as this page makes them. The keys that steer turn the body and the two that slam step the
 *  paint, once a press. The ones that drive stay free: they are held for the start. */
export function TruckChoice({ horn, shop }: { horn?: ReactNode; shop?: ReactNode }) {
    const { truck, ask, step } = useTruck();
    usePresses(useWorldRead(readSteer), (way) => step("body", way));
    usePresses(useWorldRead(readSlam), (way) => step("paint", way));
    if (!truck) return null;
    return <TruckBlock truck={truck} horn={horn} shop={shop} ask={(kind, index) => void ask(kind, index)} step={step} />;
}
