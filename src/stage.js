// 渲染舞台：three.js 正交相机（等距感视角）+ 中性灯光，透明背景，可读出 RGBA 帧数据用于编码 GIF。
import * as THREE from 'three';
import { createPlayer, disposePlayer } from './player.js';
import { applyPose, STAND_POSE } from './pose.js';

/** 和 steve.gif 一致的输出基准尺寸 */
export const REF_W = 236;
export const REF_H = 239;

/**
 * 灯光基组（对照 steve.gif 拟合，用于正面视角）。
 * 每个面的亮度因子：factor(n) = ambient + key.intensity*max(0, n·l_key) + fill.intensity*max(0, n·l_fill)
 */
const BASE_LIGHTS = {
  ambient: 0.8115,
  key: { intensity: 1.821, az: 0.24, el: 1.275 },
  fill: { intensity: 0.8372, az: 0.2625, el: 0.0969 },
};

/** 把整组灯光绕 Y 轴转 dAz 弧度（用于跟着相机转到背后，保持同样的明暗分布） */
function lightsTurnedBy(lights, dAz) {
  return {
    ambient: lights.ambient,
    key: { ...lights.key, az: lights.key.az + dAz },
    fill: { ...lights.fill, az: lights.fill.az + dAz },
  };
}

/**
 * 摄像机视角预设。
 *   front —— 对照 steve.gif 拟合：yaw≈42.9°、pitch≈31.8°、画幅高 43.86 世界单位，灯光为拟合值。
 *   back  —— 摄像机绕到角色背后（yaw + π，即 3/4 背视角，蹲下时臀部朝镜头）；灯光同步绕 Y 轴转 π。
 */
export const VIEWS = {
  front: {
    label: '正面',
    yaw: 0.7487, // 0 = 正对角色正面(+z)；正值 = 相机绕到角色左侧(+x)
    pitch: 0.5553, // 正值 = 相机在上方俯视
    viewH: 43.86, // 取景框高度（世界单位，角色高 32）
    targetY: 0.869,
    panX: -0.549, // 画面平移（世界单位）
    panY: -0.969,
    lights: BASE_LIGHTS,
  },
  back: {
    label: '背后',
    yaw: 0.7487 + Math.PI, // 绕到角色背后 3/4 处
    pitch: 0.32, // 比正面略平，蹲下时臀部后翘的轮廓更明显
    viewH: 43.86,
    targetY: 0.5,
    panX: 2.7894,
    panY: 0,
    lights: lightsTurnedBy(BASE_LIGHTS, Math.PI),
  },
};

export const VIEW_NAMES = ['front', 'back'];

const _t = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();
const _dir = new THREE.Vector3();

function lightDir(az, el) {
  return new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
}

export class Stage {
  constructor(canvas, { width = REF_W, height = REF_H, view = 'front' } = {}) {
    THREE.ColorManagement.enabled = false;
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.renderer.setPixelRatio(1);

    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 2000);

    this.ambient = new THREE.AmbientLight(0xffffff, 1);
    this.key = new THREE.DirectionalLight(0xffffff, 1);
    this.fill = new THREE.DirectionalLight(0xffffff, 0);
    this.scene.add(this.ambient, this.key, this.fill);

    this.viewName = VIEWS[view] ? view : 'front';
    this.view = VIEWS[this.viewName];
    this.action = 'crouch';
    this.applyLighting();

    this.player = null;
    this._ctx2d = null;
    this.size = { w: width, h: height };
    this.setSize(width, height);
  }

  /** 切换摄像机视角（'front' | 'back'），同时应用对应灯光并重算相机 */
  setView(name, action = 'crouch') {
    if (!VIEWS[name]) throw new Error(`未知视角：${name}`);
    this.viewName = name;
    this.view = VIEWS[name];
    this.action = action;
    this.applyLighting();
    this.updateCamera();
  }

  applyLighting() {
    const L = this.view.lights;
    this.ambient.intensity = L.ambient;
    this.key.intensity = L.key.intensity;
    this.fill.intensity = L.fill.intensity;
    this.key.position.copy(lightDir(L.key.az, L.key.el)).multiplyScalar(100);
    this.fill.position.copy(lightDir(L.fill.az, L.fill.el)).multiplyScalar(100);
  }

  setSize(w, h) {
    this.size.w = Math.round(w);
    this.size.h = Math.round(h);
    this.canvas.width = this.size.w;
    this.canvas.height = this.size.h;
    this.renderer.setSize(this.size.w, this.size.h, false);
    this.updateCamera();
  }

  updateCamera() {
    const { w, h } = this.size;
    const aspect = w / h;
    const V = this.view;
    const yaw = V.yaw;
    const pitch = V.pitch;

    _dir.set(
      Math.sin(yaw) * Math.cos(pitch),
      Math.sin(pitch),
      Math.cos(yaw) * Math.cos(pitch)
    );
    // 相机屏幕“右”和“上”在世界空间的方向
    _right.set(Math.cos(yaw), 0, -Math.sin(yaw));
    _up.set(
      -Math.sin(yaw) * Math.sin(pitch),
      Math.cos(pitch),
      -Math.cos(yaw) * Math.sin(pitch)
    );

    const isJumpAttack = this.action === 'attack';
    const targetY = V.targetY + (isJumpAttack ? 7.5 : 0);
    _t.set(0, targetY, 0).addScaledVector(_right, -V.panX).addScaledVector(_up, -V.panY);

    const cam = this.camera;
    // 给跳跃和挥臂留出边距，跑完整个循环时保持机位固定。
    const halfH = (isJumpAttack ? 55 : V.viewH) / 2;
    const halfW = halfH * aspect;
    cam.left = -halfW;
    cam.right = halfW;
    cam.top = halfH;
    cam.bottom = -halfH;
    cam.near = 0.1;
    cam.far = 2000;
    cam.updateProjectionMatrix();
    cam.position.copy(_t).addScaledVector(_dir, 200);
    cam.up.set(0, 1, 0);
    cam.lookAt(_t);
    cam.updateMatrixWorld(true);
  }

  setSkin(skinCanvas, modelType) {
    if (this.player) {
      disposePlayer(this.player);
      this.player = null;
    }
    const player = createPlayer(skinCanvas, modelType);
    this.player = player;
    this.scene.add(player);
    applyPose(player, STAND_POSE);
    return player;
  }

  setPose(pose) {
    if (this.player) applyPose(this.player, pose);
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }

  renderPose(pose) {
    this.setPose(pose);
    this.render();
  }

  /** 读出当前帧的 RGBA 像素（未预乘），长度 w*h*4 */
  readPixels() {
    const { w, h } = this.size;
    if (!this._ctx2d) {
      this._ctx2d = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    }
    if (this._ctx2d.canvas.width !== w || this._ctx2d.canvas.height !== h) {
      this._ctx2d.canvas.width = w;
      this._ctx2d.canvas.height = h;
    }
    this._ctx2d.clearRect(0, 0, w, h);
    this._ctx2d.drawImage(this.canvas, 0, 0);
    return this._ctx2d.getImageData(0, 0, w, h).data;
  }
}
