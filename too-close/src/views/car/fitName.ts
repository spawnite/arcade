/** As much of a name as `room` holds, with an ellipsis where letters went. */
export function fitName(name: string, readWidth: (words: string) => number, room: number) {
    if (readWidth(name) <= room) return name;
    const letters = [...name];
    const cut = () => `${letters.join("").replace(/[ _.-]+$/, "")}…`;
    do letters.pop();
    while (letters.length > 1 && readWidth(cut()) > room);
    return cut();
}

/** A name on a back window: smaller until it fits, and cut only where it would be smaller than `least`. `readEms` reads
 *  how wide words are in heights of their letters. */
export function sizeName(name: string, readEms: (words: string) => number, { room, most, least }: { room: number; most: number; least: number }) {
    const size = Math.max(least, Math.min(most, Math.floor(room / readEms(name))));
    return { words: fitName(name, readEms, room / size), size };
}
