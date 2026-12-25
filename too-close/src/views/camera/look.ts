import { type PerspectiveCamera, Quaternion, Vector3 } from "three";
import { readHeight } from "../../world/land";

//  The mouse turns the view round the truck, and it comes back behind it once
//  the mouse has rested. Never turned, it is nothing: the driver's camera
//  stands as it is. The keys know nothing of it, and it knows nothing of them.
//  The view turns with the hand, one to one and in the next picture: only the
//  way home is eased, and how the camera follows the truck (chase.ts).

export interface Look {
    /** Radians the view is turned by, to the right and from above. To the side it goes round and round. */
    yaw: number;
    pitch: number;
    /** The tilt it goes home to. */
    tilt: number;
    /** How fast each goes home, in radians a second. */
    yawPace: number;
    pitchPace: number;
    /** Seconds since the mouse last moved. */
    rested: number;
    /** Page pixels of the push under way, and seconds since the mouse stirred at all. */
    nudged: number;
    stilled: number;
    /** The right button is down, which holds the view. */
    isHeld: boolean;
    /** The push was no bump, so the view stays a while before it goes home. */
    isMeant: boolean;
}

export const makeLook = (): Look => ({ yaw: 0, pitch: 0, tilt: 0, yawPace: 0, pitchPace: 0, rested: Infinity, nudged: 0, stilled: Infinity, isHeld: false, isMeant: false });

/** Page pixels the mouse goes before the view stays where it was turned: a bumped desk is less, and goes straight home. */
export const meant = 14;
/** The same for a view that stays already, to hold it on: a hand that only lies on the mouse is less. */
const keeps = 3;
/** Seconds without a push that end one. */
const pushEnds = 0.25;
/** Seconds the view stays where it was turned once the mouse rests. */
export const stays = 1.5;
const radiansPerPixel = 0.0036;
/** From under the truck's roof, for the funnel's top, to high over it. */
const lowest = -0.45;
const highest = 0.85;
/** The tilt that a player keeps, and the one too small to be meant. */
const keptTilt = 0.21;
const noTilt = 0.04;
/** Nine tenths of the way home in a second and a half, and never a whirl. */
const returns = 2.6;
const quickest = 2.1;
/** Metres a second forward where the way home begins, and where it is at full pace. */
const rolls = 4.2;
const runs = 8.4;

export function pushLook(look: Look, x: number, y: number, speed = 1) {
    if (look.stilled > pushEnds) look.nudged = 0;
    look.stilled = 0;
    look.nudged += Math.hypot(x, y);
    if (look.nudged > (look.isMeant ? keeps : meant)) {
        look.isMeant = true;
        look.rested = 0;
    }
    if (!look.isMeant || look.rested === 0) look.yawPace = look.pitchPace = 0;
    look.yaw += x * radiansPerPixel * speed;
    look.pitch = Math.max(lowest, Math.min(highest, look.pitch + y * radiansPerPixel * speed));
}

/** The way home from `off`, eased at both ends. */
function goHome(off: number, pace: number, seconds: number, returning: number): [off: number, pace: number] {
    const next = Math.max(-quickest, Math.min(quickest, pace - (off * returning + pace * 2) * returning * seconds));
    const left = off + next * seconds;
    return left * off <= 0 || Math.abs(left) < 0.002 ? [0, 0] : [left, next];
}

/** `isFree` is false where the game holds the camera itself, such as on the
 *  start line. `forward` is the truck's speed the way its nose points: standing
 *  or backing up, the view stays where the player turned it. */
export function stepLook(look: Look, seconds: number, isFree: boolean, forward: number) {
    look.stilled += seconds;
    look.rested = look.isHeld ? 0 : look.rested + seconds;
    //  Nothing pulls against a hand that moves: a bump goes home once the mouse is still again.
    const goesHome = look.rested > stays && (look.isMeant || look.stilled > pushEnds);
    if (!isFree || goesHome) {
        //  Whole turns made are dropped, so nothing moves and the shorter way is left.
        look.yaw -= Math.round(look.yaw / (Math.PI * 2)) * Math.PI * 2;
    }
    if (!isFree) {
        look.isMeant = false;
        look.tilt = 0;
        [look.yaw, look.yawPace] = goHome(look.yaw, look.yawPace, seconds, returns * 2);
        [look.pitch, look.pitchPace] = goHome(look.pitch, look.pitchPace, seconds, returns * 2);
    } else if (goesHome) {
        //  Up and down it stays as the player put it, short of the far ends.
        if (look.isMeant) look.tilt = Math.abs(look.pitch) < noTilt ? 0 : Math.max(-keptTilt, Math.min(keptTilt, look.pitch));
        const time = seconds * Math.max(0, Math.min(1, (forward - rolls) / (runs - rolls)));
        [look.yaw, look.yawPace] = goHome(look.yaw, look.yawPace, time, returns);
        const [over, pace] = goHome(look.pitch - look.tilt, look.pitchPace, time, returns);
        look.pitch = look.tilt + over;
        look.pitchPace = pace;
        if (look.yaw === 0 && over === 0) look.isMeant = false;
    }
}

const up = new Vector3(0, 1, 0);
const across = new Vector3();
const turn = new Quaternion();
const tip = new Quaternion();

/** Swings the whole camera round the truck, which keeps its place in the picture. */
export function applyLook(camera: PerspectiveCamera, truck: Vector3, look: Look) {
    if (look.yaw === 0 && look.pitch === 0) return;
    turn.setFromAxisAngle(up, -look.yaw);
    across.set(1, 0, 0).applyQuaternion(camera.quaternion).applyQuaternion(turn).setY(0).normalize();
    turn.premultiply(tip.setFromAxisAngle(across, -look.pitch));
    camera.position.sub(truck).applyQuaternion(turn).add(truck);
    camera.quaternion.premultiply(turn);
    const floor = readHeight(camera.position.x, camera.position.z) + 0.8;
    if (camera.position.y < floor) camera.position.y = floor;
}

export const myLook = makeLook();

/** Whether a move of the mouse is a look. While the player drives the mouse is
 *  held in the window (hud/ChaseHud.tsx). Where the browser does not hold it, a
 *  button pressed on the picture itself looks, never one on a menu over it. */
export function isLooking(move: { pointerType: string; buttons: number }, isDriving: boolean, isCaptured: boolean, isOnPicture: boolean) {
    return isDriving && move.pointerType === "mouse" && (isCaptured || (move.buttons !== 0 && isOnPicture));
}

export function listenToMouse(readIsDriving: () => boolean, readSpeed: () => { speed: number; isInverted: boolean }) {
    const onMove = (event: PointerEvent) => {
        if (!isLooking(event, readIsDriving(), !!document.pointerLockElement, event.target instanceof HTMLCanvasElement)) return;
        const { speed, isInverted } = readSpeed();
        pushLook(myLook, event.movementX, isInverted ? -event.movementY : event.movementY, speed);
    };
    const onButton = (event: MouseEvent) => {
        if (event.button === 2) myLook.isHeld = event.type === "mousedown";
    };
    const letGo = () => {
        myLook.isHeld = false;
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("mousedown", onButton);
    window.addEventListener("mouseup", onButton);
    window.addEventListener("blur", letGo);
    return () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("mousedown", onButton);
        window.removeEventListener("mouseup", onButton);
        window.removeEventListener("blur", letGo);
        letGo();
    };
}
