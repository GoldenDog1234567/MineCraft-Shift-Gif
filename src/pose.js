// 姿势：站立 / 蹲下（潜行）/ 跳起攻击 关键帧。
// 约定：所有 *Pitch / armSpread / legPitch 角度的正方向 = 朝角色面朝的方向（+z）前摆或前倾；
//       torsoYaw 正 = 右肩向前转（出右拳），负 = 右肩向后蓄力。
import { REST } from './player.js';

export const STAND_POSE = Object.freeze({
  rootY: 0,
  rootZ: 0,
  torsoPitch: 0, // 上半身绕髋部前倾 / 后仰
  torsoYaw: 0, // 上半身绕竖直轴转体
  torsoY: 0,
  torsoZ: 0,
  headPitch: 0, // 头部相对躯干俯仰
  headYaw: 0,
  headY: 0,
  headZ: 0,
  armRPitch: 0, // 右臂前后摆（正 = 向前，1.55 ≈ 水平前伸）
  armLPitch: 0, // 左臂前后摆
  armRYaw: 0, // 右臂向身体中线挥动
  armRSpread: 0, // 手臂向身体外侧张开（正 = 向外）
  armLSpread: 0,
  legPitch: 0, // 双腿绕髋部前后摆（正 = 向前）
  legY: 0,
  legZ: 0,
});

/**
 * 蹲姿（和 steve.gif 对照逐像素拟合；正/背视角通用）。
 * 头部不随躯干前倾（headPitch 补偿），脚掌保持原位，臀部后移。
 */
export const SNEAK_POSE = Object.freeze({
  ...STAND_POSE,
  rootY: -1.8,
  rootZ: -1.2,
  torsoPitch: 0.2141,
  torsoY: -1.5645,
  torsoZ: -1.4883,
  headPitch: -0.2186,
  headY: -0.586,
  headZ: -0.0187,
  armRPitch: -0.1657,
  armLPitch: -0.1657,
  armRSpread: 0.0788,
  armLSpread: 0.0788,
  legPitch: -0.0528,
  legY: 0.4031,
  legZ: -2.6984,
});

// 右手先在身体外侧抬起，然后向前、向内扫过身体中线。
function airborneSwing(height, progress, crouch = 1) {
  const pose = blendPose(STAND_POSE, SNEAK_POSE, crouch);
  const torsoYaw = Math.sin(Math.sqrt(progress) * 2 * Math.PI) * 0.2;
  const swing = Math.sin((1 - (1 - progress) ** 4) * Math.PI);
  const windup = Math.max(0, 1 - Math.abs(progress - 0.08) / 0.08);
  const sweep = Math.max(0, 1 - Math.abs(progress - 0.38) / 0.29);
  return {
    ...pose,
    rootY: pose.rootY + height,
    torsoYaw,
    headYaw: -torsoYaw,
    armRPitch: pose.armRPitch + 1.2 * swing + 0.55 * windup + 0.55 * sweep,
    armRYaw: -0.25 * windup + 0.9 * sweep,
    armRSpread: pose.armRSpread + 0.95 * windup - 0.7 * sweep,
  };
}

const BLOCK_HEIGHT = 16;

export const ATTACK_KEYFRAMES = Object.freeze([
  STAND_POSE,
  { ...STAND_POSE, rootY: 4.5 },
  airborneSwing(8.5, 0, 0.4),
  airborneSwing(12, 0, 0.8),
  airborneSwing(14.5, 0.08),
  airborneSwing(BLOCK_HEIGHT, 0.16),
  airborneSwing(BLOCK_HEIGHT, 0.25),
  airborneSwing(15, 0.38),
  airborneSwing(12.5, 0.54),
  airborneSwing(9, 0.72),
  airborneSwing(4.5, 0.9),
  SNEAK_POSE,
  SNEAK_POSE,
  SNEAK_POSE,
  blendPose(SNEAK_POSE, STAND_POSE, 0.5),
  STAND_POSE,
]);

export function blendPose(a, b, t) {
  const out = {};
  for (const key of Object.keys(STAND_POSE)) {
    const av = a[key] ?? 0;
    const bv = b[key] ?? 0;
    out[key] = av + (bv - av) * t;
  }
  return out;
}

/** 在每对相邻帧（含首尾循环）之间插入中间帧 */
function withInbetweens(frames) {
  const out = [];
  for (let i = 0; i < frames.length; i++) {
    out.push(frames[i]);
    out.push(blendPose(frames[i], frames[(i + 1) % frames.length], 0.5));
  }
  return out;
}

/**
 * 生成预览/导出的帧序列。
 * @param {'crouch'|'attack'} action
 * @param {boolean} smooth 平滑过渡：蹲起 2→4 帧，跳起攻击 16→32 帧（帧数翻倍，含中间帧）
 */
export function buildPoseList(action, smooth) {
  if (action === 'attack') {
    return smooth ? withInbetweens(ATTACK_KEYFRAMES) : [...ATTACK_KEYFRAMES];
  }
  if (!smooth) return [SNEAK_POSE, STAND_POSE];
  const mid = blendPose(SNEAK_POSE, STAND_POSE, 0.5);
  return [SNEAK_POSE, mid, STAND_POSE, mid];
}

export function applyPose(player, pose) {
  const p = { ...STAND_POSE, ...pose };
  const rig = player.userData.rig;
  const { head, body, rightArm, leftArm, rightLeg, leftLeg } = player.skin;

  player.position.set(0, p.rootY, p.rootZ);

  rig.rotation.set(p.torsoPitch, p.torsoYaw, 0);
  rig.position.set(REST.hip.x, REST.hip.y + p.torsoY, REST.hip.z + p.torsoZ);

  head.rotation.set(p.headPitch, p.headYaw, 0);
  head.position.set(REST.head.x, REST.head.y + p.headY, REST.head.z + p.headZ);

  body.rotation.set(0, 0, 0);
  body.position.set(REST.body.x, REST.body.y, REST.body.z);

  rightArm.rotation.set(-p.armRPitch, p.armRYaw, -p.armRSpread);
  leftArm.rotation.set(-p.armLPitch, 0, p.armLSpread);
  rightArm.position.set(-REST.armX, REST.armY, 0);
  leftArm.position.set(REST.armX, REST.armY, 0);

  rightLeg.rotation.set(-p.legPitch, 0, 0);
  leftLeg.rotation.set(-p.legPitch, 0, 0);
  rightLeg.position.set(REST.legR.x, REST.legR.y + p.legY, REST.legR.z + p.legZ);
  leftLeg.position.set(REST.legL.x, REST.legL.y + p.legY, REST.legL.z + p.legZ);
}
