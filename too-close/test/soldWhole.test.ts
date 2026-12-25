//  @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";
import { makeWhole, waitsAtMost } from "../src/views/car/trucks/whole";

afterEach(() => vi.restoreAllMocks());

/** A page whose shaders are made one after another: a part is left out of its pictures until `made` of them were drawn. */
function open(made: Record<string, number>) {
    let picture = 0;
    const drawn = new Set<string>();
    const trucks = makeWhole<string, string>((part) => drawn.has(part));
    /** One picture: which body the driver is seen in, and what of it is there. */
    const draw = (seconds = 1 / 60) => {
        const waiting = [...trucks.step(seconds)];
        drawn.clear();
        picture++;
        const isIn = trucks.whole.has("house");
        const has = (part: string) => picture > made[part]!;
        //  What waits is drawn as nothing, but drawn.
        if (isIn || waiting.includes("house")) for (const part of Object.keys(made)) if (has(part)) drawn.add(part);
        return isIn ? Object.keys(made).filter(has) : ["free"];
    };
    return { trucks, draw };
}

it("never shows half a sold truck: the free one stands until glass and roof can be drawn too, and then all of it at once", () => {
    const made = { body: 4, roof: 90, glass: 140 };
    const { trucks, draw } = open(made);
    trucks.add("house", Object.keys(made));
    const seen = Array.from({ length: 200 }, () => draw().join(" "));
    expect(new Set(seen)).toEqual(new Set(["free", "body roof glass"]));
    //  One change, soon after the last part.
    const at = seen.indexOf("body roof glass");
    expect(at).toBeGreaterThan(140);
    expect(at).toBeLessThan(150);
    expect(seen.slice(at).every((one) => one !== "free")).toBe(true);
});

it("is not taken in by a part that was there for one picture alone, as when its shader was only asked for", () => {
    const drawn = new Set<string>();
    const trucks = makeWhole<string, string>((part) => drawn.has(part));
    trucks.add("house", ["body", "glass"]);
    for (const glass of [true, false, true, true, false]) {
        drawn.clear();
        drawn.add("body");
        if (glass) drawn.add("glass");
        trucks.step(1 / 60);
        expect(trucks.whole.size).toBe(0);
    }
});

it("counts a truck as on its way until its shaders were begun, so the loading screen stays for its files", () => {
    const { trucks, draw } = open({ body: 0 });
    expect(trucks.isUnderway("house")).toBe(false);
    trucks.add("house", ["body"]);
    expect(trucks.isUnderway("house")).toBe(false);
    draw();
    expect(trucks.isUnderway("house")).toBe(true);
});

it("shows what was bought in the end, though the page never says that all of it is drawn", () => {
    const told = vi.spyOn(console, "error").mockImplementation(() => {});
    const { trucks, draw } = open({ body: 0, glass: Infinity });
    trucks.add("house", ["body", "glass"]);
    for (let second = 0; second < waitsAtMost - 1; second++) draw(1);
    expect(trucks.whole.has("house")).toBe(false);
    draw(1);
    expect(trucks.whole.has("house")).toBe(true);
    expect(told).toHaveBeenCalledOnce();
});
