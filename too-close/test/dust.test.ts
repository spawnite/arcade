import { Matrix4, Quaternion, Vector3 } from "three";
import type { InstancedBufferGeometry, Mesh } from "three/webgpu";
import { afterEach, expect, it, vi } from "vitest";
import { stepBoost } from "../src/views/effects/boost";
import { stepCarEffects } from "../src/views/effects/carEffects";
import { particleClock } from "../src/views/effects/particles";
import { readUnder, setThick, soil } from "../src/views/effects/soil";
import { shown, type ShownCar } from "../src/views/scene";
import { readHeight } from "../src/world/land";

vi.mock("../src/views/car/carsView", async (load) => ({ ...(await load<object>()), readBody: () => new Matrix4() }));

const yaw = 3.38;
const middle = { x: 83.8, z: -322 };
const cars = Array.from({ length: 8 }, (_, seat) => ({
    ...{ entity: {}, seat, mode: 0, modeAge: 9, body: 0, paint: 0, honkedAt: 0, honkAge: 99, above: 0, landedAge: 99, blowAge: 99, struckAge: 99, slamAge: 99, shovedAge: 99, contactAge: 99 },
    ...{ contactSpeed: 0, loose: 0, distance: 70, slide: 0, speed: 42, yaw, yawRate: 0, boost: 1, isBoosting: true, isDrifting: false },
    position: new Vector3(),
    velocity: new Vector3(-Math.sin(yaw), 0, -Math.cos(yaw)).multiplyScalar(42),
    rotation: new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yaw),
})) as unknown as ShownCar[];

afterEach(() => {
    vi.restoreAllMocks();
    setThick(1);
});

it.each([
    ["a computer", 1],
    ["a phone", 1.8],
])("eight boosting together over dry ground: %s takes no puff away while it can be seen", (_, thick) => {
    vi.spyOn(shown, "cars", "get").mockReturnValue(cars);
    vi.spyOn(shown, "mine", "get").mockReturnValue(cars[0]);
    setThick(thick);
    shown.delta = 1 / 60;
    const { geometry } = soil.children[2] as Mesh<InstancedBufferGeometry>;
    const birth = geometry.getAttribute("birth");
    const way = geometry.getAttribute("way");
    let made = 0;
    let soonest = 1;
    for (let step = 0; step < 300; step++) {
        const was = Array.from({ length: birth.count }, (_, index) => [birth.getW(index), way.getW(index)] as const);
        cars.forEach((car, index) => {
            //  Over and over the same dry 80 m.
            const along = ((step * 0.7) % 80) - 40 + index * 3;
            car.position.set(middle.x - Math.sin(yaw) * along, 0, middle.z - Math.cos(yaw) * along);
            car.position.y = readHeight(car.position.x, car.position.z);
            stepBoost(car, shown.delta);
        });
        stepCarEffects();
        was.forEach(([born, life], index) => {
            if (birth.getW(index) === born) return;
            made++;
            if (life > 0) soonest = Math.min(soonest, (particleClock.value - born) / life);
        });
    }
    expect(readUnder(middle.x, middle.z).wet).toBeLessThan(0.2);
    expect(made).toBeGreaterThan(1000);
    //  By then a puff has faded to a twelfth of what it was.
    expect(soonest).toBeGreaterThan(0.85);
});
