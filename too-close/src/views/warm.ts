//  What is hidden at the start, such as a car's thinned body or a flying clod,
//  is drawn as nothing at all until the loading screen has had pictures of it.
//  Counted from the shaders' landing: the pictures before it draw no scene, and
//  a shadow's shader is made by the first picture that casts it, not before.

let left = 12;
let isShown = false;

/** Whether hidden things are still drawn for their shaders' sake. */
export const isWarming = () => left > 0;

/** Whether the page draws pictures yet: before, its shaders are made behind the loading screen, all at once. */
export const hasPictures = () => isShown;

/** Once a picture. */
export function stepWarm(isCompiled: boolean) {
    isShown = isCompiled;
    if (isCompiled && left > 0) left--;
}
