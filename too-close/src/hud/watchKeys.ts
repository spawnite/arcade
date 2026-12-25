import { definePlugin, GamepadButton, pageAction } from "@spawnite/engine/core";

/** Who is out goes on to the next driver with this. On the keyboard it is the truck's own left and right, which two
 *  plugins may not both name: OutCard.tsx hears those. */
export const watchKeys = definePlugin(() => ({
    name: "watch-keys",
    actions: { next: pageAction({ keys: [], gamepad: [GamepadButton.East], displayName: "Watch the next driver" }) },
}));
