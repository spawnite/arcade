// @vitest-environment node
import { expect, it } from "vitest";
import { everyPaint } from "../src/car/items";
import { isDark, isPale } from "../src/hud/tornadoFlag";

it("tells the paints a plate would sink in, and those that take dark letters", () => {
    const names = (is: (paint: string) => boolean) => everyPaint.filter(({ color }) => is(color)).map(({ name }) => name);
    expect(names(isDark)).toEqual(["Brown", "Black", "Forest green", "Navy", "Wine red"]);
    expect(names(isPale).filter((name) => names(isDark).includes(name))).toEqual([]);
});
