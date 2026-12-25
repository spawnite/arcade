// @vitest-environment node
import { PerspectiveCamera, Vector3 } from "three";
import { expect, it } from "vitest";
import { besideMenu, shiftLens } from "../src/views/camera/chase";

it("stands a truck that is watched from the lobby clear of its block, low on the right", () => {
    for (const aspect of [4 / 3, 16 / 10, 16 / 9, 21 / 9]) {
        const camera = new PerspectiveCamera(62, aspect, 0.2, 7000);
        shiftLens(camera, besideMenu);
        camera.updateProjectionMatrix();
        camera.updateMatrixWorld();
        const across = (x: number) => (new Vector3(x, 0, -8.5).project(camera).x + 1) / 2;
        expect(across(0)).toBeCloseTo(0.5 + besideMenu / 2, 3);
        expect(across(-1.2)).toBeGreaterThan(0.1);
        expect(across(1.2)).toBeLessThan(0.67);
    }
});
