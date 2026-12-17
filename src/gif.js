// GIF 编码：用 gifenc 做全局调色板量化 + LZW，透明背景时保留 1 位透明（透明索引 0）。
import { GIFEncoder, quantize, applyPalette } from '../vendor/gifenc.esm.js';

function flattenOnBackground(frame, bg) {
  const out = new Uint8ClampedArray(frame.length);
  for (let i = 0; i < frame.length; i += 4) {
    const a = frame[i + 3] / 255;
    out[i] = Math.round(frame[i] * a + bg[0] * (1 - a));
    out[i + 1] = Math.round(frame[i + 1] * a + bg[1] * (1 - a));
    out[i + 2] = Math.round(frame[i + 2] * a + bg[2] * (1 - a));
    out[i + 3] = 255;
  }
  return out;
}

function addWhiteEdge(frame, width, height) {
  const output = frame.slice();
  const opaque = (pixel) => frame[pixel * 4 + 3] >= 128;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const pixel = y * width + x;
      // Use a fixed spatial pattern so regenerating the same GIF gives the same residue.
      if (((Math.imul(x, 73856093) ^ Math.imul(y, 19349663)) >>> 0) % 13 !== 0 || opaque(pixel)) continue;
      const bordersSkin = (x > 0 && opaque(pixel - 1)) ||
        (x + 1 < width && opaque(pixel + 1)) ||
        (y > 0 && opaque(pixel - width)) ||
        (y + 1 < height && opaque(pixel + width));
      if (bordersSkin) output.fill(255, pixel * 4, pixel * 4 + 4);
    }
  }
  return output;
}

/**
 * @param {Uint8ClampedArray[]} frames 每帧 RGBA（未预乘），尺寸 width*height*4
 * @param {{width:number,height:number,delay?:number,background?:[number,number,number]|null,whiteEdge?:boolean}} opts
 * @returns {Uint8Array} GIF 文件字节
 */
export function encodeGif(frames, { width, height, delay = 60, background = null, whiteEdge = false }) {
  if (!frames.length) throw new Error('没有可编码的帧');
  const useAlpha = !background;
  let srcFrames = frames;
  if (background) {
    srcFrames = frames.map((frame) => flattenOnBackground(frame, background));
  } else if (whiteEdge) {
    srcFrames = frames.map((frame) => addWhiteEdge(frame, width, height));
  }

  // 1) 收集所有不透明像素，构建一张全局调色板（多帧共用，体积小且颜色稳定）
  let opaque = 0;
  for (const f of srcFrames) {
    for (let i = 3; i < f.length; i += 4) {
      if (!useAlpha || f[i] >= 128) opaque++;
    }
  }
  if (opaque === 0) throw new Error('渲染结果为空（没有任何不透明像素）');
  const sample = new Uint8Array(opaque * 4);
  let k = 0;
  for (const f of srcFrames) {
    for (let i = 0; i < f.length; i += 4) {
      if (!useAlpha || f[i + 3] >= 128) {
        sample[k++] = f[i];
        sample[k++] = f[i + 1];
        sample[k++] = f[i + 2];
        sample[k++] = 255;
      }
    }
  }
  const maxColors = useAlpha ? 255 : 256;
  const rgbPalette = quantize(sample, maxColors, { format: 'rgb565' });
  const palette = useAlpha ? [[0, 0, 0], ...rgbPalette] : rgbPalette;

  // 2) 逐帧映射调色板
  const encoder = GIFEncoder();
  for (let fi = 0; fi < srcFrames.length; fi++) {
    const f = srcFrames[fi];
    const mapped = applyPalette(f, rgbPalette, 'rgb565');
    const indexed = new Uint8Array(width * height);
    if (useAlpha) {
      for (let p = 0, i = 0; p < indexed.length; p++, i += 4) {
        indexed[p] = f[i + 3] < 128 ? 0 : mapped[p] + 1;
      }
    } else {
      indexed.set(mapped);
    }
    const frameOpts = {
      delay,
      transparent: useAlpha,
      transparentIndex: 0,
      dispose: 2, // 每帧绘制后清回背景，避免透明区域残留上一帧
    };
    if (fi === 0) {
      frameOpts.palette = palette;
      frameOpts.repeat = 0; // 无限循环
    }
    encoder.writeFrame(indexed, width, height, frameOpts);
  }
  encoder.finish();
  return encoder.bytes();
}
