/** As much of a name as `room` holds, with an ellipsis where letters went. */
export function fitName(name: string, readWidth: (words: string) => number, room: number) {
    if (readWidth(name) <= room) return name;
    const letters = [...name];
    const cut = () => `${letters.join("").replace(/[ _.-]+$/, "")}…`;
    do letters.pop();
    while (letters.length > 1 && readWidth(cut()) > room);
    return cut();
}
