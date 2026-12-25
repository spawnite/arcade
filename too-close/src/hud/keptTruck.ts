import { bodyItems, findItem, paintItems, type Item } from "../car/items";

const at = "too-close-truck";
type Kept = Partial<Record<Item["kind"], string>>;
/** Read from the store once: what is chosen after that counts, whether or not the browser writes it down. */
let own: Kept | undefined;
/** The truck this device stood in the lobby with last, chosen or given by the room. */
const seenAt = "too-close-truck-seen";
let seen: Kept | undefined;

function readStore(key: string): Kept {
    try {
        const kept: unknown = JSON.parse(localStorage.getItem(key) ?? "null");
        if (kept && typeof kept === "object") return kept;
    } catch {
        //  Nothing kept, or nothing this game wrote.
    }
    return {};
}
const readOwn = () => (own ??= readStore(at));
const readSeen = () => (seen ??= readStore(seenAt));
const write = (key: string, kept: Kept) => {
    try {
        localStorage.setItem(key, JSON.stringify(kept));
    } catch {
        //  Kept by the page alone.
    }
};

/** The truck chosen last on this device, by its places in the picker, or -1. */
export function readKeptTruck() {
    const { body, paint } = readOwn();
    return { body: findItem(bodyItems, body), paint: findItem(paintItems, paint) };
}

/** Only what its player chose, never what a room gave because that was taken. */
export function keepItem({ kind, id }: Item) {
    write(at, (own = { ...readOwn(), [kind]: id }));
    write(seenAt, (seen = { ...readSeen(), [kind]: id }));
}

/** What the lobby shows now. */
export function keepSeen(body: number, paint: number) {
    write(seenAt, (seen = { body: bodyItems[body]?.id, paint: paintItems[paint]?.id }));
}

/** The truck to ask a room for, or -1: in a match the one its lobby showed, in a lobby the one chosen last. */
export function readWantedTruck(isLobby: boolean) {
    const { body, paint } = isLobby ? { ...readSeen(), ...readOwn() } : { ...readOwn(), ...readSeen() };
    return { body: findItem(bodyItems, body), paint: findItem(paintItems, paint) };
}
