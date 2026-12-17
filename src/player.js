// 玩家模型：复用 skinview3d 的 PlayerObject（正确的 UV、slim 支持、第二层外套/帽子），
// 并把头/躯干/手臂归到以髋部为轴心的 rig 组里，方便做前倾的蹲姿。
import * as THREE from 'three';
import { PlayerObject } from '../vendor/skinview3d-model.js';

/** 骨架静止位置（skin 局部坐标；skin 原点在脖子/肩顶，脚底 y = -24） */
export const REST = Object.freeze({
  hip: { x: 0, y: -12, z: 0 },
  head: { x: 0, y: 12, z: 0 }, // 相对 rig
  body: { x: 0, y: 6, z: 0 }, // 相对 rig
  armX: 5,
  armY: 10, // 相对 rig
  legR: { x: -1.9, y: -12, z: -0.1 },
  legL: { x: 1.9, y: -12, z: -0.1 },
});

/**
 * @param {HTMLCanvasElement} skinCanvas 规范化后的皮肤贴图：64×64，或 128×128 等高清尺寸（正方形）
 * @param {'default'|'slim'} modelType
 *
 * 说明：skinview3d 的模型 UV 按“64 网格的相对比例”归一化（u = 网格坐标 / 64），
 * 而 128×128 / 256×256 高清皮肤只是同一布局的整体放大，所以同一组 UV 天然就能
 * 正确采样高清贴图（配合 NearestFilter 保留更细的像素细节），无需任何重映射。
 */
export function createPlayer(skinCanvas, modelType) {
  const player = new PlayerObject();
  player.name = 'player';
  player.cape.visible = false;
  player.elytra.visible = false;
  player.ears.visible = false;

  const texture = new THREE.CanvasTexture(skinCanvas);
  texture.colorSpace = THREE.NoColorSpace;
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;

  const skin = player.skin;
  skin.visible = true;
  skin.map = texture;
  // 先设定模型类型（slim 会重写手臂的 UV）
  skin.modelType = modelType === 'slim' ? 'slim' : 'default';

  for (const mat of [
    skin.layer1Material,
    skin.layer1MaterialBiased,
    skin.layer2Material,
    skin.layer2MaterialBiased,
  ]) {
    mat.roughness = 1;
    mat.metalness = 0;
    mat.envMapIntensity = 0;
    mat.needsUpdate = true;
  }

  // 以髋部为轴心重组上半身：头、躯干、双臂挂到 rig 下（相对 rig 定位）
  const rig = new THREE.Group();
  rig.name = 'rig';
  rig.position.set(REST.hip.x, REST.hip.y, REST.hip.z);
  const hip = rig.position.clone();

  skin.head.position.sub(hip); // (0, 12, 0)
  skin.body.position.sub(hip); // (0, 6, 0)
  skin.rightArm.position.sub(hip); // (-5, 10, 0)
  skin.leftArm.position.sub(hip); // (5, 10, 0)
  rig.add(skin.head, skin.body, skin.rightArm, skin.leftArm);
  skin.add(rig);

  player.userData.rig = rig;
  player.userData.texture = texture;
  player.userData.texSize = skinCanvas.width;
  return player;
}

export function disposePlayer(player) {
  if (!player) return;
  const tex = player.userData.texture;
  player.removeFromParent();
  player.traverse((obj) => {
    if (obj.isMesh) {
      obj.geometry?.dispose();
    }
  });
  for (const mat of [
    player.skin.layer1Material,
    player.skin.layer1MaterialBiased,
    player.skin.layer2Material,
    player.skin.layer2MaterialBiased,
  ]) {
    mat.map = null;
    mat.dispose();
  }
  tex?.dispose();
}
