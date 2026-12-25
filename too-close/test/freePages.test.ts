// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { expect, it, onTestFinished, vi } from "vitest";
import { FileLoader } from "three";

/** A browser of this maker, in which three has loaded a file and the page's first script has run: how often three asked for
 *  the signal with which Safari never frees a page, before and in all, and what it loads after. */
async function loadIn(vendor: string) {
    const was = Object.getOwnPropertyDescriptor(AbortSignal, "any");
    const any = vi.fn(() => new AbortController().signal);
    Object.defineProperty(AbortSignal, "any", { configurable: true, writable: true, value: any });
    vi.spyOn(navigator, "vendor", "get").mockReturnValue(vendor);
    onTestFinished(() => {
        vi.restoreAllMocks();
        if (was) Object.defineProperty(AbortSignal, "any", was);
        else Reflect.deleteProperty(AbortSignal, "any");
    });
    const load = (words: string) => new FileLoader().loadAsync(`data:text/plain,${words}`);
    await load("before");
    const before = any.mock.calls.length;
    (0, eval)(readFileSync("public/arrival.js", "utf8"));
    return { before, after: await load("after"), all: any.mock.calls.length };
}

//  Once `before` is 0 three does without it by itself, and the line in public/arrival.js can go.
it("lets three load in Safari's engine without the signal that keeps its pages in memory", async () => {
    expect(await loadIn("Apple Computer, Inc.")).toEqual({ before: 1, after: "after", all: 1 });
});

it("leaves every other browser as it is", async () => {
    expect(await loadIn("Google Inc.")).toEqual({ before: 1, after: "after", all: 2 });
});
