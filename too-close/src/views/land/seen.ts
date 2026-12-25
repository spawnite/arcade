import { Box3, Frustum, Matrix4, type PerspectiveCamera } from "three";

//  What the camera could see, so the crowds on the land leave out the rest.

const frustum = new Frustum();
const seenBy = new Matrix4();
const inverse = new Matrix4();

/** Reads where the camera looks now. */
export function lookFrom(camera: PerspectiveCamera) {
    camera.updateMatrixWorld();
    inverse.copy(camera.matrixWorld).invert();
    frustum.setFromProjectionMatrix(seenBy.multiplyMatrices(camera.projectionMatrix, inverse), camera.coordinateSystem, camera.reversedDepth);
}

/** Whether a ball at x, y, z could be in the picture. */
export function isInSight(x: number, y: number, z: number, radius: number) {
    for (const { normal, constant } of frustum.planes) if (normal.x * x + normal.y * y + normal.z * z + constant < -radius) return false;
    return true;
}

const box = new Box3();
/** Whether any land from x0, z0 to x1, z1 could be in the picture. It lies between -8 and 6 metres high (src/world/land.ts). */
export function isLandInSight(x0: number, z0: number, x1: number, z1: number) {
    box.min.set(x0, -8, z0);
    box.max.set(x1, 6, z1);
    return frustum.intersectsBox(box);
}
