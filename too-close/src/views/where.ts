import type { Texture } from "three/webgpu";
import { dFdx, dFdy, float, Fn, If, texture, vec2, vec4 } from "three/tsl";

/** `value`, worked out right here and not where it is first read: a slope read first in a branch would be worked out in
 *  there, where a dot's neighbors may be missing. `plain` is any value of its kind. */
export const workedOut = (value: any, plain: any): any => {
    const said = plain.toVar() as any;
    said.assign(value);
    return said;
};
/** How much `spot` changes from a dot to the next, across and down. For a branch that reads a sheet. */
export const slopesOf = (spot: any) => [workedOut(dFdx(spot), vec2(0)), workedOut(dFdy(spot), vec2(0))] as const;

/** What `look` says where `is` holds, and `plain` elsewhere: a look whose share is nothing is not made there. In `look` the
 *  card has no neighbors to tell a sheet's sharpness by, so one that is read softly far off takes its slopes from outside.
 *  `shared` are numbers it reads that others read too: worked out before, or each would work them out again. */
export const lookWhere = (is: any, plain: any, look: () => any, ...shared: any[]): any =>
    (Fn(() => {
        for (const one of shared) workedOut(one, float(0));
        const said = plain.toVar() as any;
        If(is, () => {
            said.assign(look());
        });
        return said;
    }) as any)().toVar();
/** `sheet` at `spot` where `is` holds, and nothing elsewhere. How sharp it is there is told by its slopes, taken before. */
export const sampleWhere = (sheet: Texture, is: any, spot: any): any =>
    (Fn(() => {
        const slopes = slopesOf(spot);
        const said = vec4(0).toVar() as any;
        If(is, () => {
            said.assign((texture(sheet, spot) as any).grad(...slopes));
        });
        return said;
    }) as any)().toVar();
