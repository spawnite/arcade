import { SubscriberAccess } from "@spawnite/engine/core";
import { sellsRoof } from "./onRoof";
import { twoViews } from "./picture";

/** How a truck is had: for the one price they all have, or with Plus alone. */
const ways = {
    sold: { price: 250 },
    plus: { subscribers: SubscriberAccess.Exclusive },
} as const;

/** What all the shop's trucks have in common. `file` is the name of its pictures, and `glow` the light on the stage as it
 *  is bought: without one it is the tan of the pictures' ground, for all four. */
export const wholeTruck = <Way extends keyof typeof ways>(way: Way, file: string, { name, description, glow }: { name: string; description: string; glow: string }) =>
    ({
        name,
        kind: "durable",
        slot: "body",
        //  The page says before it is bought what it hides and what it does not change.
        description: `${description} Drives like any other truck.${sellsRoof ? " What you wear on the roof stays off while you drive it." : ""}`,
        ...twoViews(file),
        backdrop: { color: glow },
        ...ways[way],
    }) as const;
