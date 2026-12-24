import { paintItems, readPaintItem } from "../../car/items";

/** Each paint's color, by its place in the picker. */
export const paints = paintItems.map(({ color }) => color);

export const readPaint = (paint: number) => readPaintItem(paint).color;
