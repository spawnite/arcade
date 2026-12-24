import { afterShown } from "./shown";

/** A file no more of which came for this long is asked for a second time. */
export const stalledSeconds = 8;

async function read(address: string, options: RequestInit, hear?: () => void) {
    const answer = await fetch(address, options);
    if (!answer.ok || !answer.body) throw new Error(`${address} answered ${answer.status}.`);
    const parts: Uint8Array<ArrayBuffer>[] = [];
    const reader = answer.body.getReader();
    for (let part = await reader.read(); !part.done; part = await reader.read()) {
        parts.push(part.value);
        hear?.();
    }
    return new Uint8Array(await new Blob(parts).arrayBuffer());
}

/** A file's bytes, however long they take. Where the first request fails or goes quiet a second one
 *  joins it, and whichever is whole first is taken. Undefined when both fail. */
export async function readFile(address: string) {
    const stop = new AbortController();
    const { signal } = stop;
    let callOff = () => {};
    let hear = () => {};
    const quiet = new Promise<undefined>((stalled) => {
        hear = () => {
            callOff();
            callOff = afterShown(stalledSeconds, () => stalled(undefined));
        };
    });
    hear();
    const first = read(address, { signal }, hear);
    //  Past the browser's store, where it would wait for the first to be whole.
    const second = Promise.race([quiet, first.catch(() => undefined)]).then((file) => file ?? read(address, { signal, cache: "no-store" }));
    try {
        return await Promise.any([first, second]);
    } catch (why) {
        console.error(`${address} was not read.`, why);
        return undefined;
    } finally {
        callOff();
        stop.abort();
    }
}
