import { useDeviceSetting } from "@spawnite/engine";

/** Whether this phone's player asked for smooth edges and a finer sky. Kept on the phone. */
export const useSmoother = () => useDeviceSetting("smoother", false);
