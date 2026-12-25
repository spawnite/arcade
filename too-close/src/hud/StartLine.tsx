import {
    Button,
    Icon,
    leaveToHome,
    LeaveToHomeResult,
    openInvites,
    readControlled,
    readLocalPlayer,
    sendCommand,
    useCanInvite,
    useMenu,
    useSpeaking,
    useWorld,
    useWorldRead,
    type World,
} from "@spawnite/engine";
import { leaving } from "./arrival";
import { findController, readGameSeconds, type Entity } from "@spawnite/engine/core";
import { useCallback, useEffect, useState, type CSSProperties } from "react";
import { driving } from "../car/inputs";
import { mostPlayers } from "../room";
import { readEntry } from "../round/entry";
import { quickMatch } from "../round/quick";
import { rounds } from "../round/rounds";
import { BroughtBack, findRound, Line, Mode, readRound, RoundPhase, StandingTrait, standings } from "../round/roundRecord";
import { readPaint } from "../views/car/paints";
import { useHoldButton } from "./byFinger";
import { Footing, FriendPlace } from "./FriendPlace";
import { keepDriven, readHasDriven } from "./keptDriven";
import { keepRoyale } from "./keptMode";
import { Gathering, Lobby, type LobbyLooks } from "./Lobby";
import { ShopKeeper, ShopWay } from "./ShopWay";
import { TruckChoice } from "./TruckChoice";
import "./startLine.css";

export { Mark } from "./Lobby";

/** How long the lobby says why a group is back in it. */
const backSeconds = 8;

/** Why we are here again and in no next match. Nothing to the host who chose it. */
export function readBack(people: readonly { name: string; isMine: boolean; broughtBack: string }[]): LobbyLooks["back"] {
    const host = people.find((each) => each.broughtBack === BroughtBack.Chose);
    if (host) return host.isMine ? null : { name: host.name, says: "brought everyone back" };
    const late = people.filter((each) => each.broughtBack === BroughtBack.Late);
    if (late.length === 0) return null;
    if (late.length > 1) return { name: null, says: "Not everyone was ready to play again" };
    return late[0]!.isMine ? { name: null, says: "You were not ready to play again" } : { name: late[0]!.name, says: "was not ready to play again" };
}

/** Why no friend can be invited from here now: in the few words the closed button holds. */
export function readNoInvite({ people, canInvite, isHost }: { people: number; canInvite: boolean; isHost: boolean }) {
    if (people >= mostPlayers) return "Lobby is full";
    //  A play link outside the platform has no friends to ask, and a host can keep the asking to themselves.
    return canInvite ? null : isHost ? "Not on this link" : "Ask the host";
}

/** Who is in the lobby and what it shows, or nothing while nobody stands on its line. */
function readLobby(world: World) {
    const entry = readEntry(world);
    const round = readRound(findRound(world));
    if (!entry || !round) return null;
    const player = readLocalPlayer(world);
    const mine = player && readControlled(world, player, StandingTrait)[0]?.get(StandingTrait)?.seat;
    const people = world
        .query(standings)
        .map((car) => ({ car, ...car.get(StandingTrait)! }))
        .filter((each) => each.isPerson)
        .sort((a, b) => a.seat - b.seat)
        //  Whoever reads this list has the lobby before them: never the own row.
        .map(({ car, seat, name, paint, isLoading, isOut, broughtBack }) => ({ car, seat, name, paint, isOut, broughtBack, isMine: seat === mine, isLoading: isLoading && seat !== mine }));
    //  I left a match that goes on in this room. At its board, or once everybody is out, nobody drives any more.
    const isMeanwhile = entry.whyNot === "match-on";
    const driving = isMeanwhile && round.phase !== RoundPhase.Over ? people.filter((each) => !each.isMine && !each.isOut).map(({ name }) => name) : [];
    const host = isMeanwhile ? (people.find((each) => each.seat === round.starter && !each.isMine)?.name ?? null) : entry.mayChoose ? null : (entry.host ?? "the host");
    return {
        entry,
        people,
        driving,
        host,
        isMeanwhile,
        back: round.line === Line.Waiting && readGameSeconds(world) - round.phaseAt < backSeconds ? readBack(people) : null,
        isEnding: isMeanwhile && driving.length === 0 && !host,
        leader: people.length > 1 ? round.starter : -1,
        paint: readPaint(people.find((each) => each.isMine)?.paint ?? 0),
        hasDrivers: round.hasDrivers,
        loading: round.isHeldUp ? ("held" as const) : people.some((each) => each.isLoading && each.seat !== round.starter) ? ("late" as const) : null,
    };
}

/** Sounds the horn while a finger is on it. The button says only that it was
 *  pressed, so what stands around it hears the finger come and go. */
function HornButton() {
    const { around, onPress } = useHoldButton(driving.inputs.horn);
    return (
        <span className="truck-horn" {...around}>
            <Button className="truck-turn" onPress={onPress}>
                Horn
            </Button>
        </span>
    );
}

interface Person {
    car: Entity;
    name: string;
    paint: number;
    isMine: boolean;
    isLoading: boolean;
}

/** One person in the lobby, in the paint of their truck. */
function Row({ person: { car, name, paint, isMine, isLoading }, leads }: { person: Person; leads: boolean }) {
    const isSpeaking = useSpeaking(useWorldRead(useCallback((world: World) => findController(world, car), [car])));
    return <CrewRow name={name} paint={readPaint(paint)} isMine={isMine} isLoading={isLoading} isSpeaking={isSpeaking} leads={leads} />;
}
export function CrewRow({ name, paint, isMine, isLoading, isSpeaking, leads }: { name: string; paint: string; isMine: boolean; isLoading: boolean; isSpeaking: boolean; leads: boolean }) {
    return (
        <li className={`lob-person${isMine ? " is-mine" : ""}${isSpeaking ? " is-speaking" : ""}${isLoading ? " is-loading" : ""}`} style={{ "--paint": paint } as CSSProperties}>
            <span className="lob-name">{name}</span>
            {isSpeaking && !isLoading ? <Icon name="mic" /> : null}
            {isLoading || leads ? <span className="lob-person-is">{isLoading ? "Loading" : "Host"}</span> : null}
        </li>
    );
}

/** A match that has been found, until everybody in it is here. */
const readGathering = (world: World) => {
    const round = readRound(findRound(world));
    if (!round?.isQuick || round.line !== Line.Waiting) return null;
    return { isRoyale: round.mode === Mode.Royale, seconds: Math.max(0, Math.floor(readGameSeconds(world) - round.phaseAt)) };
};

/** A match has begun on this page: whoever comes after it was in none, and is told of none. */
const readIsPlaying = (world: World) => readRound(findRound(world))?.line === Line.Off;

/** How long a press shows as taken before the room's own word is here. */
const pressedMs = 1500;

/** The lobby on this page: what the room says of it, and what each press asks of the room. */
export function StartLine({ isTouch }: { isTouch: boolean }) {
    const world = useWorld();
    const lobby = useWorldRead(readLobby);
    const canInvite = useCanInvite();
    const gathering = useWorldRead(readGathering);
    const isPlaying = useWorldRead(readIsPlaying);
    const [hasPlayed, setHasPlayed] = useState(false);
    if (isPlaying && !hasPlayed) setHasPlayed(true);
    useEffect(() => {
        if (hasPlayed) keepDriven();
    }, [hasPlayed]);
    const [press, setPress] = useState<"asked" | "taken" | null>(null);
    useEffect(() => {
        if (press !== "taken") return;
        const timer = setTimeout(() => setPress(null), pressedMs);
        return () => clearTimeout(timer);
    }, [press]);
    //  A search that failed is told until the next choice, and the room's own word of it stays until the next search.
    const [isFailureSeen, setFailureSeen] = useState(false);
    if (gathering) return <Gathering {...gathering} isTouch={isTouch} />;
    if (!lobby) return null;
    const { people, leader } = lobby;
    const { mode, mayChoose, isPrivate, search, hasFailed, areFriendsAway, isHostLeaving } = lobby.entry;
    const play = async () => {
        setPress("asked");
        setFailureSeen(false);
        const { status } = await sendCommand(world, quickMatch.commands.search, {});
        setPress(status === "accepted" ? "taken" : null);
    };
    const noInvite = readNoInvite({ people: people.length, canInvite: canInvite || import.meta.env.DEV, isHost: people.length < 2 || leader < 0 || !!people.find((each) => each.isMine && each.seat === leader) });
    const looks: LobbyLooks = {
        isRoyale: mode === Mode.Royale,
        isPrivate: isPrivate && !search,
        mayChoose: mayChoose && !search && !press,
        host: lobby.host,
        driving: lobby.driving,
        isEnding: lobby.isEnding,
        back: hasPlayed ? lobby.back : null,
        search: search ?? (press ? { state: "finding", seconds: 0, mayCancel: false } : null),
        hasFailed: hasFailed && !isFailureSeen,
        areFriendsAway,
        isHostLeaving,
        hasDrivers: lobby.hasDrivers,
        loading: lobby.loading,
        noInvite,
        people: people.length,
        loader: people.find((each) => each.isLoading && each.seat !== leader)?.name ?? null,
        friend: people.length === 2 ? (people.find((each) => !each.isMine)?.name ?? null) : null,
        isNew: !readHasDriven(),
    };
    return (
        <>
            {lobby.isMeanwhile ? null : <ShopKeeper />}
            <Footing />
            <Lobby
                looks={looks}
                paint={lobby.paint}
                isTouch={isTouch}
                on={{
                    choose: (isRoyale) => {
                        setFailureSeen(true);
                        keepRoyale(isRoyale);
                        void sendCommand(world, rounds.commands.mode, { isRoyale });
                    },
                    openPrivate: (isOpen) => {
                        setFailureSeen(true);
                        void sendCommand(world, quickMatch.commands.private, { isOpen });
                    },
                    play: () => void play(),
                    start: () => void sendCommand(world, rounds.commands.start, {}),
                    cancel: () => {
                        setPress(null);
                        void sendCommand(world, quickMatch.commands.cancel, {});
                    },
                    fill: (isOn) => void sendCommand(world, rounds.commands.drivers, { isOn }),
                    leave: async () => {
                        leaving.isOn = true;
                        leaving.isOn = (await leaveToHome()) === LeaveToHomeResult.Leaving;
                    },
                    settings: () => useMenu.getState().openSettings(),
                    invite: !noInvite ? () => void openInvites() : undefined,
                }}
                //  The room takes a choice from a truck on the land alone, and whoever left the match has none.
                truck={lobby.isMeanwhile ? null : <TruckChoice horn={isTouch ? <HornButton /> : null} shop={<ShopWay />} />}
                place={lobby.isMeanwhile ? null : <FriendPlace onPress={() => void openInvites()} />}
                //  Over a match that others still drive nobody of us stands on the road.
                crew={
                    lobby.isMeanwhile ? (
                        <>
                            {people.map((person) => (
                                <Row key={person.car} person={person} leads={person.seat === leader} />
                            ))}
                        </>
                    ) : null
                }
            />
        </>
    );
}
