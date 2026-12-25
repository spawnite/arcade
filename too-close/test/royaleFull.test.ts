// @vitest-environment node
//  Whole matches, a few in a file: a test's worlds keep what they played until the file ends.
import { afterEach, it } from "vitest";
import { playWhole, putBack } from "./royaleRoom";

afterEach(putBack);

it.each([
    ["the match with twelve", {}, 12],
    ["six on a storm", { onAStorm: 6 }, 5],
])("plays %s from the count to the lobby, on the seconds of the table", (_, other, count) => playWhole(other, count), 600_000);
