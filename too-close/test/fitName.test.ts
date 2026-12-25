import { describe, expect, it } from "vitest";
import { fitName, sizeName } from "../src/views/car/fitName";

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

describe("on a back window", () => {
    /** In heights of its letters: each is half as wide as it is high. */
    const readEms = (words: string) => [...words].length / 2;
    const glass = { room: 390, most: 100, least: 50 };

    it("a short name is as large as the glass lets it", () => {
        expect(sizeName("ASH", readEms, glass)).toEqual({ words: "ASH", size: 100 });
    });

    it("a long name gets smaller before it loses a letter", () => {
        expect(sizeName("MERRYPARROT38", readEms, glass)).toEqual({ words: "MERRYPARROT38", size: 60 });
    });

    it("a name that would get too small to read is cut", () => {
        expect(sizeName("AVERYVERYLONGNAME1234", readEms, glass)).toEqual({ words: "AVERYVERYLONGN…", size: 50 });
    });
});
