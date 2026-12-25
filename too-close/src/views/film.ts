//  ?quality=film: the finest this game is ever drawn, for a recording that is
//  stepped and so has all the time it wants. No menu offers it and nothing
//  picks it. It is known as the page loads, since it sizes what is built then.

/** Whether this page draws for a film. */
export const isFilm = typeof location !== "undefined" && new URLSearchParams(location.search).get("quality") === "film";

/** The first for a film, the second for a player. */
export const forFilm = <Value,>(film: Value, play: Value): Value => (isFilm ? film : play);

//  Twice the page's dots each way, which the page then lays over its own, so every dot of a recording is the mean of
//  four. A page of 4K has them as it is.
if (isFilm && window.innerWidth * window.devicePixelRatio < 3000) {
    const own = window.devicePixelRatio;
    Object.defineProperty(window, "devicePixelRatio", { configurable: true, get: () => own * 2 });
}

/** How a film draws the storm: looks to a picture, the same while two go into one, and its shortest step through the
 *  wall to a player's. One look is as clean as four once a clip is encoded, at half the time; four are for a still. A
 *  tool rests it while a match runs up to the first picture that is kept: a film's picture has nothing of the one before
 *  in it, so the first is as whole as any. */
export const filmStorm = { looks: 1, pairLooks: 1, fine: 0.4, isResting: false };
if (isFilm && import.meta.env?.DEV) Object.assign(window, { filmDev: filmStorm });
