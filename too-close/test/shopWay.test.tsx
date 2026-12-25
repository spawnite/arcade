import { act, render } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { ShopKeeper, ShopWay } from "../src/hud/ShopWay";

const shop = vi.hoisted(() => ({ said: [] as string[], taken: 0 }));
vi.mock("@spawnite/engine", async (original) => ({
    ...(await original<object>()),
    openShop: () => void shop.said.push("open"),
    closeShop: () => void shop.said.push("close"),
    takeInput: () => {
        shop.taken++;
        return () => void shop.taken--;
    },
}));
beforeEach(() => void Object.assign(shop, { said: [], taken: 0 }));

/** The shop's dialog, as the engine draws it. */
const drawShop = () => {
    const dialog = document.createElement("dialog");
    dialog.setAttribute("data-standard-shop", "true");
    document.body.append(dialog);
    return dialog;
};
const settle = () => act(() => new Promise<void>((done) => void setTimeout(done, 0)));

it("opens the shop with one button, leaves it open as fingers take over from a mouse, and closes it as the lobby goes", () => {
    const lobby = (isTouch: boolean) => (
        <>
            <ShopKeeper />
            {isTouch ? <p><ShopWay /></p> : <ShopWay />}
        </>
    );
    const { getAllByRole, rerender, unmount } = render(lobby(false));
    const buttons = getAllByRole("button");
    expect(buttons.map((button) => button.textContent?.trim())).toEqual(["Shop"]);
    act(() => buttons[0]!.click());
    expect(shop.said).toEqual(["open"]);
    rerender(lobby(true));
    expect(getAllByRole("button").map((button) => button.textContent?.trim())).toEqual(["Shop"]);
    expect(shop.said).toEqual(["open"]);
    unmount();
    expect(shop.said).toEqual(["open", "close"]);
});

it("rests the driving keys only while the shop is open, and gives them back as the lobby goes", async () => {
    const { unmount } = render(<ShopKeeper />);
    const dialog = drawShop();
    await settle();
    expect(shop.taken).toBe(0);
    dialog.setAttribute("open", "");
    await settle();
    expect(shop.taken).toBe(1);
    dialog.removeAttribute("open");
    await settle();
    expect(shop.taken).toBe(0);
    dialog.setAttribute("open", "");
    await settle();
    unmount();
    expect(shop.taken).toBe(0);
    dialog.remove();
});
