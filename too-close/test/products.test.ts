// @vitest-environment node
import { existsSync, readdirSync } from "node:fs";
import { SubscriberAccess } from "@spawnite/engine/core";
import { expect, it } from "vitest";
import { products, roof, shells, trucks, whole } from "../src/products";
import * as scene from "../src/scenes/Play";
import { pieces, sellsRoof } from "../src/shop/onRoof";
import { readPiece, worn } from "../src/views/car/pieces";

it("sells whole trucks, and the pieces for the roof while they are in, each for the one price or with Plus alone", () => {
    expect(Object.keys(products).sort()).toEqual([...shells, ...(sellsRoof ? Object.keys(pieces) : [])].sort());
    for (const piece of Object.values(pieces)) expect(piece).toMatchObject({ kind: "durable", slot: roof });
    for (const truck of Object.values(trucks)) expect(truck).toMatchObject({ kind: "durable", slot: whole });
    //  What Plus lends goes with Plus.
    for (const { name, description } of Object.values(products)) expect(`${name} ${description}`).not.toMatch(/yours|keep|own /i);
    for (const product of Object.values(products)) expect("price" in product ? product.price : product.subscribers).toBe("price" in product ? 250 : SubscriberAccess.Exclusive);
});

it("gives the room what it sells", () => {
    expect(scene.products).toBe(products);
});

it("has a picture of each, and draws the pieces it sells", () => {
    const filesOf = (some: object) => Object.values(some as typeof trucks).flatMap(({ icon, images }) => [icon, ...images.map(({ src }) => src)]);
    const sold = filesOf(products);
    for (const file of sold) expect(existsSync(`public/${file}`), file).toBe(true);
    //  Whatever lies in public is packed.
    expect(readdirSync("public/shop").map((file) => `shop/${file}`).sort()).toEqual([...sold].sort());
    expect(worn).toHaveLength(sellsRoof ? Object.keys(pieces).length : 0);
    expect(Object.keys(pieces).map(readPiece).filter(Boolean)).toEqual(worn);
    expect([readPiece(""), readPiece("toString")]).toEqual([undefined, undefined]);
});
