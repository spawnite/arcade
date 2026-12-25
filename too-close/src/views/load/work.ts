import { joinTruck } from "../car/bareJoin";
import { readModel, readPlain } from "../car/carFile";
import { paintFields } from "../land/fieldPaint";
import { paintLeaves } from "../land/leaves";
import { readScan } from "../land/scanRead";
import { makeNoise } from "../storm/noiseData";

/** What is worked out while the page loads, by name. No three.js in any of it. */
export const work = { leaves: paintLeaves, noise: makeNoise, fields: paintFields, model: readModel, plain: readPlain, join: joinTruck, scan: readScan };

export type Work = typeof work;
export type JobName = keyof Work;
export type Made<Name extends JobName> = Awaited<ReturnType<Work[Name]>>;
export const doJob = async <Name extends JobName>(name: Name, args: Parameters<Work[Name]>) => (await (work[name] as (...all: unknown[]) => unknown)(...args)) as Made<Name>;
