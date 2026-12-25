import { addTrait, createQuery, definePlugin, defineSystem, isPageLoaded, Phase, readEach, readGameSeconds, readTrait, removeTrait, setTrait, type AuthoritativeStep, type Entity, type PlayerEntity } from "@spawnite/engine/core";
import { DriverTrait } from "../bots/bots";
import { restMind } from "../bots/think";
import { AutoTrait, LateTrait } from "../car/cars";
import { isHeld } from "../round/maker";
import { findRound, isMatchOn, readRound, RoundPhase, StandingTrait } from "../round/roundRecord";
import { readRealPeople, readTruck, setNerve, TruckTrait } from "./seats";

//  A person has their truck of the match from the step they come in, and a computer driver has its wheel until their page
//  shows the road, or while their connection is gone: so it never stands, is paid as any other, and nobody is out before
//  they could drive.

const autos = createQuery(AutoTrait);

/** Whether that person is here and their page shows the road, or is about to. */
export const isShowing = (step: AuthoritativeStep, player: PlayerEntity) => {
    if (isHeld(player)) return false;
    const truck = readTruck(step.world, player);
    return isPageLoaded(step, player) || !!(truck && readTrait(truck, LateTrait)?.isShowing);
};

function driveLoading(step: AuthoritativeStep) {
    const round = readRound(findRound(step.world));
    const isRunning = isMatchOn(round) && round!.leg >= 0 && round!.phase !== RoundPhase.Over;
    const driven = new Set<Entity>();
    for (const player of readRealPeople(step.world)) {
        const truck = readTruck(step.world, player);
        const standing = truck?.get(StandingTrait);
        const has = player.has(DriverTrait);
        if (!isRunning || !truck || !standing || standing.isOut || isShowing(step, player)) {
            if (has) removeTrait(step, player, DriverTrait);
            continue;
        }
        driven.add(truck);
        //  Whoever comes back does so with a page that has shown nothing yet.
        const late = truck.get(LateTrait);
        if (!late) addTrait(step, truck, LateTrait, { cameAt: readGameSeconds(step) });
        else if (isHeld(player) && (late.isShowing || late.seenAt > 0)) setTrait(step, truck, LateTrait, { cameAt: readGameSeconds(step), isShowing: false, seenAt: 0 });
        if (has) continue;
        addTrait(step, player, DriverTrait, { ...restMind, chases: standing.storm });
        setNerve(step, player, truck.get(TruckTrait)?.order ?? 0);
    }
    const free: Entity[] = [];
    readEach(step.world, autos, (_, truck) => {
        if (!driven.has(truck)) free.push(truck);
    });
    for (const truck of free) removeTrait(step, truck, AutoTrait);
}

export const loading = definePlugin(() => ({
    name: "royale-loading",
    systems: [defineSystem({ name: "driveLoading", phase: Phase.Rules, run: driveLoading })],
}));
