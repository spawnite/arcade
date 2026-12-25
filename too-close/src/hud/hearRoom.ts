//  Whether this page still hears its room. The engine calls a line lost after 15 s without a word, and after 45 in the
//  first minute, and only then does the site say so. A match's room speaks 60 times a second.

export interface Line {
    /** Seconds this page has stood in its room, seen, */
    stood: number;
    /** and of those the last ones with a picture at least every `mostGap`, */
    ran: number;
    /** and with the engine's word that its last whole second brought nothing. */
    empty: number;
    isLost: boolean;
}
export const noLine: Line = { stood: 0, ran: 0, empty: 0, isLost: false };

/** A page that stands still for longer hears nothing because it does nothing. */
const mostGap = 0.25;
/** Of a page that just came, or came back: what waited for it is still on its way. */
const quietAtFirst = 5;
/** The first empty second is over as the engine tells of it, and the next one is a picture longer than a second. */
const [oneMore, two] = [1 + mostGap, 2 + mostGap];

/** A page back from behind another draws one picture that spans all the time it was hidden: it starts anew. */
const mostStop = 1;

/** One picture. `isWatched`: in its room, with the picture free, on a page that is seen. */
export function stepLine(line: Line, { seconds, isWatched, isEmpty }: { seconds: number; isWatched: boolean; isEmpty: boolean }): Line {
    if (!isWatched) return noLine;
    const isSmooth = seconds <= mostGap;
    //  Time nobody saw pictures in counts for nothing.
    const stood = isSmooth ? line.stood + seconds : seconds > mostStop ? 0 : line.stood;
    const ran = isSmooth ? line.ran + seconds : 0;
    const empty = isSmooth && isEmpty ? line.empty + seconds : 0;
    //  Once said it stands until the room is heard, however the page runs.
    return { stood, ran, empty, isLost: isEmpty && (line.isLost || (stood >= quietAtFirst && ran >= two && empty >= oneMore)) };
}
