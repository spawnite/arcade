// @vitest-environment node
import { Vector3 } from "three";
import { expect, it } from "vitest";
import { readGhost } from "../src/views/car/carsView";
import type { ShownCar } from "../src/views/scene";

const at = (x: number, z: number, isOut: boolean) => ({ position: new Vector3(x, 20, z), isOut }) as ShownCar;
const eye = new Vector3(0, 21, 10);

it("thins whoever the funnel takes with my truck where they hide it, and never mine", () => {
    const mine = at(0, 0, true);
    //  Beside it, nearer to the lens, right before the lens, and well off to one side.
    const [beside, before, close, aside] = [at(3, 1, true), at(1, 5, true), at(-2, 9, true), at(14, 0, true)];
    const cars = [mine, beside, before, close, aside];
    expect(cars.map((car) => readGhost(car, cars, mine, eye))).toEqual([0, 1, 1, 1, 0]);
    //  Behind it a truck hides nothing.
    expect(readGhost(at(0, -10, true), cars, mine, eye)).toBe(0);
});

it("thins those who are out beside one who drives on, and leaves them alone among themselves for whoever drives", () => {
    const mine = at(0, 0, false);
    const [out, far, other] = [at(3, 1, true), at(0, 30, true), at(2, 30, true)];
    const cars = [mine, out, far, other];
    expect(cars.map((car) => readGhost(car, cars, mine, eye))).toEqual([0, 1, 0, 0]);
});
