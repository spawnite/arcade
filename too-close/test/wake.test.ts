// @vitest-environment jsdom
import { expect, it, vi } from "vitest";

/** What waits for the loading screen to go. */
const waiting = new Set<() => void>();
vi.mock("@spawnite/engine", async (load) => ({ ...(await load<object>()), runAfterLoadingScreen: (call: () => void) => (waiting.add(call), () => void waiting.delete(call)) }));
const { wakeSound } = await import("../src/views/sound/wake");

class Context extends EventTarget {
    state = "suspended";
    asked = 0;
    isRefused = false;
    async resume() {
        this.asked++;
        if (this.isRefused) return new Promise<void>(() => {});
        this.set("running");
    }
    set(state: string) {
        this.state = state;
        this.dispatchEvent(new Event("statechange"));
    }
}
const lift = () => [...waiting].forEach((call) => (waiting.delete(call), call()));
const open = (isRefused = false) => {
    vi.stubGlobal("AudioContext", Context);
    const context = Object.assign(new Context(), { isRefused });
    return { context, stop: wakeSound(context as unknown as AudioContext) };
};

it("has the sound run once the loading screen has gone, and again after the next one", () => {
    const { context, stop } = open();
    expect([context.state, context.asked]).toEqual(["suspended", 0]);
    lift();
    expect(context.state).toBe("running");
    //  The move to the match's room covers the page again.
    context.set("suspended");
    expect(context.state).toBe("suspended");
    lift();
    expect([context.state, context.asked]).toEqual(["running", 2]);
    stop();
});

it("asks once where the browser refuses, and not in a hidden tab until it is looked at", () => {
    const { context, stop } = open(true);
    lift();
    lift();
    expect(context.asked).toBe(1);
    stop();
    const other = open();
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    lift();
    expect(other.context.asked).toBe(0);
    hidden.mockReturnValue(false);
    document.dispatchEvent(new Event("visibilitychange"));
    lift();
    expect(other.context.state).toBe("running");
    other.stop();
    other.context.set("suspended");
    lift();
    expect(other.context.asked).toBe(1);
});
