//  Whose name stands over their truck in a match, and where. One rule: every truck near mine shows it, as the names round
//  you do in a party game, and a friend shows it however far, as a squad's do in a battle royale. A hit, a slam or a
//  fight changes nothing. Pure, in page pixels.

export const nameRule = {
    /** Metres from my truck up to which a name stands whole, and at which it is gone. */
    whole: 45,
    gone: 60,
    /** One that is not up yet comes only this near. */
    comesAt: 52,
    /** How many at once, friends among them. */
    most: 6,
    /** A phone's names are as large, on a picture half as wide. */
    mostByFinger: 4,
    /** How much nearer another truck must be to take a place that is taken. */
    keeps: 0.8,
    /** Seconds its place must stay clear before it comes: one that only sweeps by has none. */
    waits: 0.35,
    /** Seconds ahead that its place must be clear too, as it moves across the picture now. */
    ahead: 1.2,
    /** Seconds it stands at the least, whoever comes nearer meanwhile. */
    stands: 1.5,
    /** Seconds a name takes to come, and to go. */
    comes: 0.25,
    goes: 0.12,
};

/** A box on the page by its middle, its foot and its size. */
export interface NameBox {
    left: number;
    top: number;
    half: number;
    tall: number;
    /** My own truck: a name that stands may cross it, and none comes up there. */
    isSoft?: boolean;
}
export interface Named extends NameBox {
    /** Metres from my truck. */
    far: number;
    /** A friend, whoever I watch, or somebody who speaks. */
    isAlways: boolean;
    /** Whether its place is in the picture, and under none of my own controls. */
    isFree: boolean;
    /** Whether it stood in the picture before, */
    wasOn: boolean;
    /** and over another's name. */
    wasRaised: boolean;
    /** Where it was across the picture, and how fast it goes there, in pixels a second. */
    wasLeft: number;
    pace: number;
    /** Seconds it has stood, and seconds its place has been clear, both kept here from one frame to the next. */
    stood: number;
    waited: number;
    /** Worked out here: 0 to 1, and how many pixels higher than its place. */
    shows: number;
    raised: number;
}

/** How much of a name shows at that distance: no line at which it blinks. */
export const readNameShare = (far: number) => Math.max(0, Math.min(1, (nameRule.gone - far) / (nameRule.gone - nameRule.whole)));

const isOver = (name: NameBox, top: number, other: NameBox, room: number) =>
    Math.abs(other.left - name.left) < other.half + name.half * room && top > other.top - other.tall && top - name.tall < other.top;
const isYoung = ({ wasOn, stood }: Named) => wasOn && stood < nameRule.stands;
/** Who already has a name keeps it, unless another is clearly nearer. One over another's stays over it. */
const rank = (name: Named) => (name.isAlways ? 0 : isYoung(name) ? 1000 : 2000) + rankFar(name);
const rankFar = ({ far, wasOn, wasRaised }: Named) => far * (wasOn ? nameRule.keeps : 1) * (wasRaised ? 1.15 : 1);

const laid: { box: NameBox; isRaised: boolean }[] = [];
/** Whether a name would stand on words or out of the picture before anybody has read it. */
const isSoonGone = ({ left, top, half, tall, pace }: Named, taken: readonly NameBox[], wide: number) =>
    [0.5, 1].some((share) => {
        const then = left + pace * nameRule.ahead * share;
        return then < half * 0.5 || then > wide - half * 0.5 || taken.some((box) => !box.isSoft && isOver({ left: then, top, half, tall }, top, box, 1));
    });
/** Works out `shows` and `raised` of every truck's name. None lies on a taken box, nor on another name: the farther of
 *  two goes over the nearer, and a third there has none. */
export function layNames(names: Named[], taken: readonly NameBox[], most: number, passed: number, wide: number) {
    laid.length = 0;
    names.sort((a, b) => rank(a) - rank(b));
    for (const name of names) {
        name.shows = 0;
        name.raised = 0;
        const waited = name.waited + passed;
        if (passed > 0) {
            const pace = (name.left - name.wasLeft) / passed;
            name.pace = Number.isNaN(name.wasLeft) ? 0 : name.pace + (pace - name.pace) * Math.min(1, passed * 8);
            name.wasLeft = name.left;
        }
        name.waited = 0;
        const isYet = isYoung(name);
        name.stood = name.wasOn ? name.stood + passed : 0;
        const share = name.isAlways ? 1 : !name.wasOn && name.far > nameRule.comesAt ? 0 : Math.max(isYet ? 0.6 : 0, readNameShare(name.far));
        if (share <= 0 || !name.isFree || laid.length >= most) continue;
        //  A little more room to come up than to stay, or two side by side would trade.
        const room = name.wasOn && !name.wasRaised ? 1 : 1.3;
        const under = laid.find(({ box }) => isOver(name, name.top, box, room));
        if (under?.isRaised) continue;
        const top = under ? under.box.top - under.box.tall : name.top;
        if (under && laid.some(({ box }) => box !== under.box && isOver(name, top, box, 1))) continue;
        if (taken.some((box) => !(box.isSoft && name.wasOn) && isOver(name, top, box, 1))) continue;
        if (!name.wasOn && !name.isAlways && isSoonGone(name, taken, wide)) continue;
        name.waited = waited;
        if (name.wasOn || waited >= nameRule.waits) name.shows = share;
        name.raised = name.top - top;
        laid.push({ box: { left: name.left, top, half: name.half, tall: name.tall }, isRaised: !!under });
    }
}
