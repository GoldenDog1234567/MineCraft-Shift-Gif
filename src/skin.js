// 皮肤加载与规范化：把任意合规的 Minecraft 皮肤图片转成 canvas，
// 并识别模型类型（经典 4 像素手臂 / 纤细 3 像素手臂）。
// 老版 64×32 皮肤的补全、纯色不透明背景的修正等逻辑来自 skinview-utils (MIT)。
import { loadSkinToCanvas, inferModelType } from '../vendor/skinview-utils.js';

export const SKIN_SIZE = 64;
export const MAX_SKIN_SIZE = 1024;

/**
 * 从图片元素 / ImageBitmap 读取皮肤。
 * 返回：
 *   canvas      —— 规范到 64×64 的标准贴图（默认渲染用，和 steve.gif 一致的基准）
 *   fullCanvas  —— 规范化后保留原始（高清）分辨率的贴图；原图是 64×64 时与 canvas 相同
 *   hd          —— 是否存在高于 64×64 的贴图（即 fullCanvas.width > 64）
 *   texSize     —— fullCanvas 的边长（64 / 128 / 256 / …）
 *   modelType   —— 'default' | 'slim'
 *   rawWidth, rawHeight —— 上传图片的原始尺寸
 */
export function prepareSkin(image) {
  const w = image.width;
  const h = image.height;
  if (!w || !h) throw new Error('无法读取图片尺寸');
  const square = w === h;
  const legacy = w === 2 * h;
  if ((!square && !legacy) || w % 64 !== 0 || w > MAX_SKIN_SIZE) {
    throw new Error(
      `不支持的皮肤尺寸 ${w}×${h}：需要 64×64、64×32（老版）或 64 的整数倍（最大 ${MAX_SKIN_SIZE}×${MAX_SKIN_SIZE}）`
    );
  }

  // 先让 skinview-utils 做校验、老版转换（64×32 → 64×64 或对应高清尺寸）、不透明背景修正
  let normalized;
  try {
    normalized = document.createElement('canvas');
    loadSkinToCanvas(normalized, image);
  } catch (err) {
    throw new Error(`皮肤解析失败：${err.message || err}`);
  }
  if (normalized.width % 64 !== 0 || normalized.width !== normalized.height) {
    throw new Error(`不支持的皮肤尺寸 ${w}×${h}：需要 64 的整数倍`);
  }

  // 64×64 标准贴图（渲染模块的 UV 以 64 为基准；高清贴图会在 player.js 里按实际尺寸重映射 UV）
  let canvas = normalized;
  if (normalized.width !== SKIN_SIZE) {
    canvas = document.createElement('canvas');
    canvas.width = SKIN_SIZE;
    canvas.height = SKIN_SIZE;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.clearRect(0, 0, SKIN_SIZE, SKIN_SIZE);
    ctx.drawImage(normalized, 0, 0, SKIN_SIZE, SKIN_SIZE);
  }

  const modelType = inferModelType(normalized) === 'slim' ? 'slim' : 'default';
  return {
    canvas,
    fullCanvas: normalized,
    hd: normalized.width > SKIN_SIZE,
    texSize: normalized.width,
    modelType,
    rawWidth: w,
    rawHeight: h,
  };
}

export function imageFromBlob(blob) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('图片解码失败，请确认上传的是有效的 PNG 皮肤'));
    };
    img.src = url;
  });
}

export function imageFromUrl(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('皮肤图片下载失败'));
    img.src = url;
  });
}
