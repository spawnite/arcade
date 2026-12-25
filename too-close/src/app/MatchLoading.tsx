import { LoadingProblemKind, LoadingScreen, useWorldRead, type GameLoadingScreenProps } from "@spawnite/engine";
import { useInsertionEffect } from "react";
import { readSaid } from "../hud/arrival";
import { readWait } from "../hud/waitWords";

const said = readSaid();
const [mode, ...goal] = said?.line?.split("\n") ?? [];
const own = said && { title: said.name, line: said.tagline };

/** The loading screen of a page its player was moved to, as public/arrival.js began it. */
function MatchLoading(props: GameLoadingScreenProps) {
    //  The engine takes the page's first screen down in this commit and keeps the game's name off it, for its menu and for
    //  the screen of a game that stopped: it finds the game's own there again.
    useInsertionEffect(() => {
        const first = document.getElementById("spawnite-loading");
        for (const [part, words] of [["name", said!.name], ["tagline", said!.tagline]] as const) {
            const element = first?.querySelector(`[data-loading-${part}]`);
            if (element) element.textContent = words;
        }
    }, []);
    //  Once the room has answered, when its match starts. Under the mode and not beside the bar, whose words are read aloud.
    const wait = useWorldRead(readWait);
    if (props.problem?.kind === LoadingProblemKind.Failure) return <LoadingScreen {...props} {...own} />;
    return <LoadingScreen {...props} {...said} line={wait && mode ? [`${mode}. ${wait}`, ...goal].join("\n") : said!.line} />;
}

/** Any later cover, such as a rejoin's, is of no move. */
const Later = (props: GameLoadingScreenProps) => <LoadingScreen {...props} {...own} />;

/** What Game takes beside its own on such a page. */
export const dress = said ? { loadingScreen: MatchLoading, sceneChangeScreen: Later, menu: { title: said.name } } : {};
