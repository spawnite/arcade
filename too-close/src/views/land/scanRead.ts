//  Reads a packed scan's points. No three.js here: a worker runs this (load/load.worker.ts), since on a phone it held a
//  picture right after the loading screen.

type Points = Uint8ClampedArray<ArrayBuffer>;

/** The points of a picture file, `width` by `height`, as red, green, blue and alpha. */
export async function readScan(file: ArrayBuffer, width: number, height: number): Promise<Points> {
    const image = await createImageBitmap(new Blob([file], { type: "image/webp" }), { colorSpaceConversion: "none" });
    const canvas = typeof OffscreenCanvas === "function" ? new OffscreenCanvas(width, height) : Object.assign(document.createElement("canvas"), { width, height });
    const pen = canvas.getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
    if (!pen) throw new Error("There is no canvas to read a scan with.");
    pen.drawImage(image, 0, 0);
    image.close();
    return pen.getImageData(0, 0, width, height).data as Points;
}
