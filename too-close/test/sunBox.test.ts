import { OrthographicCamera, Vector3 } from "three";
import { expect, it } from "vitest";
import { isInSunBox, sunBox } from "../src/views/sunBox";

it("leaves no truck out whose shadow the sun's picture holds, and most of the far ones", () => {
    const sun = new Vector3(-0.5, 0.125, -0.86).normalize();
    const middle = new Vector3(40, 3, -70);
    const camera = new OrthographicCamera(-sunBox.wide, sunBox.wide, sunBox.wide, -sunBox.wide, 1, sunBox.far);
    camera.position.copy(middle).addScaledVector(sun, sunBox.from);
    camera.lookAt(middle);
    camera.updateMatrixWorld();
    let [held, cast, all] = [0, 0, 0];
    for (let x = -500; x <= 500; x += 10)
        for (let z = -500; z <= 500; z += 10) {
            const at = new Vector3(middle.x + x, 3, middle.z + z);
            const seen = at.clone().project(camera);
            const isHeld = Math.max(Math.abs(seen.x), Math.abs(seen.y), Math.abs(seen.z)) <= 1;
            const isCasting = isInSunBox(at, middle, sun);
            if (isHeld) expect(isCasting).toBe(true);
            held += Number(isHeld);
            cast += Number(isCasting);
            all++;
        }
    expect(held).toBeGreaterThan(100);
    expect(cast / all).toBeLessThan(0.15);
});
