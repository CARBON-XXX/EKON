import * as THREE from 'three';
import { CAMERA_PRESETS, getHandReadPose, getHandSize } from './spatialAnchors';

/** Left edge of the charts let down on the right, in pixels: `--ekon-solo-ap-left` in index.css */
const chartsLeft = (width: number): number =>
  width - THREE.MathUtils.clamp(width * 0.36, 414, 436) - THREE.MathUtils.clamp(width * 0.14, 96, 260);

/** Where the room for a card ends beside the charts, across the picture from -1 to 1 */
export const cardRoomEnd = (width: number): number => ((chartsLeft(width) - 20) / width) * 2 - 1;

/** The gauges on the left and the levers on the right stay in the picture down to a nearly square window */
export const deskFov = (aspect: number): number => THREE.MathUtils.clamp(74 / aspect, 41, 56);

const CARD_HALF_WIDTH = 0.67;

/** How far to the right a card of the hand can be held up beside the charts */
export function handReadLimitX(width: number, height: number): number {
  const eye = new THREE.PerspectiveCamera(deskFov(width / height), width / height);
  eye.position.set(...CAMERA_PRESETS.overview.position);
  eye.lookAt(...CAMERA_PRESETS.overview.lookAt);
  eye.updateMatrixWorld(true);
  const [, y, z] = getHandReadPose(0, 1).position;
  const across = (x: number) => new THREE.Vector3(x, y, z).project(eye).x;
  const at = across(0);
  const perUnit = across(1) - at;
  const half = CARD_HALF_WIDTH * getHandSize().read;
  return Math.max((cardRoomEnd(width) - at) / perUnit - half, (-0.97 - at) / perUnit + half);
}
