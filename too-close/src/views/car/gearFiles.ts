import type { GearName } from "./gear";

export const files: Record<GearName, string> = {
    cow: new URL("./model/gear-cow.bin", import.meta.url).href,
    couch: new URL("./model/gear-couch.bin", import.meta.url).href,
    tub: new URL("./model/gear-tub.bin", import.meta.url).href,
    dancer: new URL("./model/gear-dancer.bin", import.meta.url).href,
};
/** Light ones for the plainest level. */
export const plainFiles: Record<GearName, string> = {
    cow: new URL("./model/gear-cow-far.bin", import.meta.url).href,
    couch: new URL("./model/gear-couch-far.bin", import.meta.url).href,
    tub: new URL("./model/gear-tub-far.bin", import.meta.url).href,
    dancer: new URL("./model/gear-dancer-far.bin", import.meta.url).href,
};
