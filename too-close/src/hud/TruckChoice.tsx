import { Button, readControlled, readInput, readLocalPlayer, sendCommand, useWorld, useWorldRead, type World } from "@spawnite/engine";
import { useCallback, useEffect, useRef, type CSSProperties } from "react";
import { driving } from "../car/inputs";
import { bodyItems, paintItems, readBodyItem, readPaintItem, type Item } from "../car/items";
import { trucks } from "../car/trucks";
import { StandingTrait, standings } from "../round/roundRecord";
import { keepItem, readKeptTruck } from "./keptTruck";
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
    return { body: mine.body, paint: mine.paint, wearers };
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
    const ask = useCallback(
        async (kind: Item["kind"], index: number) => {
            asked.current[kind] = index;
            const { status } = await (kind === "paint" ? sendCommand(world, trucks.commands.choosePaint, { paint: index }) : sendCommand(world, trucks.commands.chooseBody, { body: index }));
            if (asked.current[kind] === index) delete asked.current[kind];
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
            const count = (kind === "paint" ? paintItems : bodyItems).length;
            const to = findNext(from, way, count, (index) => kind === "body" || !truck.wearers[index]);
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

/** The own truck on the line: the body between its two arrows, and under it the twelve paints. One another person
 *  wears is slashed and does not press. The keys that steer turn the body and the two that slam step the paint, once a
 *  press. The ones that drive stay free: they are held for the start. */
export function TruckChoice() {
    const { truck, ask, step } = useTruck();
    usePresses(useWorldRead(readSteer), (way) => step("body", way));
    usePresses(useWorldRead(readSlam), (way) => step("paint", way));
    if (!truck) return null;
    const { body, paint, wearers } = truck;
    return (
        <div className="truck">
            <div className="truck-body" role="group" aria-label="Truck">
                <Button className="truck-turn" label="Last truck" onPress={() => step("body", -1)}>
                    <span className="truck-arrow is-back" />
                </Button>
                <span className="truck-name" role="status">
                    {readBodyItem(body).name}
                </span>
                <Button className="truck-turn" label="Next truck" onPress={() => step("body", 1)}>
                    <span className="truck-arrow" />
                </Button>
            </div>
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
                            onPress={() => wearer || void ask("paint", index)}
                        >
                            <span className="paint-swatch" style={{ "--swatch": item.color } as CSSProperties} />
                        </Button>
                    );
                })}
            </div>
            <TakenPaint paint={paint} wearers={wearers} />
        </div>
    );
}
