import { Button, readGameSeconds, useAction, useWorld, useWorldRead, type World } from "@spawnite/engine";
import { useEffect, useLayoutEffect, useState, type CSSProperties } from "react";
import { findRound, privateBoardSeconds, readMyStanding, readRound, StandingTrait, standings, winnerSeconds } from "../round/roundRecord";
import { isInLobby } from "../round/entry";
import { goNext, readWays } from "../round/ways";
import { goingHome, keepHome } from "./arrival";
import { finish } from "../views/camera/finish";
import { Moment } from "../views/camera/moment";
import { royale } from "../royale/numbers";
import { Stage } from "../royale/page";
import { readFirst } from "../views/camera/topThree";
import { readWatching, turnWatching } from "../views/camera/watch";
import { readPaint } from "../views/car/paints";
import { keepList, keepWords } from "./firstNames";
import { isPale } from "./tornadoFlag";
import { readMatch } from "./match";
import { ordinal, readWatchedPlace } from "./matchWords";
import { metals, readAgain, readEndRows, readOutHead, readOutLine, readReason, seenFor, stands } from "./outWords";
import { readSettled } from "./settled";
import { watchKeys } from "./watchKeys";
import "./startLine.css";
import "./moments.css";

/** Everything the card says, or nothing while I drive. */
function readCard(world: World) {
    if (isInLobby(world)) return null;
    const { moment, seat, name } = readWatching();
    const mine = readMyStanding(world);
    const round = readRound(findRound(world));
    if (moment === Moment.None || !round || !mine) return null;
    const trucks = world.query(standings).map((entity) => entity.get(StandingTrait)!);
    const watched = trucks.find((each) => each.seat === seat);
    const now = readGameSeconds(world);
    const view = watched && moment === Moment.Watching ? readSettled(seat)?.view : undefined;
    const match = readMatch(world, round, mine.seat, now);
    const own = match?.view;
    const ended = own?.out;
    return {
        moment,
        head: readOutHead(ended),
        line: readOutLine(ended),
        reason: mine.isOut ? readReason(ended, { round: mine.outAfter, rounds: royale.storms.length }) : "",
        //  My place stands large from then on (Finish.tsx), and is told once.
        isTold: finish.age >= 0,
        first: moment === Moment.Winner || moment === Moment.Board ? readFirst(world).map(({ seat, name, place, paint }) => ({ seat, name, place, paint, isMine: seat === mine.seat })) : [],
        rows: moment === Moment.Winner || moment === Moment.Board ? readEndRows(own?.board ?? [], { seat: mine.seat, name: mine.name, paint: mine.paint, place: ended?.overall ?? 0 }) : [],
        isOut: mine.isOut,
        name,
        paint: watched?.paint ?? 0,
        isWatchedOut: !!watched?.isOut,
        place: watched?.isOut ? watched.place : readWatchedPlace(view),
        //  At a cut the board lists only who goes on: the place alone, as "of 8" beside four names would not add up.
        of: view && view.stage !== Stage.Cut ? view.board.length : 0,
    };
}

/** Presses that go through the drivers: the keys that steered, the pad, and a finger drawn across the picture. */
function useTurning(isOn: boolean) {
    useAction(watchKeys.actions.next, { onPress: () => isOn && turnWatching(1) });
    useEffect(() => {
        if (!isOn) return;
        let from: { x: number; y: number } | undefined;
        const down = ({ pointerType, clientX: x, clientY: y }: PointerEvent) => (from = pointerType === "touch" ? { x, y } : undefined);
        const up = ({ clientX, clientY }: PointerEvent) => {
            const [across, along] = from ? [clientX - from.x, clientY - from.y] : [0, 0];
            from = undefined;
            if (Math.abs(across) > 48 && Math.abs(across) > Math.abs(along) * 1.5) turnWatching(across < 0 ? 1 : -1);
        };
        const key = ({ code, repeat }: KeyboardEvent) => {
            const by = code === "KeyA" || code === "ArrowLeft" ? -1 : code === "KeyD" || code === "ArrowRight" ? 1 : 0;
            if (by !== 0 && !repeat) turnWatching(by);
        };
        window.addEventListener("keydown", key);
        window.addEventListener("pointerdown", down);
        window.addEventListener("pointerup", up);
        return () => (window.removeEventListener("keydown", key), window.removeEventListener("pointerdown", down), window.removeEventListener("pointerup", up));
    }, [isOn]);
}

/** Who is out: where they ended, whom they watch, and the two ways on. */
export function OutCard({ isTouch }: { isTouch: boolean }) {
    const card = useWorldRead(readCard);
    const isWatching = card?.moment === Moment.Watching || card?.moment === Moment.Out;
    const [has, setHas] = useState({ come: false, shrunk: false });
    useTurning(card?.moment === Moment.Watching);
    useEffect(() => {
        setHas({ come: false, shrunk: false });
        if (!isWatching) return;
        const timers = [setTimeout(() => setHas({ come: true, shrunk: false }), seenFor * 1000), setTimeout(() => setHas({ come: true, shrunk: true }), (seenFor + stands) * 1000)];
        return () => timers.forEach(clearTimeout);
    }, [isWatching]);
    const isSmall = has.shrunk;
    //  Until then the picture is my own truck's.
    const isComing = card?.moment === Moment.Out && !has.come;
    //  While the large card stands it is alone: moments.css puts the board and the map away for it.
    const isAlone = !!card?.isOut && isWatching && !isSmall && !isComing && !card.isTold;
    useLayoutEffect(() => {
        const root = document.documentElement;
        if (isAlone) root.dataset.card = "large";
        return () => void delete root.dataset.card;
    }, [isAlone]);
    if (!card || isComing) return null;
    const { moment, head, line, reason, name, paint, place, of, isWatchedOut, isOut, isTold, first, rows } = card;
    const style = { "--paint": readPaint(paint) } as CSSProperties;
    const touch = isTouch ? " is-touch" : "";
    if (moment === Moment.Winner || moment === Moment.Board)
        return (
            <>
                <div className={`moment${touch}`}>
                    <div ref={keepList} className="moment-end">
                        <ol className="moment-rows">
                            {rows.map(({ seat, place, name, points, paint, isMine }) => (
                                <li key={seat} className={`${isMine ? "is-mine" : ""}${isMine && !isPale(readPaint(paint)) ? " is-dark" : ""}${points < 0 ? " is-apart" : ""}`} style={{ "--paint": readPaint(paint) } as CSSProperties}>
                                    <span>{place}</span>
                                    <b>{name}</b>
                                    <span>{points < 0 ? "" : points}</span>
                                </li>
                            ))}
                        </ol>
                    </div>
                    {first.map(({ seat, name, place, paint, isMine }) => (
                        <div key={seat} ref={keepWords(seat)} className={`moment-first${place === 1 ? " is-winner" : ""}${isMine ? " is-mine" : ""}`} data-metal={metals[place]} style={{ "--paint": readPaint(paint) } as CSSProperties}>
                            <span>{ordinal(place)}</span>
                            <b>{name}</b>
                        </div>
                    ))}
                </div>
                {isOut || moment === Moment.Board ? <NextWays isTouch={isTouch} /> : null}
            </>
        );
    return (
        <>
            <div className={`moment${isSmall ? " is-small" : ""}${touch}`} style={style}>
                {isOut && !isTold ? (
                    <div className="moment-out">
                        <h2>{head.big}</h2>
                        {head.small ? <p className="moment-of">{head.small}</p> : null}
                        <p>{reason}</p>
                    </div>
                ) : null}
                {isSmall && !isTold ? <p className="moment-head">{line}</p> : null}
                {moment === Moment.Watching ? (
                    <div className="moment-who">
                        <Button className="moment-turn is-before" label="Watch the driver before" onPress={() => turnWatching(-1)}>
                            <span className="moment-turn-face">
                                <i />
                                {isTouch ? null : <kbd>A</kbd>}
                            </span>
                        </Button>
                        <div className="moment-name">
                            <span>Watching</span>
                            <b>{name}</b>
                            <span>{isWatchedOut ? (place > 0 ? `Out, ${ordinal(place)}${of > 0 ? ` of ${of}` : ""}` : "Out") : place > 0 ? `${ordinal(place)}${of > 0 ? ` of ${of}` : ""}` : "\u00a0"}</span>
                        </div>
                        <Button className="moment-turn" label="Watch the next driver" onPress={() => turnWatching(1)}>
                            <span className="moment-turn-face">
                                <i />
                                {isTouch ? null : <kbd>D</kbd>}
                            </span>
                        </Button>
                    </div>
                ) : null}
            </div>
            <NextWays isTouch={isTouch} />
        </>
    );
}

/** The last seconds of a public board are told. */
const lastTold = 10;

type Asks = "" | "again" | "lobby" | "stay" | "failed";

/** Play again and Lobby, in one place from the moment I am out to the last second of the board. */
export function NextWays({ isTouch }: { isTouch: boolean }) {
    const world = useWorld();
    const ways = useWorldRead(readWays);
    //  The press shows at once, and says so where the room did not take it.
    const [asks, setAsks] = useState<Asks>("");
    useEffect(() => {
        if (asks !== "failed") return;
        const timer = setTimeout(() => setAsks(""), 3000);
        return () => clearTimeout(timer);
    }, [asks]);
    if (!ways) return null;
    //  Among friends they count from the board on: a word too late sends all to the lobby. A public board only waits for a
    //  press, and says its end as it comes near.
    const seconds = ways.seconds <= (ways.isPrivate ? privateBoardSeconds - winnerSeconds : lastTold) ? ways.seconds : 0;
    const { button, says, isOn } = readAgain({ ...ways, seconds, driving: ways.friends.filter(({ isDriving }) => isDriving).length });
    //  Friends of one lobby go there together. From a match among strangers it comes by itself for whoever looks for no other.
    const isComing = seconds > 0 && (ways.isPrivate || ways.after === "none" || ways.after === "failed" || ways.after === "refused");
    const go = async (way: "again" | "lobby" | "stay") => {
        setAsks(way);
        if (way === "lobby" && !ways.isPrivate) keepHome();
        const isTaken = await goNext(world, way).catch(() => false);
        if (!isTaken) goingHome.isOn = false;
        setAsks(isTaken ? "" : "failed");
    };
    const press = () => void go(isOn || button === "Cancel" ? "stay" : "again");
    const isLit = asks === "again" || (isOn && asks !== "stay");
    return (
        <div className={`after moment-ways${isTouch ? " is-touch" : ""}`}>
            {button ? (
                <Button className={`line-button is-start${isLit ? " is-on" : ""}`} onPress={press}>
                    <span className="moment-again">
                        {button}
                        <small>{asks === "failed" ? "That did not work. Try again" : says}</small>
                    </span>
                </Button>
            ) : (
                <p className="line-button is-start is-still">{says}</p>
            )}
            {ways.after === "home" || ways.after === "found" ? null : (
                <Button className={`line-button${asks === "lobby" ? " is-on" : ""}`} onPress={() => void go("lobby")}>
                    <span className="moment-again">
                        Lobby
                        {isComing ? <small>in {seconds}</small> : null}
                    </span>
                </Button>
            )}
        </div>
    );
}
