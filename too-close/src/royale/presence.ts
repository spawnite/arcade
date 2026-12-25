import { definePlugin, defineSystem, isRoomKind, Phase, PresenceTrait, readTrait, setPresence, type AuthoritativeStep } from "@spawnite/engine/core";
import { CarTrait } from "../car/car";
import { royaleMatch } from "../room";
import { StandingTrait } from "../round/roundRecord";
import { readRealPeople, readTruck } from "./seats";

//  Where a person's voice comes from in a match among strangers: their truck, until it is out (round/voice.ts).

function standPeople(step: AuthoritativeStep) {
    if (!isRoomKind(step.world, royaleMatch)) return;
    for (const player of readRealPeople(step.world)) {
        const truck = readTruck(step.world, player);
        const stands = truck?.has(CarTrait) && !truck.get(StandingTrait)!.isOut ? truck : null;
        if ((readTrait(player, PresenceTrait)?.entity ?? null) !== stands) setPresence(step, player, stands);
    }
}

export const presence = definePlugin(() => ({
    name: "presence",
    systems: [defineSystem({ name: "standPeople", phase: Phase.Rules, run: standPeople })],
}));
