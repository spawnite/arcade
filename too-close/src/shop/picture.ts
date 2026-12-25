/** The pictures of a piece for the roof, under public/shop. */
export const picture = (name: string) => ({ icon: `shop/${name}-icon.png`, images: [{ src: `shop/${name}.webp`, label: "On the truck" }] });
/** Those of a whole truck, from behind as others see it, and from ahead. */
export const twoViews = (name: string) => ({
    icon: `shop/${name}-icon.png`,
    images: [
        { src: `shop/${name}.webp`, label: "Back" },
        { src: `shop/${name}-front.webp`, label: "Front" },
    ],
});
