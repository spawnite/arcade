//  A page the player was moved to says so from its first picture (src/hud/arrival.ts keeps the note). A plain script in
//  the head, for it has to run before the engine's loading screen is painted, and the site refuses one written in the page.
(function () {
    var note;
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
    var way = performance.getEntriesByType("navigation")[0];
    if (!(age < 2500) || (way && way.type === "reload") || typeof note.title !== "string" || typeof note.label !== "string") return;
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
    watch.observe(document.documentElement, { childList: true, subtree: true });
    document.addEventListener("DOMContentLoaded", function () { watch.disconnect(); });
})();
