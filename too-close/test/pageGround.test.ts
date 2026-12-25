import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

//  A phone that turns shows the last picture of the game's frame, still upright, until the busy page draws again.
//  The browser fills the rest with this page's own background, and with the player app's gray where it has none.
it("gives the page a ground of its own, in the dark of the loading picture", () => {
    const sheet = document.createElement("style");
    sheet.textContent = readFileSync("src/styles.css", "utf8").replace(/@import[^;]*;/g, "");
    document.head.append(sheet);
    expect(getComputedStyle(document.documentElement).backgroundColor).toBe("rgb(20, 12, 8)");
    sheet.remove();
});
