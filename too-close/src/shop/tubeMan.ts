import { SubscriberAccess } from "@spawnite/engine/core";
import { picture } from "./picture";

export const tubeMan = {
    name: "Tube Man",
    kind: "durable",
    subscribers: SubscriberAccess.Exclusive,
    slot: "roof",
    equipVerb: "wear",
    description: "A car lot's air dancer, in your truck's own paint. It dances in the lobby, and again when the tornado has you.",
    ...picture("tube-man"),
} as const;
