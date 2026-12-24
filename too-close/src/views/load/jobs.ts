import LoadWorker from "./load.worker?worker&inline";
import { afterShown } from "./shown";
import { doJob, type JobName, type Made, type Work } from "./work";

interface Thread {
    worker: Worker;
    /** What waits for an answer. Undefined says the thread could not do it. */
    waiting: Map<number, (made: unknown) => void>;
    /** Ends it, and gives what it still held to the page. */
    giveUp: (why: string) => void;
    /** Stops the count of its silence. */
    callOff?: () => void;
}

/** A thread this long without an answer is taken for dead: some browsers end one and send no word.
 *  The leaves, the longest sum, took 0.5 s here, so a phone ten times slower still has time. */
export const silentSeconds = 12;

//  The leaves take the longest by far, so they have a thread to themselves.
const threads: Partial<Record<"leaves" | "rest", Thread>> = {};
let lastId = 0;
/** One worker that was lost speaks for the next ones: the page does all that is left. */
let areLost = false;

function open(key: keyof typeof threads) {
    const worker = new LoadWorker();
    const end = () => {
        thread.callOff?.();
        worker.terminate();
        if (threads[key] === thread) delete threads[key];
    };
    const thread: Thread = {
        worker,
        waiting: new Map(),
        giveUp(why) {
            console.warn("A load worker is gone, so the page does its work itself:", why);
            areLost = true;
            end();
            for (const resolve of thread.waiting.values()) resolve(undefined);
            thread.waiting.clear();
        },
    };
    const settle = (id: number, made: unknown) => {
        thread.waiting.get(id)?.(made);
        thread.waiting.delete(id);
        if (thread.waiting.size > 0) listen(thread);
        //  Nothing left to do: its memory goes back.
        else end();
    };
    worker.onmessage = ({ data: [id, made, why] }: MessageEvent<[number, unknown, string?]>) => {
        if (why) console.warn("A load worker could not, so the page does it itself:", why);
        settle(id, made);
    };
    worker.onerror = ({ message }) => thread.giveUp(message || "it did not start");
    worker.onmessageerror = () => thread.giveUp("its answer could not be read");
    return thread;
}

function listen(thread: Thread) {
    thread.callOff?.();
    thread.callOff = afterShown(silentSeconds, () => thread.giveUp(`no answer in ${silentSeconds} s`));
}

function askThread(name: JobName, args: unknown[]) {
    if (areLost || typeof Worker === "undefined") return undefined;
    const key = name === "leaves" ? "leaves" : "rest";
    try {
        const thread = (threads[key] ??= open(key));
        const id = ++lastId;
        thread.worker.postMessage([id, name, args]);
        //  The silence counts from its last answer, not from the last question.
        if (thread.waiting.size === 0) listen(thread);
        return new Promise<unknown>((resolve) => void thread.waiting.set(id, resolve));
    } catch (why) {
        threads[key]?.giveUp(String(why));
        return undefined;
    }
}

/** Starts one of the load's sums (work.ts) on another thread, or on the page's
 *  own where a worker cannot. Settles to nothing when neither can. */
export async function startJob<Name extends JobName>(name: Name, ...args: Parameters<Work[Name]>): Promise<Made<Name> | undefined> {
    const made = await askThread(name, args);
    if (made !== undefined) return made as Made<Name>;
    try {
        return await doJob(name, args);
    } catch (why) {
        //  A test's page has no canvas and no files.
        if (typeof Worker !== "undefined") console.error(`The load's ${name} failed.`, why);
        return undefined;
    }
}
