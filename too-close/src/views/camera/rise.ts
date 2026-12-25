//  The driving camera goes up a little when another truck comes to where it is, so it looks over that truck's roof. It
//  does so softly: a view that shoots up with nothing pressed reads as a fault.

/** Metres it goes up, at most. */
export const highest = 0.9;
/** Seconds after a truck drives off in which nobody behind is worth it: at Go everyone drives off past everyone. */
export const stillFor = 3;
/** Seconds it looks ahead for who comes: about as long as it takes to be up. */
export const comesIn = 0.7;
/** Metres a second under which it stands, and for how many seconds: a blow that stops it for a moment is no stand. */
const stands = 3;
const standsFor = 1;
/** Up in about a second, its first and last tenth aside in two thirds of one. */
const climbs = 5;

export const makeRise = () => ({ high: 0, speed: 0 });

/** Put down anew it counts as standing, whatever clock the match has just then. */
export const makeStand = () => ({ stood: standsFor, went: 0 });
/** Whether the camera stays where it is, whoever comes by: while the truck stands, and for a while after. */
export function stepStand(stand: ReturnType<typeof makeStand>, pace: number, isGrounded: boolean, seconds: number) {
    stand.stood = isGrounded && pace < stands ? stand.stood + seconds : 0;
    stand.went = stand.stood >= standsFor ? 0 : stand.went + seconds;
    return stand.went < stillFor;
}

/** The nearest another truck gets to the eye within that time, on the ground, both going on as they do. */
export function readNearest(x: number, z: number, vx: number, vz: number) {
    const fast = vx * vx + vz * vz;
    const when = fast > 0.01 ? Math.min(comesIn, Math.max(0, -(x * vx + z * vz) / fast)) : 0;
    return Math.hypot(x + vx * when, z + vz * when);
}

/** It starts and stops softly, and comes down as slowly as `falls` says, or it bobs each time somebody closes in. */
export function stepRise(rise: ReturnType<typeof makeRise>, wanted: number, seconds: number, falls: number) {
    const to = Math.min(highest, Math.max(0, wanted));
    const quick = to > rise.high ? climbs : falls;
    const step = Math.min(seconds, 0.05);
    rise.speed += ((to - rise.high) * quick * quick - rise.speed * 2 * quick) * step;
    rise.high = Math.max(0, rise.high + rise.speed * step);
    return rise.high;
}

/** Half a truck's length and width and its height with the luggage, and the way it goes in a picture or two. */
const [long, wide, tall] = [2.9, 1.5, 2.4];

/** Whether the eye is inside a truck: it is not drawn then, or its inside fills the picture. */
export function isInside(eye: { x: number; y: number; z: number }, truck: { x: number; y: number; z: number }, yaw: number) {
    const [x, z] = [eye.x - truck.x, eye.z - truck.z];
    const along = x * Math.sin(yaw) + z * Math.cos(yaw);
    const across = x * Math.cos(yaw) - z * Math.sin(yaw);
    return Math.abs(along) < long && Math.abs(across) < wide && eye.y - truck.y < tall;
}
