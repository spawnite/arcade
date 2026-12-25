import { defineRoom, isRoomKind, type World } from "@spawnite/engine/core";
import { makeVoice } from "./round/voice";
import { mostInRoyale } from "./royale/numbers";

/** A group's own place: its start line and its rounds. Neither kind is on a
 *  list of servers: an invite opens this one, and the queue fills the other. */
export const lobby = { listed: false };
/** A storm with whoever comes, whose rounds start by themselves. */
export const quick = { listed: false };
/** The same for a match of the royale (royale/). */
export const royaleMatch = { listed: false, maxPlayers: mostInRoyale } as const;
/** Whether a queue filled this room, whose rounds start by themselves. For the room alone: on a page it is always false,
 *  and the round says it (isQuick). */
export const isQueueRoom = (world: World) => isRoomKind(world, quick) || isRoomKind(world, royaleMatch);
/** How long a search waits for others before it leaves with whoever came. */
export const searchSeconds = 10;
/** The same for the battle royale, whose people wait on the road instead: longer than a room takes from its match to its
 *  first ask for people, so two who press together meet, and no longer. A room that asks takes a lone searcher at once. */
export const royaleSearchSeconds = 6;
export const mostPlayers = 12;
/** Whether Play on the battle royale looks for other people first. Without it the match starts at once in the lobby's
 *  own room, its friends in it and computer drivers in every other truck, as a private match does. */
export const royaleSearches: boolean = true;
/** Whether a phone may play the battle royale: the one place that says so. */
export const phonesPlayRoyale: boolean = true;

/** A build for the team's own play link, where voice has no host and its button would say so. */
const isPlayLink = !!(import.meta.env as Partial<ImportMetaEnv> | undefined)?.["VITE_ASKS"];

export const voiceChat = makeVoice({ isPublic: isQueueRoom, isPublicRoyale: (world) => isRoomKind(world, royaleMatch) });

export const room = defineRoom({
    tickRate: 60,
    minTickRate: 60,
    maxPlayers: mostPlayers,
    textChat: false,
    //  Who hears whom: round/voice.ts. A microphone starts off: hold V, or B for friends.
    voice: isPlayLink ? false : voiceChat,
    kinds: { lobby, quick, royale: royaleMatch },
    //  `mode:royale` or `mode:chase` in a link that opens the game: what its lobby opens on.
    joinHints: ["mode"],
    queues: {
        //  Nobody waits for a second person: computer drivers fill the cars, and
        //  a storm that runs asks for people to take their places (round/fill.ts).
        quick: { kind: "quick", minPlayers: 1, maxGroupSize: mostPlayers, waitForFullSeconds: searchSeconds, backfill: "manual" },
        royale: { kind: "royale", minPlayers: 1, maxGroupSize: mostPlayers, waitForFullSeconds: royaleSearchSeconds, backfill: "manual" },
    },
    //  Play opens a room of the player's own, which friends join by its
    //  invite. While the game is unlisted only this one has a link that works.
    play: { own: "lobby" },
    buttons: { quick: { queue: "royale", label: "Battle royale" } },
});
