import { lendSystemRecords } from "@spawnite/engine/testing";

//  Every world a test makes lends its systems' records, as `spawnite play`'s
//  room does, so a rule that uses a record after removing its trait throws
//  here rather than finishing on the old value, as a published room does.
lendSystemRecords();

//  A round has one storm here, as most tests count on. One of a second storm says so itself.
process.env["TAKE_SECOND"] ??= "none";

//  jsdom lays nothing out and has no ResizeObserver, which every browser has.
if (typeof window !== "undefined")
    window.ResizeObserver ??= class {
        observe() {}
        unobserve() {}
        disconnect() {}
    };
