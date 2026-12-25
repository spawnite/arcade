import { controls, defineGame } from "@spawnite/engine/core";
import { cameras } from "@spawnite/engine/cameras";
import { bots } from "./bots/bots";
import { cars } from "./car/cars";
import { driving } from "./car/inputs";
import { trucks } from "./car/trucks";
import { watchKeys } from "./hud/watchKeys";
import { room } from "./room";
import { goodbye } from "./round/goodbye";
import { quickMatch } from "./round/quick";
import { loading } from "./royale/loading";
import { presence } from "./royale/presence";
import { seats } from "./royale/seats";
import { rounds } from "./round/rounds";
import { trip } from "./round/tripLine";

/** The storm chase: every car's driver, the round and the drivers that
 *  fill its empty seats. */
export const game = defineGame({
    room,
    name: "Too Close",
    start: "play",
    plugins: [
        cameras(),
        //  Shift, Space, Q and E are the car's.
        controls({
            keys: {
                cameraLock: [],
                interact: [],
                zoomIn: [],
                zoomOut: [],
                textChat: [],
            },
            gamepad: { interact: [] },
        }),
        driving(),
        cars(),
        rounds(),
        seats(),
        loading(),
        presence(),
        trucks(),
        quickMatch(),
        goodbye(),
        trip(),
        bots(),
        watchKeys(),
    ],
});
