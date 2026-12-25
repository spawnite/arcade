import { Button } from "@spawnite/engine";
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import chasePicture from "../assets/modes/chase.webp";
import royalePicture from "../assets/modes/royale.webp";
import { carsInAll } from "../bots/bots";
import { game } from "../game";
import { mostPlayers } from "../room";
import { readTrucks } from "../royale/rules";
import { goals } from "./says";
import "./lobby.css";

//  The lobby drawn from plain values, so every state of it can be laid side by side (lab/lobby.tsx). My truck stands in
//  the picture with my friends' beside it, and all that starts a match is one block low on the right. A press changes what
//  the block says and never where it stands. Each place carries `data-spot`, which the tool that measures them reads
//  (tools/spots.mjs).

export interface LobbyLooks {
    isRoyale: boolean;
    /** The private match's own screen is open. */
    isPrivate: boolean;
    /** Whether I choose now. */
    mayChoose: boolean;
    /** Who starts, where that is not me. */
    host: string | null;
    search: { state: "finding" | "stopping" | "found"; seconds: number; mayCancel: boolean } | null;
    /** The last search ended with no match. */
    hasFailed: boolean;
    /** The friends I came to are in a match that began without me. */
    areFriendsAway: boolean;
    /** The host is one of them, still on the way out. */
    isHostLeaving: boolean;
    /** Whether computer drivers fill a private chase. */
    hasDrivers: boolean;
    /** A friend's page is still loading: the private start waits for it, or goes on without it. */
    loading: "held" | "late" | null;
    /** Whose page that is. */
    loader: string | null;
    /** The one friend here, where there is one. */
    friend: string | null;
    /** This device has driven no match yet: the keys stand in the corner. */
    isNew: boolean;
    /** Why no friend can be invited now, or null where one can. */
    noInvite: string | null;
    /** How many people are here. */
    people: number;
    /** I left a match that goes on in this room: the friends who still drive in it. */
    driving: readonly string[];
    /** I left it and nobody drives any more: my lobby opens in a moment. */
    isEnding: boolean;
    /** Why the group is back here after a match, for a few seconds: what it says, after the name of whoever it is about. */
    back: { name: string | null; says: string } | null;
}

export interface LobbyPresses {
    choose(isRoyale: boolean): void;
    openPrivate(isOpen: boolean): void;
    play(): void;
    start(): void;
    cancel(): void;
    fill(isOn: boolean): void;
    /** A guest's way out. */
    leave(): void;
    settings(): void;
    /** Nothing where nobody can be invited. */
    invite?: (() => void) | undefined;
}

const marks = {
    play: "M3 1v18l17-9z",
    plus: "M7.5 1h5v6.5H19v5h-6.5V19h-5v-6.5H1v-5h6.5z",
} as const;

/** A sign as heavy as the letters beside it. */
export const Mark = ({ of }: { of: keyof typeof marks }) => (
    <svg className="line-mark" viewBox="0 0 20 20" aria-hidden>
        <path d={marks[of]} />
    </svg>
);

/** The game's name as its logo: the last letters are on their way up. */
function Logo() {
    const letters = [...game.name];
    const from = game.name.indexOf(" ") + 1;
    return (
        <h1 className="lob-logo" aria-label={game.name}>
            {letters.map((letter, index) => (
                <span key={index} aria-hidden style={{ "--up": Math.max(0, index - from) } as CSSProperties}>
                    {letter}
                </span>
            ))}
        </h1>
    );
}

const count = (many: number, one: string, more: string) => `${many} ${many === 1 ? one : more}`;

const modes = [
    { isRoyale: false, name: "Chase", picture: chasePicture, says: goals.chase, note: `Up to ${mostPlayers} trucks` },
    { isRoyale: true, name: "Battle royale", picture: royalePicture, says: `${readTrucks()} trucks. Stay near your tornado.`, note: `${readTrucks()} trucks, 1 winner` },
] as const;
/** How many trucks a match has, with the empty ones filled: more friends than the chase has trucks bring their own. */
const countTrucks = (isRoyale: boolean, people: number) => (isRoyale ? readTrucks() : Math.max(carsInAll, people));

/** A place that is pressed where a press does something, and only read where it does not. Its box is the same. */
function Press({ spot, className, onPress, pressed, waits = false, label, children }: { spot: string; className: string; onPress?: (() => void) | undefined; pressed?: boolean; waits?: boolean; label?: string; children: ReactNode }) {
    return (
        <div className="lob-spot" data-spot={spot}>
            {onPress ? (
                <Button className={`lob-press ${className}`} disabled={waits} onPress={onPress} {...(pressed === undefined ? {} : { pressed })} {...(label ? { label } : {})}>
                    {children}
                </Button>
            ) : (
                <div className={`lob-press is-still ${className}`}>{children}</div>
            )}
        </div>
    );
}

const readTime = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

/** What stands under the mode's name: what the game is, and of a search how it stands. */
const readSays = ({ isRoyale, search, hasFailed, areFriendsAway }: LobbyLooks) =>
    search?.state === "found" ? "Match found, starting" : search?.state === "stopping" ? "Leaving the search" : search ? "Finding players" : hasFailed ? "The search ended with no match" : areFriendsAway ? "Your friends are in a match" : modes[isRoyale ? 1 : 0].says;

/** Play and Cancel stand in one place, so the second press of a double press on the one is no press on the other. Cancel
 *  waits only for that: right after Play it is wanted most. Play waits longer, and shows it, for whoever goes on pressing. */
const [cancelWaitsMs, playWaitsMs] = [300, 1500];
function useSettled(isSearching: boolean) {
    const [settledAs, setSettledAs] = useState(isSearching);
    useEffect(() => {
        if (settledAs === isSearching) return;
        const timer = setTimeout(() => setSettledAs(isSearching), isSearching ? cancelWaitsMs : playWaitsMs);
        return () => clearTimeout(timer);
    }, [isSearching, settledAs]);
    return settledAs === isSearching;
}

/** In the place of a start nobody can press here. */
const Told = ({ children }: { children: ReactNode }) => (
    <Press spot="go" className="lob-go is-told">
        <p role="status">{children}</p>
    </Press>
);

/** A long name gives way, never the words around it. */
const Waiting = ({ host }: { host: string }) => (
    <Told>
        Waiting for <span className="lob-name">{host}</span> to start
    </Told>
);

/** With whoever left a match early: who still drives in it. */
const Driving = ({ names }: { names: readonly string[] }) => (
    <Told>
        {names.length === 1 ? (
            <>
                <span className="lob-name">{names[0]}</span> is still driving
            </>
        ) : (
            `${names.length} friends are still driving`
        )}
    </Told>
);

/** A mode as one row: its picture, its name and a line. */
const Row = ({ isRoyale, says, children }: { isRoyale: boolean; says?: string; children?: ReactNode }) => {
    const mode = modes[isRoyale ? 1 : 0];
    return (
        <>
            <img key={mode.name} src={mode.picture} alt="" draggable={false} />
            <span className="lob-row">
                <strong>{mode.name}</strong>
                {children}
                <span role="status">{says ?? mode.says}</span>
            </span>
        </>
    );
};

/** What Play starts. Its row opens the two there are, and picking one closes them again. */
function ModeRow({ looks, on }: { looks: LobbyLooks; on: LobbyPresses }) {
    const { isRoyale, mayChoose } = looks;
    const [isOpen, setOpen] = useState(false);
    if (isOpen && !mayChoose) setOpen(false);
    const pick = (press?: () => void) => () => {
        setOpen(false);
        press?.();
    };
    if (isOpen && mayChoose)
        return (
            <div className="lob-modes" role="group" aria-label="Game mode">
                {/* The one that stands comes up where the row was, so a second press of a double press changes nothing. */}
                {[modes[isRoyale ? 0 : 1], modes[isRoyale ? 1 : 0]].map((mode) => {
                    const isChosen = mode.isRoyale === isRoyale;
                    return (
                        <Press key={mode.name} spot={mode.isRoyale ? "mode-royale" : "mode-chase"} className={`lob-mode${isChosen ? " is-chosen" : ""}`} pressed={isChosen} onPress={pick(isChosen ? undefined : () => on.choose(mode.isRoyale))}>
                            <Row isRoyale={mode.isRoyale} />
                        </Press>
                    );
                })}
            </div>
        );
    return (
        <Press spot="mode" className="lob-mode" onPress={mayChoose ? () => setOpen(true) : undefined}>
            <Row isRoyale={isRoyale} says={readSays(looks)}>
                {mayChoose ? (
                    <span className="lob-change">
                        Change <span className="truck-arrow is-down" />
                    </span>
                ) : null}
            </Row>
        </Press>
    );
}

/** Play, and in its own box the search it began. */
function Go({ looks: { host, search, hasFailed, isHostLeaving, people, friend }, on }: { looks: LobbyLooks; on: LobbyPresses }) {
    const isSettled = useSettled(!!search);
    if (search)
        return (
            <div className="lob-spot lob-search" data-spot="go">
                <b role="timer">{readTime(search.seconds)}</b>
                {search.mayCancel ? (
                    <Button className="lob-cancel" onPress={() => isSettled && on.cancel()}>
                        Cancel
                    </Button>
                ) : null}
            </div>
        );
    //  Until they have left, for a second or a few, the lobby is still theirs.
    if (host && isHostLeaving) return <Told>Play opens in a moment</Told>;
    if (host) return <Waiting host={host} />;
    return (
        <Press spot="go" className="lob-go" onPress={on.play} waits={!isSettled}>
            <Mark of="play" />
            <strong>{hasFailed ? "Try again" : "Play"}</strong>
            {people > 1 ? <span className="lob-with">with {friend ?? `${people - 1} friends`}</span> : null}
        </Press>
    );
}

/** The other way to play, always one press away: with the people here and nobody else, or alone against the computer. While
 *  a search runs it only keeps its room, so that Cancel comes up where Play was. */
const PrivateRow = ({ looks: { mayChoose, search }, on }: { looks: LobbyLooks; on: LobbyPresses }) =>
    mayChoose || search ? (
        <Press spot="private" className="lob-private" onPress={mayChoose ? () => on.openPrivate(true) : undefined}>
            <strong>Private match or solo</strong> <span className="truck-arrow" />
        </Press>
    ) : null;

/** A guest's way out, in the place of what only the host presses. */
const Leave = ({ on }: { on: LobbyPresses }) => (
    <Press spot="back" className="lob-small" onPress={on.leave}>
        Leave
    </Press>
);

/** The private match's own ask for friends, as large as the start beside it. Where it is closed it stays and says why: a
 *  plain button then, since the engine's fades its words away. */
const Invite = ({ closed, onPress }: { closed: string | null; onPress?: (() => void) | undefined }) => (
    <div className="lob-spot" data-spot="invite">
        {closed ? (
            <button type="button" className="lob-press lob-go is-closed" aria-label={`Invite friends: ${closed}`} disabled>
                <strong>Invite</strong>
                {closed}
            </button>
        ) : (
            <Button className="lob-press lob-go" label="Invite friends" onPress={() => onPress?.()}>
                <Mark of="plus" />
                <strong>Invite</strong>
            </Button>
        )}
    </div>
);

/** The top right corner: the way out, and on a computer the settings, which a phone has in its menu. */
function Corner({ looks: { host, isPrivate }, on, isTouch }: { looks: LobbyLooks; on: LobbyPresses; isTouch: boolean }) {
    return (
        <div className="lob-top">
            {host && !isPrivate ? <Leave on={on} /> : null}
            {isTouch ? null : (
                <Press spot="settings" className="lob-small" onPress={on.settings}>
                    Settings
                </Press>
            )}
        </div>
    );
}

/** An empty place beside my truck, in the shape of the truck that would stand there. */
export const EmptyPlace = ({ onPress }: { onPress(): void }) => (
    <Button className="lob-empty" label="Invite a friend" onPress={onPress}>
        <svg viewBox="0 0 100 92" aria-hidden>
            <path d="M20 8h60l9 34 6 8v27H5V50l6-8zM13 77v11h14V77M73 77v11h14V77" />
            <path className="is-plus" d="M50 28v32M34 44h32" />
        </svg>
        <span>
            Invite<span className="lob-more"> a friend</span>
        </span>
    </Button>
);

const keys = [
    ["W A S D", "Drive"],
    ["Q E", "Slam"],
    ["Space", "Slide"],
    ["Shift", "Boost"],
    ["H", "Horn"],
] as const;

/** One thing a private match can be set to: its name, and its value between two arrows. With no choice behind it the
 *  row stays, and its value says why. */
function Setting({ spot, name, value, note, onStep }: { spot: string; name: string; value: string; note?: string; onStep?: (() => void) | undefined }) {
    return (
        <div className={`lob-set${onStep ? "" : " is-still"}`} data-spot={spot} role="group" aria-label={name}>
            <span className="lob-set-name">
                {name}
                {note ? <span className="lob-set-note">{note}</span> : null}
            </span>
            {onStep ? (
                <Button className="lob-turn" label={`${name}: last`} onPress={onStep}>
                    <span className="truck-arrow is-back" />
                </Button>
            ) : null}
            <span className="lob-set-value" role="status">
                {value}
            </span>
            {onStep ? (
                <Button className="lob-turn" label={`${name}: next`} onPress={onStep}>
                    <span className="truck-arrow" />
                </Button>
            ) : null}
        </div>
    );
}

/** What stands over the start of a private match: who drives, and why it waits. */
function readSum({ isRoyale, hasDrivers, loading, loader, back, people }: LobbyLooks): ReactNode {
    if (loading === "late") return `${loader ?? "A friend"} is still loading and joins late`;
    if (back)
        return (
            <>
                {back.name ? <span className="lob-name">{back.name}</span> : null} {back.says}
            </>
        );
    const drivers = isRoyale || hasDrivers ? countTrucks(isRoyale, people) - people : 0;
    //  Alone it is ready as it stands: nothing of a room that waits to fill.
    if (people === 1) return drivers > 0 ? `You against ${count(drivers, "computer driver", "computer drivers")}` : "Only you, no computer drivers";
    return `${people} of ${count(mostPlayers, "player", "players")}${drivers > 0 ? `, ${count(drivers, "computer driver", "computer drivers")}` : ", no computer drivers"}`;
}

/** The private match: what it is set to, over its invite and its start. Who is here stands on the road. */
function Private({ looks, on }: { looks: LobbyLooks; on: LobbyPresses }) {
    const { isRoyale, mayChoose, host, driving, isEnding, back, hasDrivers, loading, loader, noInvite } = looks;
    const { name, note } = modes[isRoyale ? 1 : 0];
    return (
        <>
            {/* In both modes, though the royale leaves no choice: the trucks stand on this block, and the camera moves with its height. */}
            <Setting spot="set-drivers" name="Computer drivers" value={isRoyale ? "Always on" : hasDrivers ? "Fill empty trucks" : "None"} onStep={mayChoose && !isRoyale ? () => on.fill(!hasDrivers) : undefined} />
            <Setting spot="set-mode" name="Mode" value={name} note={note} onStep={mayChoose ? () => on.choose(!isRoyale) : undefined} />
            <p className={`lob-sum${back && loading !== "late" ? " is-back" : ""}`}>{readSum(looks)}</p>
            <div className="lob-pair">
                <Invite closed={noInvite} onPress={on.invite} />
                {driving.length > 0 ? (
                    <Driving names={driving} />
                ) : isEnding ? (
                    <Told>The match is ending</Told>
                ) : host ? (
                    <Waiting host={host} />
                ) : loading === "held" ? (
                    <Told>
                        <span className="lob-name">{loader ?? "A friend"}</span> is still loading
                    </Told>
                ) : (
                    <Press spot="go" className="lob-go" label="Start private match" onPress={on.start}>
                        <Mark of="play" />
                        <strong>Start</strong>
                    </Press>
                )}
            </div>
        </>
    );
}

export function Lobby({ looks, on, paint, isTouch, truck, place, crew }: {
    looks: LobbyLooks;
    on: LobbyPresses;
    paint: string;
    isTouch: boolean;
    /** What the own truck is dressed with. */
    truck: ReactNode;
    /** The empty place on the road that asks for a friend, while the private match's own ask is not on the page. */
    place?: ReactNode;
    /** One row for each person here, where the picture does not show their trucks. */
    crew?: ReactNode;
}) {
    const { isPrivate, host, driving, isEnding, isNew } = looks;
    return (
        <div className={`lob${isTouch ? " is-touch" : ""}${isPrivate ? " is-private" : ""}`} style={{ "--paint": paint } as CSSProperties}>
            {isPrivate ? (
                <div className="lob-title">
                    {/* The room closes this screen for nobody while its match goes on. */}
                    {host || driving.length > 0 || isEnding ? (
                        <Leave on={on} />
                    ) : (
                        <Press spot="back" className="lob-small" onPress={() => on.openPrivate(false)}>
                            <span className="truck-arrow is-back" /> Back
                        </Press>
                    )}
                    <h1>Private match</h1>
                </div>
            ) : (
                <Logo />
            )}
            <Corner looks={looks} on={on} isTouch={isTouch} />
            {crew ? (
                <ul className="lob-crew">
                    {crew}
                </ul>
            ) : null}
            {!looks.search && !isPrivate && on.invite ? place : null}
            {isNew && !isTouch ? (
                <dl className="lob-keys">
                    {keys.map(([key, does]) => (
                        <div key={key}>
                            <dt>{key}</dt>
                            <dd>{does}</dd>
                        </div>
                    ))}
                </dl>
            ) : null}
            <div className="lob-truck" data-spot="truck">
                {truck}
            </div>
            <div className="lob-block">
                {isPrivate ? (
                    <Private looks={looks} on={on} />
                ) : (
                    <>
                        <ModeRow looks={looks} on={on} />
                        <Go looks={looks} on={on} />
                        <PrivateRow looks={looks} on={on} />
                    </>
                )}
            </div>
        </div>
    );
}

/** A match that was found, until everybody in it is here: the same block, in the same place. */
export const Gathering = ({ isRoyale, seconds, isTouch }: { isRoyale: boolean; seconds: number; isTouch: boolean }) => (
    <div className={`lob is-gathering${isTouch ? " is-touch" : ""}`}>
        <div className="lob-block">
            <Press spot="mode" className="lob-mode">
                <Row isRoyale={isRoyale} says="Waiting for players" />
            </Press>
            <div className="lob-spot lob-search" data-spot="go">
                <b role="timer">{readTime(seconds)}</b>
            </div>
        </div>
    </div>
);
