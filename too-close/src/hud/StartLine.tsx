import {
    Button,
    Icon,
    openInvites,
    readControlled,
    readGameSeconds,
    readLocalPlayer,
    sendCommand,
    useCanInvite,
    useSpeaking,
    useWorld,
    useWorldRead,
    type World,
} from "@spawnite/engine";
import { findController, type Entity } from "@spawnite/engine/core";
import { useCallback, useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { game } from "../game";
import { mostPlayers, room } from "../room";
import { driving } from "../car/inputs";
import { quickMatch } from "../round/quick";
import { rounds } from "../round/rounds";
import { findRound, isQueued, Line, QuickState, RoundTrait, StandingTrait, standings } from "../round/roundRecord";
import { readPaint } from "../views/car/paints";
import { useHoldButton } from "./byFinger";
import { TruckChoice } from "./TruckChoice";
import "./startLine.css";

/** What the line shows, or nothing while nobody stands on it. */
function readLine(world: World) {
    const round = findRound(world)?.get(RoundTrait);
    if (!round || round.line === Line.Off) return null;
    const player = readLocalPlayer(world);
    const mine = player && readControlled(world, player, StandingTrait)[0]?.get(StandingTrait)?.seat;
    const people = world
        .query(standings)
        .map((car) => ({ car, ...car.get(StandingTrait)! }))
        .filter((each) => each.isPerson)
        .sort((a, b) => a.seat - b.seat)
        .map(({ car, seat, name, paint }) => ({ car, seat, name, paint, isMine: seat === mine }));
    const own = people.find((each) => each.isMine);
    const { isQuick, quick, hasDrivers } = round;
    return {
        people,
        host: people.length > 1 ? round.starter : -1,
        paint: readPaint(own?.paint ?? 0),
        isQuick,
        quick,
        hasDrivers,
        searched: isQueued(quick) ? Math.max(0, Math.floor(readGameSeconds(world) - round.searchedAt)) : 0,
        maker: people.find((each) => each.seat === round.starter && !each.isMine)?.name ?? null,
    };
}

/** Sounds the horn while a finger is on it. The button says only that it was
 *  pressed, so what stands around it hears the finger come and go. */
function HornButton() {
    const { around, onPress } = useHoldButton(driving.inputs.horn);
    return (
        <span className="line-horn" {...around}>
            <Button className="line-button" onPress={onPress}>
                Horn
            </Button>
        </span>
    );
}

const keys = [
    ["W A S D", "Drive"],
    ["Q E", "Slam left, right"],
    ["Space", "Slide"],
    ["Shift", "Boost"],
    ["H", "Horn"],
] as const;

/** The game's name as its logo: the last letters are on their way up. */
function Logo() {
    const letters = [...game.name];
    const from = game.name.indexOf(" ") + 1;
    return (
        <h1 aria-label={game.name}>
            {letters.map((letter, index) => (
                <span key={index} aria-hidden style={{ "--up": Math.max(0, index - from) } as CSSProperties}>
                    {letter}
                </span>
            ))}
        </h1>
    );
}

interface Person {
    car: Entity;
    name: string;
    paint: number;
    isMine: boolean;
}

function Row({ person: { car, name, paint, isMine }, isHost }: { person: Person; isHost: boolean }) {
    const isSpeaking = useSpeaking(useWorldRead(useCallback((world: World) => findController(world, car), [car])));
    return (
        <li className={`line-row${isMine ? " is-mine" : ""}${isSpeaking ? " is-speaking" : ""}`} style={{ "--paint": readPaint(paint) } as CSSProperties}>
            <span className="line-row-name">{name}</span>
            <span className="line-row-speaks">
                <Icon name="mic" />
            </span>
            {isHost ? <span className="line-row-host">Host</span> : null}
        </li>
    );
}

const marks = {
    play: "M3 1v18l17-9z",
    people: "M7 1.5a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM0 19c0-5 3-7.5 7-7.5s7 2.5 7 7.5zM15 3a3.4 3.4 0 1 0 0 6.8A3.4 3.4 0 0 0 15 3zM16 19h5c0-4.600-2.300-7-6-7-.5 0-.9 0-1.300.1C15.300 13.700 16 16 16 19z",
    cross: "M3 1 1 3l7 7-7 7 2 2 7-7 7 7 2-2-7-7 7-7-2-2-7 7z",
} as const;

/** A sign as heavy as the letters beside it. */
const Mark = ({ of }: { of: keyof typeof marks }) => (
    <svg className="line-mark" viewBox={of === "people" ? "0 0 21 20" : "0 0 20 20"} aria-hidden>
        <path d={marks[of]} />
    </svg>
);

/** A way into a round, and who it is with. */
const Choice = ({ says, children }: { says: string; children: ReactNode }) => (
    <div className="line-choice">
        {children}
        <span>{says}</span>
    </div>
);

/** How a search goes. */
const Search = ({ quick, searched }: { quick: string; searched: number }) => (
    <p className="line-wait line-search" role="status">
        {quick === QuickState.Stopping ? "Leaving the queue" : quick === QuickState.Found ? "Match found, joining" : "Finding players"}{" "}
        <b>
            {Math.floor(searched / 60)}:{String(searched % 60).padStart(2, "0")}
        </b>
    </p>
);

/** How long a press shows as taken before the room's own word is here. */
const pressedMs = 1500;

/** The two ways into a round. Neither press starts one: Quick play searches
 *  until Cancel, and Private match shows who is in, with its own start. */
function Ways({ quick, searched, maker, hasDrivers, isPrivate, setPrivate }: { quick: string; searched: number; maker: string | null; hasDrivers: boolean; isPrivate: boolean; setPrivate: (isPrivate: boolean) => void }) {
    const world = useWorld();
    const [isPressed, setPressed] = useState(false);
    const search = async () => {
        setPressed(true);
        const { status } = await sendCommand(world, quickMatch.commands.search, {});
        if (status === "accepted") setTimeout(() => setPressed(false), pressedMs);
        else setPressed(false);
    };
    if (isQueued(quick) || isPressed) {
        return (
            <>
                <Search quick={quick} searched={searched} />
                {maker || quick === QuickState.Found || quick === QuickState.Stopping ? null : (
                    <Button className="line-button" onPress={() => void sendCommand(world, quickMatch.commands.cancel, {})}>
                        <Mark of="cross" /> Cancel
                    </Button>
                )}
            </>
        );
    }
    if (maker)
        return (
            <Choice says={hasDrivers ? "computer drivers fill the open cars" : "no computer drivers"}>
                <p className="line-wait">
                    Waiting for <span className="line-name">{maker}</span> to start
                </p>
            </Choice>
        );
    if (isPrivate || quick === QuickState.None)
        return (
            <>
                <Choice says={hasDrivers ? "computer drivers fill the open cars" : "only who is here"}>
                    <Button className="line-button is-start" onPress={() => void sendCommand(world, rounds.commands.start, {})}>
                        <Mark of="play" /> {isPrivate ? "Start private match" : "Start round"}
                    </Button>
                </Choice>
                <Choice says={"\u00a0"}>
                    <Button
                        className={`line-button is-small line-switch${hasDrivers ? " is-on" : ""}`}
                        onPress={() => void sendCommand(world, rounds.commands.drivers, { isOn: !hasDrivers })}
                    >
                        Computer drivers <b>{hasDrivers ? "On" : "Off"}</b>
                    </Button>
                </Choice>
                {isPrivate ? (
                    <Choice says={"\u00a0"}>
                        <Button className="line-button is-small" onPress={() => setPrivate(false)}>
                            Back
                        </Button>
                    </Choice>
                ) : null}
            </>
        );
    return (
        <>
            <Choice says={quick === QuickState.Failed ? "no match that time" : "with other players"}>
                <Button className="line-button is-start" onPress={() => void search()}>
                    <Mark of="play" /> {quick === QuickState.Failed ? "Try again" : "Quick play"}
                </Button>
            </Choice>
            <Choice says="with friends">
                <Button className="line-button is-small" onPress={() => setPrivate(true)}>
                    <Mark of="people" /> Private match
                </Button>
            </Choice>
        </>
    );
}

/** The fewest places the list shows, taken or open. */
const leastRows = 4;

/** The start line: what this is, the start, and the two ways to company. Who
 *  stands on it is read off the trucks themselves. */
export function StartLine({ isTouch }: { isTouch: boolean }) {
    const world = useWorld();
    const line = useWorldRead(readLine);
    const canInvite = useCanInvite();
    const [isPrivate, setPrivate] = useState(false);
    const isAway = !line || isQueued(line.quick);
    useEffect(() => {
        if (isAway) setPrivate(false);
    }, [isAway]);
    if (!line) return null;
    const { isQuick, quick, hasDrivers, searched, maker, paint, people, host } = line;
    const canAsk = !isQuick && people.length < mostPlayers && (canInvite || import.meta.env.DEV);
    const rows = Math.max(leastRows, people.length + (canAsk ? 1 : 0));
    //  A phone's own row and its invite can share a line: the rest go under them, two or three in one.
    const rest = rows - (canAsk ? 2 : 1);
    const lines = { "--rows": rows, "--pairs": Math.ceil(rows / 2), "--rest": rest, "--halves": Math.ceil(rest / 2), "--thirds": Math.ceil(rest / 3) };
    return (
        <div className={`line${isTouch ? " is-touch" : ""}`} style={{ "--paint": paint } as CSSProperties}>
            <Logo />
            <p className="line-rule">The closest car scores most. Too close and it takes you.</p>
            <div className="line-yard">
                <p className="line-count">
                    {isPrivate ? "Private lobby, players" : "Players"} {people.length}/{mostPlayers}
                </p>
                <ul className={`line-crew${rows > (isTouch ? 5 : 7) ? " is-many" : ""}`} style={lines as CSSProperties}>
                    {people.map((person) => (
                        <Row key={person.car} person={person} isHost={person.seat === host} />
                    ))}
                    {Array.from({ length: rows - people.length }, (_, index) =>
                        index === 0 && canAsk ? (
                            <li key="ask" className="line-row is-ask">
                                <Button className="line-ask" onPress={() => void openInvites()}>
                                    <span className="line-plus">+</span> Invite friends
                                </Button>
                            </li>
                        ) : (
                            <li key={index} className="line-row is-open">
                                Open
                            </li>
                        ),
                    )}
                </ul>
                <TruckChoice />
            </div>
            <div className="line-does">
                {isQuick ? (
                    <p className="line-wait" role="status">
                        Waiting for players
                    </p>
                ) : (
                    <Ways quick={quick} searched={searched} maker={maker} hasDrivers={hasDrivers} isPrivate={isPrivate} setPrivate={setPrivate} />
                )}
                {isTouch ? <HornButton /> : null}
            </div>
            {isTouch ? null : (
                <dl className="line-keys">
                    {keys.map(([key, does]) => (
                        <div key={key}>
                            <dt>{key}</dt>
                            <dd>{does}</dd>
                        </div>
                    ))}
                </dl>
            )}
        </div>
    );
}
