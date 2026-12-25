import { DeviceClass, Game, QualityLevel, Scene } from "@spawnite/engine";
import { game } from "../game";
import { products } from "../products";
import { readTrip } from "../hud/keptTrip";
import { Play } from "../scenes/Play";
import { dress } from "./MatchLoading";
import { isFilm } from "../views/film";
import { keepBeat } from "../views/beat";
import { leastSharp, pickStart, readDots, readHeld, readRatio, readShort, rungs } from "../views/level";
import { firstSharp, readSharpRatio } from "../views/sharp";

//  Before the game loads anything: a page that dies on the way leaves its last step.
readTrip();

const query = new URLSearchParams(location.search);
const wantsTools = query.has("tools");
//  A recording holds its size, whatever it costs.
const isSteady = query.has("steady") || query.has("probe");
const isTouch = window.matchMedia?.("(pointer: coarse)").matches ?? false;
/** A computer draws every dot of its screen at every level, and the levels save
 *  elsewhere. A phone's screen has far more dots than its card can fill. */
const most = (phone: number) => (isTouch ? phone : 4);

/** A phone's picture is sized by its lines: its page's pixels are few and its dots many. */
const short = isTouch ? readShort() : 0;

if (isTouch && !isFilm) keepBeat();

export const app = (
    <Game
        game={game}
        products={products}
        //  Its one way in is in the lobby (hud/ShopWay.tsx).
        shop={{ menuEntry: false }}
        defaultVolumes={isFilm ? undefined : { voiceVolume: 150 }}
        quality={{
            levels: {
                [QualityLevel.Minimum]: { pixelRatio: most(readSharpRatio(firstSharp)), multisampling: 0 },
                [QualityLevel.Low]: { pixelRatio: most(readRatio(QualityLevel.Low, short)) },
                [QualityLevel.Medium]: { pixelRatio: most(readRatio(QualityLevel.Medium, short)) },
                //  A film is High to the engine, with twice its samples.
                [QualityLevel.High]: { pixelRatio: most(2), ...(isFilm ? { multisampling: 4 } : {}) },
            },
            //  Automatic begins where this machine was last found to keep up, else
            //  by how many dots its screen has. A phone begins on the plainest.
            start: ({ deviceClass, renderer }) => {
                if (isFilm) return QualityLevel.High;
                const hasCard = deviceClass === DeviceClass.GraphicsCard || deviceClass === DeviceClass.GraphicsCardLargeScreen;
                return rungs[readHeld() ?? -1] ?? (deviceClass === DeviceClass.Touch ? QualityLevel.Minimum : hasCard || deviceClass === DeviceClass.Computer ? rungs[pickStart(readDots(), hasCard, renderer)] : undefined);
            },
            //  The levels above already say how many dots are drawn.
            startPixelRatio: { [DeviceClass.Computer]: Infinity, [DeviceClass.Touch]: Infinity },
            //  A phone keeps its own even 30 (views/beat.ts); null is the engine's word for no limit.
            startFrameRateCap: () => (isTouch ? null : undefined),
            //  The engine's own way down reads the card's time, which a phone held to 30 stretches
            //  by slowing its card. Ours goes by pictures that come late (pace.ts).
            //  A computer's is turned on for Low under Automatic alone (views/useLevel.ts): the engine keeps the least it is given here.
            dynamicResolution: { enabled: false, minimumScale: isTouch ? 0.9 : leastSharp },
        }}
        //  A phone's first load, measured slowed four times; the engine counts a phone's half as long again.
        loadingTimes={isTouch ? { assetsSeconds: 3, shadersSeconds: 4 } : undefined}
        {...dress}
        devtools={wantsTools ? () => import("./devtools") : undefined}
    >
        <Scene name="play" component={Play} />
    </Game>
);
