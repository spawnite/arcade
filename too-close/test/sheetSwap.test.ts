// @vitest-environment jsdom
import { Texture } from "three/webgpu";
import { beforeEach, expect, it, vi } from "vitest";
// @ts-expect-error three types no part of its renderer
import Textures from "../node_modules/three/src/renderers/common/Textures.js";

//  The truck sheets' unpacked copies go once the card has them, and a lost card still gets its own
//  again. Run on three's real texture book and the engine's real loader, with stand-ins for the rest.

class Bitmap {
    width = 2048;
    height = 2048;
    isClosed = false;
    close() {
        this.isClosed = true;
    }
}
class Element {
    onload?: () => void;
    complete = false;
    width = 0;
    height = 0;
    src = "";
    constructor() {
        elements.push(this);
    }
    land() {
        this.complete = true;
        this.width = this.height = 2048;
        this.onload?.();
    }
}
const elements: Element[] = [];
const bitmaps: Bitmap[] = [];
const sent: { card: string; image: unknown }[] = [];
/** A graphics device, which keeps what it was sent. */
const openCard = (card: string) => {
    const none = () => {};
    const backend = {
        createDefaultTexture: none,
        createTexture: none,
        generateMipmaps: none,
        destroyTexture: none,
        updateSampler: none,
        updateTexture(_: Texture, { image }: { image: Bitmap | Element }) {
            if ("isClosed" in image && image.isClosed) throw new Error("A closed bitmap was sent.");
            sent.push({ card, image });
        },
    };
    return new Textures({ backend }, backend, { createTexture: none, destroyTexture: none }) as { updateTexture(texture: Texture): void };
};
const settle = () => new Promise((done) => setTimeout(done, 20));

let loadSheet: (address: string) => Texture;
beforeEach(async () => {
    vi.resetModules();
    elements.length = bitmaps.length = sent.length = 0;
    vi.stubGlobal("ImageBitmap", Bitmap);
    vi.stubGlobal("Image", Element);
    vi.stubGlobal("createImageBitmap", async () => bitmaps[bitmaps.push(new Bitmap()) - 1]);
    vi.stubGlobal("fetch", async () => new Response(new Uint8Array(8)));
    vi.stubGlobal("navigator", { userAgent: "Mozilla/5.0 (Linux; Android 14) Chrome/140.0.0.0 Mobile Safari/537.36" });
    ({ loadSheet } = await import("../src/views/car/carModel"));
});

it("closes the unpacked sheet once its file stands in for it, and a new card is sent the file", async () => {
    const sheet = loadSheet("https://x.test/a.png");
    await settle();
    const first = openCard("first");
    first.updateTexture(sheet);
    expect(sent.at(-1)!.image).toBe(bitmaps[0]);
    //  Lost before the file is in: the bitmap is still open.
    openCard("second").updateTexture(sheet);
    expect(sent.at(-1)!.image).toBe(bitmaps[0]);
    elements[0]!.land();
    expect(bitmaps[0]!.isClosed).toBe(true);
    first.updateTexture(sheet);
    expect(sent).toHaveLength(2);
    openCard("third").updateTexture(sheet);
    expect(sent.at(-1)!.image).toBe(elements[0]);
});

it("keeps the unpacked sheet where its file does not come", async () => {
    const sheet = loadSheet("https://x.test/a.png");
    await settle();
    openCard("first").updateTexture(sheet);
    expect(bitmaps[0]!.isClosed).toBe(false);
    openCard("second").updateTexture(sheet);
    expect(sent).toHaveLength(2);
});

it("never sends a closed one for a second scene's sheet of the same file", async () => {
    const [sheet, early] = [loadSheet("https://x.test/a.png"), loadSheet("https://x.test/a.png")];
    await settle();
    const card = openCard("first");
    card.updateTexture(sheet);
    const between = loadSheet("https://x.test/a.png");
    card.updateTexture(between);
    elements[0]!.land();
    card.updateTexture(early);
    elements[1]!.land();
    const late = loadSheet("https://x.test/a.png");
    card.updateTexture(late);
    const next = openCard("second");
    for (const each of [sheet, early, between, late]) next.updateTexture(each);
    expect(sent.filter(({ card }) => card === "second")).toHaveLength(4);
    expect(bitmaps).toHaveLength(1);
});
