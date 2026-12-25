import { AdditiveBlending, Color, InstancedMesh, Matrix4, MeshBasicNodeMaterial, PlaneGeometry, Quaternion, Vector3 } from "three/webgpu";
import { clamp, float, length, positionWorld, pow, uv } from "three/tsl";
import { often } from "../effects/send";
import { stormUniforms } from "../storm/atmosphere";
import { readBefore } from "../storm/behind";
import { sight } from "../sight";
import { most } from "./carData";
import { readLightPoint } from "./carShape";

/** The glow about the lamp of each risen instrument, a card to each that faces
 *  the lens, never smaller than the eye can find. For the plainest level, whose
 *  trucks are solid all through; the panes of the others hold their own (carSkin.ts). */
export function makeLampGlow() {
    const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending });
    material.opacityNode = pow(clamp(float(1).sub(length((uv() as any).sub(0.5)).mul(2)), 0, 1), 2.4).mul(0.6).mul(readBefore(positionWorld)) as any;
    material.fog = false;
    const mesh = new InstancedMesh(new PlaneGeometry(1, 1), material, most);
    mesh.instanceMatrix.setUsage(often);
    mesh.setColorAt(0, new Color());
    mesh.instanceColor!.setUsage(often);
    mesh.frustumCulled = false;
    mesh.renderOrder = 22;
    const at = new Vector3();
    const size = new Vector3();
    const matrix = new Matrix4();
    const still = new Quaternion();
    const tint = new Color();
    let count = 0;
    return {
        mesh,
        begin() {
            count = 0;
        },
        put(body: Matrix4, stands: { open: number; headTurn: number; headTip: number; foot: readonly [number, number, number] }, paint: Color) {
            if (stands.open < 0.2) return;
            const { x, y, z } = readLightPoint(stands.open, stands.headTurn, stands.headTip, stands.foot);
            at.set(x, y, z).applyMatrix4(body);
            size.setScalar(Math.max(at.distanceTo(stormUniforms.eye.value) * 0.034, 0.6));
            mesh.setMatrixAt(count, matrix.compose(at, sight.camera?.quaternion ?? still, size));
            const most = Math.max(paint.r, paint.g, paint.b, 0.05);
            const lit = stands.open ** 3 * 2.2;
            mesh.setColorAt(count, tint.setRGB((paint.r / most) ** 1.6 * lit, (paint.g / most) ** 1.6 * lit, (paint.b / most) ** 1.6 * lit));
            count++;
        },
        flush() {
            mesh.count = count;
            mesh.visible = count > 0;
            if (count) mesh.instanceMatrix.needsUpdate = mesh.instanceColor!.needsUpdate = true;
        },
    };
}
