import { expect, it } from "vitest";
import { fitName } from "../src/views/car/fitName";

/** Every letter ten wide, the ellipsis too. */
const read = (words: string) => [...words].length * 10;

it("leaves a name that fits as it is", () => {
    expect(fitName("ROOSTER", read, 70)).toBe("ROOSTER");
});

it("cuts a long name with an ellipsis, inside its room", () => {
    const cut = fitName("AVERYLONGNAME1234", read, 100);
    expect(cut).toBe("AVERYLONG…");
    expect(read(cut)).toBeLessThanOrEqual(100);
});

it("leaves no space or dot before the ellipsis", () => {
    expect(fitName("MARLOW B. SMITH", read, 100)).toBe("MARLOW B…");
    expect(fitName("ÉLODIE Š", read, 70)).toBe("ÉLODIE…");
});

it("never cuts a name to nothing", () => {
    expect(fitName("WWWW", read, 5)).toBe("W…");
});
