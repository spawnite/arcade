// @vitest-environment node
import { createHash } from "node:crypto";
import { DataUtils } from "three";
import { expect, test } from "vitest";
import { paintFields, size } from "../src/views/land/fieldPaint";
import { makeNoise } from "../src/views/storm/noiseData";
import { makePlot, patternSpan, readPlot } from "../src/world/fields";

//  Both are drawn at load by a quicker way than the plain one. The picture
//  must stay the plain one's, to the byte.

const fieldSheets = paintFields();

test("the field sheets hold what readPlot says of every spot", () => {
    const { near, ways } = fieldSheets;
    const plot = makePlot();
    const half = DataUtils.toHalfFloat;
    let wrong = 0;
    for (let row = 0; row < size; row++)
        for (let column = 0; column < size; column++) {
            readPlot(((column + 0.5) / size) * patternSpan, ((row + 0.5) / size) * patternSpan, plot);
            const at = (row * size + column) * 4;
            const isSame =
                near[at] === half(Math.max(-60, Math.min(120, plot.edge))) &&
                near[at + 1] === half(Math.min(60, plot.lane)) &&
                near[at + 2] === half(Math.min(200, plot.creek)) &&
                near[at + 3] === half(Math.max(-60, plot.yard)) &&
                ways[at] === (plot.field?.crop ?? 0) * 40 &&
                ways[at + 2] === Math.floor((plot.field?.seed ?? 0) * 255);
            if (!isSame) wrong++;
        }
    expect(wrong).toBe(0);
});

test("the crops' colors and the storm's noise are the bytes they were", () => {
    const digest = (data: ArrayBufferView) => createHash("sha256").update(new Uint8Array(data.buffer, data.byteOffset, data.byteLength)).digest("hex").slice(0, 16);
    expect({ tints: digest(fieldSheets.tints), noise: digest(makeNoise()) }).toEqual({ tints: "8be2b48a3b326ee0", noise: "4536bf88ec369d72" });
});
