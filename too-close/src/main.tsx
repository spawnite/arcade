import { createGameRoot } from "@spawnite/engine";
import { app } from "./app/app";
import { turnEarly } from "./hud/wide";

await turnEarly();

//  The speed test (src/probe), a file of its own that only its own link loads.
if (new URLSearchParams(location.search).has("probe")) await import("./probe/probe");
createGameRoot(document.getElementById("root")).render(app);
if (import.meta.hot) import.meta.hot.accept();
