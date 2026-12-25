import { defineVoiceChat, PlayerTrait, PresenceTrait, readPlayers, readTrait, Role, VoiceAttenuation, voiceChannel, type Entity, type World } from "@spawnite/engine/core";
import { readGroup } from "./way";

/** What a driver without a truck on the land reads who talks with no friend in the match: until then the microphone looks
 *  as ever. 80 characters at most, as the next. */
export const outOfReach = "Only friends you came with hear you now";
/** What the voice panel says of Nearby where a voice needs no nearness. */
export const notByDistance = "Not used in this room";

/** Metres to which a truck is heard in full, and at which it is silent. The trucks of one storm are 13 to 31 m apart in
 *  the middle and 90% of them within 60 to 80, so Nearby is one's own storm and no other. */
export const nearby = { minDistance: 15, maxDistance: 80, attenuation: VoiceAttenuation.Linear };

/** Whether this person drives in a match among strangers (royale/presence.ts). Whoever does not is nowhere, so Nearby never
 *  reaches them. */
const isIn = (player: Entity) => !!readTrait(player, PresenceTrait)?.entity?.isAlive();
const isPerson = (player: Entity) => readTrait(player, PlayerTrait)?.role !== Role.Bot;
const hasCompany = (world: World, player: Entity) => readPlayers(world).some((other) => other !== player && isPerson(other));
const hasFriend = (world: World, player: Entity) => readGroup(player) !== "" && readPlayers(world).some((other) => other !== player && readGroup(other) === readGroup(player));

/** Who hears whom. In a public battle royale (`isPublicRoyale`) V carries a voice to the trucks around, from where its
 *  truck is, and to the friends one came with wherever they are. Whoever is out speaks with friends only. In every other
 *  room V carries it to everybody. B carries it to friends alone: in a match of the queue (`isPublic`) those one came
 *  with, in a lobby everybody. */
export const makeVoice = ({ isPublic, isPublicRoyale }: { isPublic: (world: World) => boolean; isPublicRoyale: (world: World) => boolean }) => {
    //  Nobody has a group of one: a phone then offers no Friends to switch to.
    const friendsOf = (world: World, player: Entity) => (hasFriend(world, player) ? readGroup(player) : undefined);
    return defineVoiceChat({
        channels: {
            nearby: voiceChannel({
                label: "Near",
                talkAction: "pushToTalk",
                proximity: nearby,
                canSend: (world, speaker) => (isPublicRoyale(world) ? isIn(speaker) || outOfReach : notByDistance),
            }),
            //  The app writes a key's first two labels beside it in every room, "V Near, Friends +1" and "B Friends only",
            //  and by each speaker's name the label of the channel they are heard on: a stranger's is never Friends.
            friends: voiceChannel({ label: "Friends", talkAction: "pushToTalk", groupBy: (world, player) => (isPublicRoyale(world) ? friendsOf(world, player) : undefined) }),
            everyone: voiceChannel({ label: "Everyone", talkAction: "pushToTalk", groupBy: (world) => (isPublicRoyale(world) ? undefined : "everybody") }),
            only: voiceChannel({ label: "Friends only", talkAction: "pushToTalkGroup", groupBy: (world, player) => (isPublic(world) ? friendsOf(world, player) : hasCompany(world, player) ? "everybody" : undefined) }),
        },
    });
};
