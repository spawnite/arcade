// @vitest-environment node
//  Whole matches, a few in a file: a test's worlds keep what they played until the file ends.
import { afterEach, it } from "vitest";
import { playWhole, putBack } from "./royaleRoom";

afterEach(putBack);

it.each([
    ["a hundred trucks", { onAStorm: 25 }, 2],
    ["sixty-four trucks", { onAStorm: 16 }, 3],
])("plays %s from the count to the lobby, on the seconds of the table", (_, other, count) => playWhole(other, count), 600_000);
