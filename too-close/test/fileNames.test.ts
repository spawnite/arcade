// @vitest-environment node
import { existsSync, readdirSync } from "node:fs";
import { expect, it } from "vitest";

/** What an import may leave off (Vite's resolve.extensions). A stylesheet's ending is always written. */
const left = /\.(mjs|js|mts|ts|jsx|tsx|json)$/;

/** The names in each group are one and the same to an import where the disk does not tell a from A. */
function readClashes(paths: string[]) {
    const groups = new Map<string, string[]>();
    for (const name of new Set(paths.map((path) => path.replace(left, "")))) {
        const same = name.toLowerCase();
        groups.set(same, [...(groups.get(same) ?? []), name]);
    }
    return [...groups.values()].filter((group) => group.length > 1).map((group) => group.sort());
}

it("tells names that differ in case alone, and leaves a component beside its stylesheet", () => {
    expect(readClashes(["hud/Place.tsx", "hud/place.ts", "hud/Lobby.tsx", "hud/lobby.css"])).toEqual([["hud/Place", "hud/place"]]);
    expect(readClashes(["Hud", "hud", "hud/rows.css", "hud/Rows.css"])).toEqual([["Hud", "hud"], ["hud/Rows.css", "hud/rows.css"]]);
});

//  macOS and Windows open either file for such a name.
it("gives every file a name of its own on macOS and Windows too", () => {
    const folders = ["src", "test", "public", "wiki", "store", "tools", "lab"].filter((folder) => existsSync(folder));
    const paths = folders.flatMap((folder) => readdirSync(folder, { recursive: true, encoding: "utf8" }).map((path) => `${folder}/${path.replaceAll("\\", "/")}`));
    expect(paths.length).toBeGreaterThan(300);
    expect(readClashes(paths)).toEqual([]);
});
