import { everyPaint, readPaintItem } from "../../car/items";

/** Each paint's color: the picker's first, in its order. */
export const paints = everyPaint.map(({ color }) => color);

export const readPaint = (paint: number) => readPaintItem(paint).color;
