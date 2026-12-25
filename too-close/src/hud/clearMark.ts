/** Something the mark must not lie on, in the picture's pixels. */
interface Block {
    left: number;
    half: number;
    top: number;
    foot: number;
}

interface Mark {
    /** Its middle, across. */
    left: number;
    /** Its foot. */
    top: number;
    half: number;
    tall: number;
    /** The picture's width. */
    width: number;
}

/**
 * The place nearest to where the mark points that lies on nothing. Where there
 * is none it lies on `soft` before `hard`, and where words fill the picture at
 * its height it goes under them.
 */
export function clearMark({ left, top, half, tall, width }: Mark, hard: readonly Block[], soft: readonly Block[]) {
    const within = (at: number) => Math.max(half, Math.min(width - half, at));
    const find = (blocks: readonly Block[]) => {
        const near = blocks.filter((block) => top - tall < block.foot && top >= block.top);
        let best: number | undefined;
        for (const at of [left, ...near.flatMap((block) => [block.left - half - block.half, block.left + half + block.half])]) {
            if (at !== within(at) && at !== left) continue;
            const wanted = within(at);
            if (near.some((block) => Math.abs(wanted - block.left) < half + block.half - 0.01)) continue;
            if (best === undefined || Math.abs(wanted - left) < Math.abs(best - left)) best = wanted;
        }
        return best;
    };
    const at = find([...hard, ...soft]) ?? find(hard);
    if (at !== undefined) return { left: at, top };
    const foot = Math.max(...hard.filter((block) => top - tall < block.foot && top >= block.top).map((block) => block.foot));
    return { left: within(left), top: foot + tall };
}
