import { doJob, type JobName, type Work } from "./work";

//  A thread beside the page's own, for the load's long sums: on a phone they
//  held the loading bar still for seconds.

/** The memory behind every list in it, which is handed over rather than copied. */
function* findBuffers(made: unknown): Generator<ArrayBuffer> {
    if (ArrayBuffer.isView(made)) yield made.buffer as ArrayBuffer;
    else if (made && typeof made === "object") for (const part of Object.values(made)) yield* findBuffers(part);
}

self.onmessage = async ({ data: [id, name, args] }: MessageEvent<[number, JobName, Parameters<Work[JobName]>]>) => {
    const post = self.postMessage.bind(self) as (message: unknown, handed?: ArrayBuffer[]) => void;
    const from = performance.now();
    try {
        const made = await doJob(name, args);
        //  The last is how long it took, for tools/phoneload.mjs.
        post([id, made, undefined, performance.now() - from], [...new Set(findBuffers(made))]);
    } catch (why) {
        post([id, undefined, String(why)]);
    }
};
