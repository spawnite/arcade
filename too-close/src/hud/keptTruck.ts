import { bodyItems, findItem, paintItems, type Item } from "../car/items";

const at = "too-close-truck";
type Kept = Partial<Record<Item["kind"], string>>;
/** Read from the store once: what is chosen after that counts, whether or not the browser writes it down. */
let own: Kept | undefined;

function readStore(): Kept {
    try {
        const kept: unknown = JSON.parse(localStorage.getItem(at) ?? "null");
        if (kept && typeof kept === "object") return kept;
    } catch {
        //  Nothing kept, or nothing this game wrote.
    }
    return {};
}
const readOwn = () => (own ??= readStore());

/** The truck chosen last on this device, by its places in the picker, or -1. */
export function readKeptTruck() {
    const { body, paint } = readOwn();
    return { body: findItem(bodyItems, body), paint: findItem(paintItems, paint) };
}

/** Only what its player chose, never what a room gave because that was taken. */
export function keepItem({ kind, id }: Item) {
    own = { ...readOwn(), [kind]: id };
    try {
        localStorage.setItem(at, JSON.stringify(own));
    } catch {
        //  Kept by the page alone.
    }
}
