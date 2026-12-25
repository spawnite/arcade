//  @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";
import { makeAsks } from "../src/views/car/trucks/asks";

afterEach(() => vi.restoreAllMocks());
const settle = () => new Promise((done) => setTimeout(done));

it("asks for a truck that did not load once more at the next line or round, never in every picture", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    let isUp = false;
    const fetch = vi.fn(async () => {
        if (!isUp) throw new Error("offline");
    });
    const asks = makeAsks<string>(fetch);
    const draw = async (isLined: boolean) => {
        for (let picture = 0; picture < 5; picture++) {
            asks.begin(isLined);
            asks.ask("farmPickup");
            await settle();
        }
    };
    await draw(false);
    expect(fetch).toHaveBeenCalledTimes(1);
    await draw(true);
    expect(fetch).toHaveBeenCalledTimes(2);
    isUp = true;
    await draw(false);
    expect(fetch).toHaveBeenCalledTimes(3);
    //  Once it is in, no line asks again.
    await draw(true);
    expect(fetch).toHaveBeenCalledTimes(3);
});
