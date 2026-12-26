//  Shader code on plain numbers: enough of three/tsl that a function written with it runs in a test and gives what a
//  picture would show at one spot. Everything runs as it is read, so a branch is taken or left on the spot.

type Given = Numbers | number;

export class Numbers {
    constructor(public n: number[]) {}
    read() {
        return this.n;
    }
    toVar() {
        return new Numbers([...this.read()]);
    }
    assign(other: Given) {
        const { length } = this.n;
        this.n = Array.from({ length }, (_, at) => pick(other, at));
    }
    setGroup() {
        return this;
    }
    get value(): number {
        return this.read()[0]!;
    }
}

/** What a shader reads from the page, as it stands at the read. */
class Uniform extends Numbers {
    constructor(private held: any) {
        super([]);
    }
    override read() {
        return typeof this.held === "number" ? [this.held] : this.held.toArray();
    }
    override get value() {
        return this.held;
    }
    override set value(next) {
        this.held = next;
    }
}

const read = (given: Given) => (given instanceof Numbers ? given.read() : [given]);
const pick = (given: Given, at: number) => {
    const all = read(given);
    return all.length === 1 ? all[0]! : all[at]!;
};
const each =
    (sum: (...values: number[]) => number) =>
    (...given: Given[]) =>
        new Numbers(Array.from({ length: Math.max(...given.map((one) => read(one).length)) }, (_, at) => sum(...given.map((one) => pick(one, at)))));
const join = (size: number) => (...given: Given[]) => {
    const all = given.flatMap(read);
    return new Numbers(all.length === 1 ? Array<number>(size).fill(all[0]!) : all);
};
const isTrue = (given: Given) => !!read(given)[0];

const sums = {
    add: each((a, b) => a + b),
    sub: each((a, b) => a - b),
    mul: each((a, b) => a * b),
    div: each((a, b) => a / b),
    mod: each((a, b) => a - b * Math.floor(a / b)),
    max: each(Math.max),
    min: each(Math.min),
    pow: each(Math.pow),
    negate: each((a) => -a),
    oneMinus: each((a) => 1 - a),
    fract: each((a) => a - Math.floor(a)),
    toInt: each(Math.trunc),
    floor: each(Math.floor),
    abs: each(Math.abs),
    sign: each(Math.sign),
    sin: each(Math.sin),
    cos: each(Math.cos),
    sqrt: each(Math.sqrt),
    atan: each((a, b = 1) => Math.atan2(a, b)),
    step: each((edge, a) => +(a >= edge)),
    exp: each(Math.exp),
    lessThan: each((a, b) => +(a < b)),
    greaterThan: each((a, b) => +(a > b)),
    greaterThanEqual: each((a, b) => +(a >= b)),
    and: each((a, b) => +(!!a && !!b)),
    notEqual: each((a, b) => +(a !== b)),
    or: each((a, b) => +(!!a || !!b)),
};
for (const [name, sum] of Object.entries(sums)) Object.defineProperty(Numbers.prototype, name, { value(...rest: Given[]) { return (sum as any)(this, ...rest); } });
for (const name of ["add", "sub", "mul"] as const) Object.defineProperty(Numbers.prototype, `${name}Assign`, { value(other: Given) { this.assign(sums[name](this, other)); } });
for (const letters of ["r", "g", "x", "y", "z", "w", "xy", "yz", "xz", "zw", "xyz"])
    Object.defineProperty(Numbers.prototype, letters, { get() { return new Numbers([...letters].map((letter) => this.read()[(letter < "s" ? "rgb" : "xyzw").indexOf(letter)])); } });

/** Thrown to leave a loop. */
const left = Symbol("left");

export const tsl = {
    ...sums,
    float: join(1),
    int: each(Math.trunc),
    vec2: join(2),
    vec3: join(3),
    vec4: join(4),
    mix: each((a, b, share) => a + (b - a) * share),
    clamp: each((a, low, high) => Math.min(high, Math.max(low, a))),
    smoothstep: each((low, high, a) => {
        const share = Math.min(1, Math.max(0, (a - low) / (high - low)));
        return share * share * (3 - 2 * share);
    }),
    length: (a: Given) => new Numbers([Math.hypot(...read(a))]),
    normalize: (a: Given) => each((one, long) => one / long)(a, Math.hypot(...read(a))),
    dot: (a: Given, b: Given) => new Numbers([read(a).reduce((sum, one, at) => sum + one * pick(b, at), 0)]),
    cross: (a: Given, b: Given) => {
        const [[ax, ay, az], [bx, by, bz]] = [read(a), read(b)] as [[number, number, number], [number, number, number]];
        return new Numbers([ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx]);
    },
    select: (is: Given, yes: Given, no: Given) => (isTrue(is) ? yes : no),
    Fn: (body: (...given: any[]) => any) => body,
    If: (is: Given, then: () => void) => {
        const isSo = isTrue(is);
        if (isSo) then();
        return { Else: (other: () => void) => void (isSo || other()) };
    },
    Loop: ({ start, end, name }: { start: Given; end: Given; name: string }, body: (given: any) => void) => {
        try {
            for (let at = read(start)[0]!; at < read(end)[0]!; at++) body({ [name]: new Numbers([at]) });
        } catch (thrown) {
            if (thrown !== left) throw thrown;
        }
    },
    Break: () => {
        throw left;
    },
    uniform: (held: any) => new Uniform(held),
    uniformArray: (held: any[]) => Object.assign(new Numbers([]), { element: (at: Given) => new Numbers(held[read(at)[0]!].toArray()) }),
    renderGroup: {},
    /** Every noise is even, and every spot of the picture the same. */
    texture3D: () => new Numbers([0.5, 0.5, 0.5, 0.5]),
};
