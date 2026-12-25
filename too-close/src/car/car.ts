import {
    control,
    ControlledTrait,
    createQuery,
    defineTrait,
    grantPredicted,
    Reach,
    readControlled,
    readGameSeconds,
    readLocalPlayer,
    setTrait,
    Simulation,
    spawn,
    teleport,
    TransformTrait,
    type AuthoritativeStep,
    type Entity,
    type JoinStep,
    type World,
} from "@spawnite/engine/core";
import { Quaternion, Vector3 } from "three";
import { StandingTrait } from "../round/roundRecord";
import { makeCarState, type CarState } from "./drive";
import { driving } from "./inputs";

const loose = 0.06;

/** A car's whole moving state: the room and its driver's page both step it,
 *  and every page draws it. */
export const CarTrait = defineTrait(
    "stormCar",
    {
        position: () => new Vector3(),
        velocity: () => new Vector3(),
        yaw: 0,
        yawRate: 0,
        steer: 0,
        mode: 0,
        modeAt: -10,
        boost: 1,
        isBoosting: false,
        isBoostSpent: false,
        isDrifting: false,
        loose: 0,
        slamAt: -1,
        slamSide: 0,
        slamLanded: false,
        shovedAt: -10,
        shovedBy: -1,
        liftStorm: 0,
        liftAngle: 0,
        liftRadius: 0,
        tumbleTurns: 0,
        flightSeconds: 1,
        rolls: 0,
        leans: 0,
        held: 0,
        at: 0,
    },
    {
        predicted: {
            tolerance: {
                position: 0.35,
                velocity: 0.8,
                yaw: 0.03,
                yawRate: 0.1,
                steer: loose,
                modeAt: 0.02,
                boost: loose,
                loose,
                slamAt: 0.02,
                liftAngle: 0.05,
                liftRadius: 0.5,
                flightSeconds: 0.1,
                leans: 0.3,
                held: 0.3,
                at: 0.02,
            },
        },
        reach: Reach.Everyone,
        anyEntity: true,
    },
);

/** A car's horn, which the room and its driver's page both step. */
export const HornTrait = defineTrait(
    "horn",
    {
        /** The game second it last began to sound. */
        honkedAt: -10,
        /** The game second it was let go: before the one above while it sounds on. */
        hornOffAt: -10,
        /** Which keys are down and had their say: 1 the horn's, 2 the drift's. */
        down: 0,
    },
    { predicted: true, reach: Reach.Everyone, anyEntity: true },
);

export const drivenCars = createQuery(CarTrait, TransformTrait);
export const allCars = createQuery(CarTrait, StandingTrait);
export const drawnCars = createQuery(CarTrait, StandingTrait, HornTrait);

const up = new Vector3(0, 1, 0);
export const yawToRotation = (yaw: number, into: Quaternion) =>
    into.setFromAxisAngle(up, yaw);

export function spawnCar(
    step: AuthoritativeStep | JoinStep,
    place: { x: number; z: number; yaw: number },
    standing: { seat: number; name: string; paint: number; body: number; isPerson: boolean } & Parameters<typeof StandingTrait>[0],
    /** How often a second the room sends it, for one that no person drives. Left out, at every step. */
    sendsPerSecond?: number,
): Entity {
    const state = makeCarState(place.x, place.z, place.yaw);
    return spawn(step, {
        position: state.position.clone(),
        rotation: yawToRotation(place.yaw, new Quaternion()),
        traits: [CarTrait(state), HornTrait, StandingTrait(standing)],
        ...(sendsPerSecond && { sendsPerSecond }),
    });
}

/** Another car in the place of this one, just as it is, but sent at every step: how often is settled as a car is made. */
export function spawnTwin(step: AuthoritativeStep, car: Entity): Entity {
    const { position, velocity, ...state } = car.get(CarTrait)!;
    return spawn(step, {
        position: position.clone(),
        rotation: yawToRotation(state.yaw, new Quaternion()),
        traits: [CarTrait({ ...state, position: position.clone(), velocity: velocity.clone() }), HornTrait({ ...car.get(HornTrait)! }), StandingTrait({ ...car.get(StandingTrait)! })],
    });
}

export function takeWheel(
    step: AuthoritativeStep | JoinStep,
    player: Entity,
    car: Entity,
) {
    control(step, player, car, {
        simulation: Simulation.Predicted,
        context: driving.contexts.car,
        viewTarget: true,
        poseTolerance: { position: 0.4, rotationRadians: 0.05 },
        smoothing: { snapDistance: 14 },
    });
}

/** Writes `value` into a car from a rule that runs on the room alone. */
export function setCarFromRoom(
    step: AuthoritativeStep,
    car: Entity,
    value: Partial<CarState>,
) {
    if (car.has(ControlledTrait)) grantPredicted(step, car, CarTrait, value);
    else setTrait(step, car, CarTrait, value);
}

/** A computer driver's horn: a tap, from the room alone. */
export function tapHorn(step: AuthoritativeStep, car: Entity) {
    const now = readGameSeconds(step);
    const value = { honkedAt: now, hornOffAt: now };
    if (car.has(ControlledTrait)) grantPredicted(step, car, HornTrait, value);
    else setTrait(step, car, HornTrait, value);
}

export function resetCar(
    step: AuthoritativeStep,
    car: Entity,
    place: { x: number; z: number; yaw: number },
) {
    const state = makeCarState(place.x, place.z, place.yaw);
    teleport(step, car, {
        position: state.position.clone(),
        rotation: yawToRotation(place.yaw, new Quaternion()),
    });
    setCarFromRoom(step, car, state);
}

export function readLocalCar(world: World): Entity | undefined {
    const player = readLocalPlayer(world);
    if (!player) return undefined;
    const [car] = readControlled(world, player, CarTrait);
    return car;
}
