// @vitest-environment jsdom
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const readAll = (folder: string) =>
    readdirSync(folder)
        .filter((name) => name.endsWith(".js"))
        .map((name) => readFileSync(`${folder}/${name}`, "utf8"))
        .join("\n");
const engine = ["engine", "ui"].map((name) => readAll(`node_modules/@spawnite/${name}/dist`)).join("\n");
const rules = [
    ...readFileSync("src/styles.css", "utf8")
        .replace(/\/\*[^]*?\*\//g, "")
        .matchAll(/([^{};]+)\{([^{}]*)\}/g),
].map(([, selector, body]) => ({ selector: selector!.trim(), body: body! }));
const isOff = (one: Element) => rules.some(({ selector, body }) => /(^|[\s;])backdrop-filter:\s*none !important/.test(body) && one.matches(selector));

//  A blur over the canvas is drawn again with every picture of it: 7 a second with the shop open, 60 without.
describe("the panels over the picture", () => {
    it("blur nothing behind them, whichever blur the engine gives one", () => {
        const blurs = [...new Set(engine.match(/backdrop-blur-[a-z]+/g))].filter((name) => name !== "backdrop-blur-none");
        expect(blurs.length).toBeGreaterThan(0);
        for (const name of [...blurs, "hud-plate"]) {
            const pane = document.createElement("div");
            pane.className = `size-full ${name} open:flex`;
            expect(isOff(pane), name).toBe(true);
        }
    });

    it("put a denser dark in its place, under the menu and the shop", () => {
        const pane = document.createElement("dialog");
        pane.className = "bg-black/55 backdrop-blur-sm open:flex";
        pane.dataset.engineMenu = "true";
        const dark = rules.filter(({ selector, body }) => body.includes("background-color") && pane.matches(selector));
        expect(dark).toHaveLength(1);
        expect(Number(/rgb\([^/]+\/\s*(\d+)%\) !important/.exec(dark[0]!.body)?.[1])).toBeGreaterThan(55);
    });

    it("are blurred nowhere by the game itself", () => {
        for (const name of readdirSync("src/hud").filter((one) => one.endsWith(".css"))) expect(readFileSync(`src/hud/${name}`, "utf8"), name).not.toMatch(/backdrop-filter:\s*(?!none)/);
    });
});
