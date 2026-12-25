import { describe, expect, it } from "vitest";
import { detailOf } from "../src/views/storm/storms";

describe("how finely a far storm is drawn", () => {
    it("is whole for the only storm, however far off", () => {
        expect(detailOf([900], 0)).toBe(1);
    });
    it("is whole near by and lean far off", () => {
        expect(detailOf([40, 200], 1)).toBe(1);
        expect(detailOf([40, 520], 1)).toBe(0);
    });
    it("never steps as one storm comes near", () => {
        let last = detailOf([40, 600], 1);
        for (let away = 600; away > 40; away--) {
            const now = detailOf([40, away], 1);
            expect(Math.abs(now - last)).toBeLessThan(0.012);
            last = now;
        }
    });
    it("never steps as two far storms change places", () => {
        const at = (first: number, second: number) => (first <= second ? detailOf([first, second], 0) : detailOf([second, first], 1));
        let last = at(700, 500);
        for (let away = 700; away > 300; away--) {
            const now = at(away, 500);
            expect(Math.abs(now - last)).toBeLessThan(0.02);
            last = now;
        }
    });
});
