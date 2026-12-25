import { mergeConfig } from "vitest/config";
import game from "../../vite.config.mts";

//  Beside the suite, not in it: tools/journeys.mjs runs these one after the other.
const config = mergeConfig(game, {});
config.test = { ...config.test, include: ["test/journeys/**/*.journey.ts"], environment: "node", fileParallelism: false, maxWorkers: 1, bail: 0 };
export default config;
