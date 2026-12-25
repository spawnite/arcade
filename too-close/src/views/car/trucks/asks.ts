/** Asks for what is worn once. What failed is asked for once more each time the trucks line up or drive off. */
export function makeAsks<Name>(fetch: (name: Name) => Promise<void>) {
    const asked = new Set<Name>();
    const failed = new Set<Name>();
    let wasLined: boolean | undefined;
    return {
        begin(isLined: boolean) {
            if (isLined === wasLined) return;
            wasLined = isLined;
            for (const name of failed) asked.delete(name);
            failed.clear();
        },
        hasFailed: (name: Name) => failed.has(name),
        ask(name: Name) {
            if (asked.has(name)) return;
            asked.add(name);
            fetch(name).catch((why: unknown) => {
                failed.add(name);
                console.error("A sold truck did not load.", why);
            });
        },
    };
}
