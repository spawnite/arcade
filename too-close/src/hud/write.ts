//  The interface's own hand on the page.

export const make = (name: string, into: HTMLElement, tag = "div") => {
    const made = document.createElement(tag);
    made.className = name;
    into.appendChild(made);
    return made;
};

//  A write to the page costs even where it changes nothing, and most of these
//  are the same from one frame to the next: each is made only when it differs.
const styles = new WeakMap<HTMLElement, Record<string, string>>();
export const setStyle = (of: HTMLElement, name: "display" | "visibility" | "background" | "left" | "width" | "opacity" | "transform" | "order" | `--${string}`, value: string) => {
    let written = styles.get(of);
    if (!written) styles.set(of, (written = {}));
    if (written[name] === value) return;
    written[name] = value;
    of.style.setProperty(name, value);
};
/** Asking the page what stands there costs as much as many of the writes. */
const texts = new WeakMap<HTMLElement, string>();
export const setText = (of: HTMLElement, value: string) => {
    if (texts.get(of) === value) return;
    texts.set(of, value);
    if (of.textContent !== value) of.textContent = value;
};
export const setClass = (of: HTMLElement, name: string, isOn: boolean) => {
    if (of.classList.contains(name) !== isOn) of.classList.toggle(name, isOn);
};
export const setData = (of: HTMLElement, name: string, value: string) => {
    if (of.dataset[name] !== value) of.dataset[name] = value;
};
