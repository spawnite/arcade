// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { PerspectiveCamera, Vector3 } from "three";
import { expect, it } from "vitest";
import { readHeight } from "../src/world/land";
import { applyLook, isLooking, makeLook, meant, pushLook, stays, stepLook } from "../src/views/camera/look";

const play = (look: ReturnType<typeof makeLook>, seconds: number, isFree = true, speed = 20) => {
    for (let at = 0; at < seconds; at += 1 / 60) stepLook(look, 1 / 60, isFree, speed);
};
const place = () => {
    const camera = new PerspectiveCamera(60, 16 / 9);
    camera.position.set(0, 40, 9);
    camera.lookAt(0, 38, 0);
    return camera;
};
const truck = new Vector3(0, 38, 0);

it("turns by all the mouse asked for in the very next picture, however fast the pictures come", () => {
    for (const rate of [30, 60, 144]) {
        const look = makeLook();
        let asked = 0;
        for (const push of [300, 1, -40, 7, 0, 90]) {
            pushLook(look, push, push / 10);
            asked += push * 0.0036;
            stepLook(look, 1 / rate, true, 20);
            expect(look.yaw).toBeCloseTo(asked, 6);
            expect(look.pitch).toBeCloseTo(asked / 10, 6);
        }
        //  And it stands still at once: nothing glides on after the hand.
        for (let at = 0; at < 1; at += 1 / rate) stepLook(look, 1 / rate, true, 20);
        expect(look.yaw).toBeCloseTo(asked, 6);
    }
});

it("loses nothing of a slow hand's first pixels", () => {
    const look = makeLook();
    for (let i = 1; i <= 60; i++) {
        pushLook(look, 1, 0);
        stepLook(look, 1 / 60, true, 20);
        expect(look.yaw / 0.0036).toBeCloseTo(i, 6);
    }
});

it("never pulls back while the hand is still on its way, however slowly", () => {
    //  Pixels a second. The slowest gives a pixel every sixth of a second.
    for (const speed of [6, 15, 40, 100]) {
        const look = makeLook();
        let [sent, last] = [0, 0];
        for (let picture = 1; sent < 60; picture++) {
            const upTo = Math.floor((speed * picture) / 60);
            if (upTo > sent) pushLook(look, upTo - sent, 0);
            sent = upTo;
            stepLook(look, 1 / 60, true, 20);
            expect(look.yaw).toBeGreaterThanOrEqual(last);
            expect(look.yaw).toBeCloseTo(sent * 0.0036, 6);
            last = look.yaw;
        }
    }
});

it("goes straight home after a bump of the desk, to the tilt it had", () => {
    for (const tilt of [0, 0.144]) {
        const look = makeLook();
        if (tilt) {
            pushLook(look, 0, tilt / 0.0036);
            play(look, 4);
        }
        for (let i = 0; i < 8; i++) {
            pushLook(look, meant - 4, meant - 5);
            play(look, 1 / 60);
            const bumped = look.yaw;
            expect(bumped).toBeGreaterThan(0);
            play(look, 0.75);
            expect(look.yaw).toBeLessThan(bumped * 0.75);
            play(look, 4);
            expect(look.yaw).toBe(0);
            expect(look.pitch).toBeCloseTo(tilt, 2);
        }
    }
});

it("turns right with the mouse, the truck where it was in the picture, and comes back once the mouse rests", () => {
    const look = makeLook();
    for (let i = 0; i < 20; i++) pushLook(look, 15, 0);
    play(look, 0.4);
    expect(look.yaw).toBeGreaterThan(0.9);
    const camera = place();
    applyLook(camera, truck, look);
    //  Looking to the right stands the eye to the left of the truck.
    expect(camera.position.x).toBeLessThan(-5);
    camera.updateMatrixWorld();
    const seen = truck.clone().project(camera);
    const still = place();
    still.updateMatrixWorld();
    expect(seen.distanceTo(truck.clone().project(still))).toBeLessThan(0.001);
    play(look, stays - 0.45);
    expect(look.yaw).toBeGreaterThan(0.9);
    play(look, 6);
    expect([look.yaw, look.pitch]).toEqual([0, 0]);
});

it("looks down from over the truck with the mouse pulled back, and never past the top or under the ground", () => {
    const look = makeLook();
    for (let i = 0; i < 100; i++) pushLook(look, 0, 20);
    play(look, 0.5);
    expect(look.pitch).toBeGreaterThan(0.6);
    expect(look.pitch).toBeLessThan(0.9);
    const camera = place();
    applyLook(camera, truck, look);
    expect(camera.position.y).toBeGreaterThan(43);
    for (let i = 0; i < 200; i++) pushLook(look, 0, -20);
    play(look, 0.5);
    expect(look.pitch).toBeGreaterThan(-0.5);
    const low = place();
    applyLook(low, truck, look);
    expect(low.position.y).toBeGreaterThanOrEqual(readHeight(low.position.x, low.position.z) + 0.79);
});

it("lets go at once on the start line", () => {
    const look = makeLook();
    for (let i = 0; i < 20; i++) pushLook(look, 15, 0);
    play(look, 0.2);
    play(look, 2, false);
    expect(look.yaw).toBe(0);
});

const turned = (by = 20) => {
    const look = makeLook();
    for (let i = 0; i < by; i++) pushLook(look, 15, 0);
    play(look, 0.4);
    return look;
};
/** Seconds and the fastest turn of the way home, to a tenth of the look. */
const homeward = (look: ReturnType<typeof makeLook>, speed = 20) => {
    const from = look.yaw;
    let [seconds, fastest, first] = [0, 0, 0];
    for (; look.yaw > from / 10 && seconds < 9; seconds += 1 / 60) {
        const was = look.yaw;
        stepLook(look, 1 / 60, true, speed);
        const pace = (was - look.yaw) * 60;
        if (seconds < 0.05) first = pace;
        fastest = Math.max(fastest, pace);
    }
    return { seconds, fastest, first };
};

it("holds a look for as long as the mouse goes on a little, and goes home under a hand that only lies on it", () => {
    const look = turned();
    for (let i = 0; i < 10; i++) {
        pushLook(look, i % 2 ? 6 : -6, 0);
        play(look, 1);
    }
    expect(look.yaw).toBeGreaterThan(0.9);
    for (let i = 0; i < 10; i++) {
        pushLook(look, i % 2 ? 1 : -1, 0);
        play(look, 1);
    }
    expect(Math.abs(look.yaw)).toBeLessThan(0.02);
});

it("is most of the way home in a second and a half, begins gently and never whirls", () => {
    const look = turned();
    play(look, stays - 0.4);
    const { seconds, fastest, first } = homeward(look);
    expect(seconds).toBeGreaterThan(1.2);
    expect(seconds).toBeLessThan(1.8);
    expect(first).toBeLessThan(fastest / 2);
    //  A look right behind takes longer and turns no faster than 120 degrees a second.
    const far = turned(80);
    play(far, stays - 0.4);
    expect(homeward(far).fastest).toBeLessThan(2.15);
});

it("stops on its way home where the mouse moves again, with no jump", () => {
    const look = turned();
    play(look, stays + 0.3);
    const was = look.yaw;
    expect(was).toBeLessThan(1);
    pushLook(look, 4, 0);
    play(look, stays - 0.2);
    expect(Math.abs(look.yaw - was)).toBeLessThan(0.08);
});

it("stays turned while the truck stands or backs up, and begins slowly as it pulls away", () => {
    for (const speed of [0, 3, -12]) {
        const look = turned();
        play(look, 10, true, speed);
        expect(look.yaw).toBeGreaterThan(0.9);
    }
    const slow = turned();
    play(slow, stays - 0.4);
    expect(homeward(slow, 5.5).seconds).toBeGreaterThan(3);
});

it("keeps the tilt a player chose, and eases only a far one", () => {
    const look = turned();
    pushLook(look, 0, 40);
    play(look, 9);
    expect(look.yaw).toBe(0);
    expect(look.pitch).toBeCloseTo(0.144, 2);
    for (let i = 0; i < 20; i++) pushLook(look, 1, 15);
    play(look, 9);
    expect(look.pitch).toBeCloseTo(0.21, 2);
});

it("holds for as long as the right button is down", () => {
    const look = turned();
    look.isHeld = true;
    play(look, 20);
    expect(look.yaw).toBeGreaterThan(0.9);
    look.isHeld = false;
    play(look, 7);
    expect(look.yaw).toBe(0);
});

it("is out of the keys' reach, and the keys and the room are out of its reach", () => {
    //  The truck steers by its own nose: nothing that drives it knows a camera.
    const read = (path: string): string[] => readdirSync(path, { withFileTypes: true }).flatMap((file) => (file.isDirectory() ? read(`${path}/${file.name}`) : [readFileSync(`${path}/${file.name}`, "utf8")]));
    const drives = [...read("src/car"), ...read("src/round"), readFileSync("src/room.ts", "utf8")];
    expect(drives.length).toBeGreaterThan(5);
    expect(drives.filter((text) => /views\/camera|useThree|myLook/.test(text))).toEqual([]);
    expect(readFileSync("src/views/camera/look.ts", "utf8")).not.toMatch(/keydown|keyup|useInput|readInput/);
});

it("goes all the way round and on, and comes home the shorter way with no jump", () => {
    //  A turn and three quarters to the right: a quarter more to the right is home.
    for (const way of [1, -1]) {
        const look = makeLook();
        const camera = () => {
            const view = place();
            applyLook(view, truck, look);
            return view.position;
        };
        let last = camera();
        let farthest = 0;
        let most = 0;
        const step = () => {
            stepLook(look, 1 / 60, true, 20);
            const now = camera();
            farthest = Math.max(farthest, now.distanceTo(last));
            last = now;
        };
        while (Math.abs(look.yaw) < Math.PI * 3.5) {
            pushLook(look, way * 12, 0);
            step();
        }
        for (let at = 0; at < stays - 0.1; at += 1 / 60) step();
        expect(Math.abs(look.yaw)).toBeGreaterThan(Math.PI * 3.4);
        farthest = 0;
        for (let at = 0; at < 6; at += 1 / 60) {
            step();
            if (at > 0.2) most = Math.max(most, look.yaw * way);
        }
        expect(look.yaw).toBe(0);
        //  It never went back over the straight-behind side.
        expect(most).toBeLessThan(0.01);
        //  At the most 120 degrees a second round a truck 9 m off: a third of a metre a picture.
        expect(farthest).toBeLessThan(0.36);
    }
});

it("looks for a held mouse or a press on the picture, and only while the player drives", () => {
    const press = { pointerType: "mouse", buttons: 1 };
    const bare = { pointerType: "mouse", buttons: 0 };
    expect(isLooking(bare, true, true, true)).toBe(true);
    expect(isLooking(press, true, false, true)).toBe(true);
    //  A free mouse, a menu's slider, the final board and the lobby, and a finger.
    expect(isLooking(bare, true, false, true)).toBe(false);
    expect(isLooking(press, true, false, false)).toBe(false);
    expect(isLooking(press, false, false, true)).toBe(false);
    expect(isLooking({ pointerType: "touch", buttons: 1 }, true, false, true)).toBe(false);
});
