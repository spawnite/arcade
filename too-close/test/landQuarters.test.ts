import { PerspectiveCamera } from "three";
import { expect, it } from "vitest";
import { pickQuarters } from "../src/views/land/landView";
import { isLandInSight, lookFrom } from "../src/views/land/seen";

it("draws every quarter of the land that is in the picture, in one run", () => {
    for (let which = 0; which < 16; which++) {
        const isSeen = [1, 2, 4, 8].map((bit) => (which & bit) > 0);
        const [from, long] = pickQuarters(isSeen);
        const drawn = Array.from({ length: long }, (_, at) => (from + at) % 4);
        for (const [quarter, is] of isSeen.entries()) if (is) expect(drawn).toContain(quarter);
        const many = isSeen.filter(Boolean).length;
        const isAcross = many === 2 && isSeen[0] === isSeen[2];
        expect(long).toBe(isAcross ? 3 : many);
    }
});

it("takes no land for out of the picture that a corner or a middle of it is in", () => {
    const camera = new PerspectiveCamera(62, 16 / 9, 0.1, 6000);
    for (let turn = 0; turn < 24; turn++)
        for (const down of [-0.3, 0, 0.6]) {
            camera.position.set(12, 3, -40);
            camera.rotation.set(-down, (turn / 24) * Math.PI * 2, 0, "YXZ");
            //  Read before anything else brings the camera's matrix up to date.
            lookFrom(camera);
            camera.updateMatrixWorld();
            for (let x = -400; x <= 400; x += 50)
                for (let z = -400; z <= 400; z += 50) {
                    const spot = camera.position.clone().set(x, 0, z).project(camera);
                    const isIn = Math.abs(spot.x) <= 1 && Math.abs(spot.y) <= 1 && Math.abs(spot.z) <= 1;
                    if (isIn) expect(isLandInSight(x - 20, z - 20, x + 20, z + 20)).toBe(true);
                }
        }
});
