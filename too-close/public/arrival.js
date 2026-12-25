//  Safari's engine, which every browser of an iPhone runs on, never frees a page in which three.js once called
//  AbortSignal.any, as it does for each file it loads: every move between the lobby and a match left the whole page before it
//  in memory. Without it three takes the way it has for older browsers, and only LoadingManager.abort is lost, which nobody
//  here calls. It has to go before the game's first file.
try {
    if (/^Apple/.test(navigator.vendor)) AbortSignal.any = undefined;
} catch {
    //  A browser that lets nobody change it keeps its pages, as before.
}
//  A page the player was moved to says so from its first picture (src/hud/arrival.ts keeps the note). A plain script in
//  the head, for it has to run before the engine's loading screen is painted, and the site refuses one written in the page.
(function () {
    var note, way = 0;
    var keep = begin();
    try {
        note = JSON.parse(sessionStorage.getItem("too-close-arrival"));
        //  Once: a refresh is a first load again.
        sessionStorage.removeItem("too-close-arrival");
    } catch {
        return;
    }
    //  Kept twice a second until the page that left was gone: an older one is of a move that never came. The site's page
    //  waits for a press after a refresh, which takes longer; a page on its own says itself that it was refreshed.
    var age = Date.now() - performance.now() - (note && note.at);
    var navigation = performance.getEntriesByType("navigation")[0];
    if (!(age < 2500) || (navigation && navigation.type === "reload") || typeof note.title !== "string" || typeof note.label !== "string") return;
    way = note.way | 0;
    keep(false);
    var watch = new MutationObserver(show);
    function show() {
        var find = function (part) {
            return document.querySelector("#spawnite-loading [data-loading-" + part + "]");
        };
        var name = find("name"), line = find("tagline"), mark = find("mark"), words = find("words");
        if (!name || !line || !mark || !words) return;
        watch.disconnect();
        //  The engine reads the game's name and line off this screen: the app hands them on (src/app/MatchLoading.tsx).
        document.documentElement.dataset.arrival = JSON.stringify({ title: note.title, line: note.line, label: note.label, name: name.textContent, tagline: line.textContent });
        name.textContent = note.title;
        if (note.line) line.textContent = note.line;
        words.textContent = note.label;
        mark.setAttribute("aria-valuetext", note.label);
    }
    /** Keeps on the device that a page began, before a file of the game is here: a page whose files never come leaves this
     *  one word. The game takes the page before out of <html data-trip> and goes on from there (src/hud/keptTrip.ts). */
    function begin() {
        var began = Date.now() - performance.now(), page = document.documentElement.dataset, last = null, wasHidden = document.hidden, hasClosed = false;
        function keep(isClosing) {
            //  From here on the game keeps its own word.
            if (page.trip === undefined) return;
            try {
                localStorage.setItem("too-close-trip", JSON.stringify({ way: way, step: 1, began: began, saidAt: Date.now(), hasClosed: isClosing, wasHidden: wasHidden }));
                sessionStorage.setItem("too-close-trip-tab", String(began));
            } catch {
                //  The browser keeps nothing: the next page tells of itself alone.
            }
        }
        try {
            last = { kept: localStorage.getItem("too-close-trip"), tab: sessionStorage.getItem("too-close-trip-tab") };
        } catch {
            //  Nothing kept.
        }
        page.trip = JSON.stringify(last);
        keep(false);
        //  How long somebody waited for files that never came is told by the goodbye alone.
        window.addEventListener("pagehide", function () { hasClosed = true; keep(true); });
        window.addEventListener("pageshow", function (event) { if (event.persisted) { hasClosed = false; keep(false); } });
        //  A browser hides a page once it said goodbye too, which says nothing of a phone that was locked.
        document.addEventListener("visibilitychange", function () { if (!hasClosed) { wasHidden = document.hidden; keep(false); } });
        return keep;
    }
    watch.observe(document.documentElement, { childList: true, subtree: true });
    document.addEventListener("DOMContentLoaded", function () { watch.disconnect(); });
})();
