// MC 蹲起 GIF 生成器：皮肤来源切换、实时预览、视角/高清/尺寸选项、GIF 生成与下载
import { Stage, REF_W, REF_H, VIEWS } from './src/stage.js';
import { prepareSkin, imageFromBlob, imageFromUrl } from './src/skin.js';
import { encodeGif } from './src/gif.js';
import { buildPoseList } from './src/pose.js';

const PREVIEW_SCALE = 2;
const PREVIEW_W = REF_W * PREVIEW_SCALE;
const PREVIEW_H = REF_H * PREVIEW_SCALE;

const $ = (id) => document.getElementById(id);
const els = {
  file: $('file'),
  dropzone: $('dropzone'),
  idform: $('idform'),
  playername: $('playername'),
  fetchBtn: $('fetchBtn'),
  status: $('status'),
  skinThumb: $('skinThumb'),
  skinName: $('skinName'),
  skinMeta: $('skinMeta'),
  sampleSteveBtn: $('sampleSteveBtn'),
  sampleAlexBtn: $('sampleAlexBtn'),
  sizeSel: $('sizeSel'),
  delaySel: $('delaySel'),
  customDelayField: $('customDelayField'),
  customDelay: $('customDelay'),
  hdChk: $('hdChk'),
  smoothChk: $('smoothChk'),
  whiteBgChk: $('whiteBgChk'),
  whiteEdgeChk: $('whiteEdgeChk'),
  genBtn: $('genBtn'),
  replayBtn: $('replayBtn'),
  gifImg: $('gifImg'),
  gifFile: $('gifFile'),
  dlBtn: $('dlBtn'),
};

const stage = new Stage($('stage'), { width: PREVIEW_W, height: PREVIEW_H });

const state = {
  skin: null, // { stdCanvas, fullCanvas, hd, texSize, modelType, name, fileBase }
  appliedHd: null, // 当前渲染用的是否为高清贴图
  gifUrl: null,
  gifName: 'steve-crouch.gif',
  outputCurrent: false,
  busy: false,
  pending: false,
};

// ---------- 小工具 ----------
function setStatus(text, kind = '') {
  els.status.textContent = text;
  els.status.className = 'status' + (kind ? ' ' + kind : '');
}

function formatBytes(n) {
  if (n < 1024) return `${n} B`;
  return `${(n / 1024).toFixed(1)} KB`;
}

function nextFrame() {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

function safeFileBase(name) {
  const cleaned = String(name || 'skin')
    .replace(/\.[^.]+$/, '')
    .replace(/[\\/:*?"<>|\s]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return (cleaned || 'skin').slice(0, 40);
}

function selectedViewName() {
  const el = document.querySelector('input[name="view"]:checked');
  return el && VIEWS[el.value] ? el.value : 'front';
}

function selectedAction() {
  return document.querySelector('input[name="action"]:checked').value;
}

function markSample(name) {
  els.sampleSteveBtn.classList.toggle('is-active', name === 'steve');
  els.sampleAlexBtn.classList.toggle('is-active', name === 'alex');
}

// ---------- 姿势列表与预览动画 ----------
function gifDelay(ms) {
  return Math.min(655350, Math.max(20, Math.round(ms / 10) * 10));
}

function currentDelay(action = selectedAction()) {
  const delay = els.delaySel.value === 'custom' ? els.customDelay.valueAsNumber : Number(els.delaySel.value);
  const baseDelay = gifDelay(Number.isFinite(delay) ? delay : 60);
  return action === 'attack' && els.smoothChk.checked ? gifDelay(baseDelay / 2) : baseDelay;
}

let poseList = buildPoseList('crouch', false);
let animIdx = 0;
let lastTick = 0;

function resetPreviewAnim() {
  poseList = buildPoseList(selectedAction(), els.smoothChk.checked);
  animIdx = 0;
  lastTick = performance.now();
  if (stage.player) stage.renderPose(poseList[0]);
}

function previewTick(t) {
  const delay = currentDelay();
  const elapsedFrames = Math.floor((t - lastTick) / delay);
  if (elapsedFrames > 0) {
    lastTick += elapsedFrames * delay;
    animIdx = (animIdx + elapsedFrames) % poseList.length;
    if (stage.player && !state.busy) stage.renderPose(poseList[animIdx]);
  }
  requestAnimationFrame(previewTick);
}

// ---------- 舞台同步（视角 / 高清兼容模式） ----------
function wantsHd() {
  return Boolean(els.hdChk.checked && state.skin && state.skin.hd);
}

function syncStageSkin() {
  if (!state.skin) return;
  const viewName = selectedViewName();
  const action = selectedAction();
  if (stage.viewName !== viewName || stage.action !== action) {
    stage.setView(viewName, action);
  }
  const hd = wantsHd();
  if (state.appliedHd !== hd || !stage.player) {
    state.appliedHd = hd;
    stage.setSkin(hd ? state.skin.fullCanvas : state.skin.stdCanvas, state.skin.modelType);
  }
}

// ---------- 皮肤展示 ----------
function drawThumb(canvas, smooth = false) {
  const ctx = els.skinThumb.getContext('2d');
  ctx.imageSmoothingEnabled = Boolean(smooth);
  ctx.imageSmoothingQuality = 'high';
  ctx.clearRect(0, 0, 64, 64);
  ctx.drawImage(canvas, 0, 0, 64, 64);
}

async function applySkinImage(image, meta) {
  const prepared = prepareSkin(image);
  const modelType = meta.modelType || prepared.modelType;
  state.skin = {
    stdCanvas: prepared.canvas,
    fullCanvas: prepared.fullCanvas,
    hd: prepared.hd,
    texSize: prepared.texSize,
    modelType,
    name: meta.name,
    fileBase: meta.fileBase,
  };
  state.appliedHd = null; // 新皮肤：强制重建舞台并应用当前选项

  // 高清贴图是兼容性选项：没有 128×+ 贴图时置灰并取消勾选，换回高清皮肤可再勾选
  els.hdChk.disabled = !prepared.hd;
  if (!prepared.hd) els.hdChk.checked = false;
  els.hdChk.title = prepared.hd
    ? `当前贴图 ${prepared.texSize}×${prepared.texSize}：勾选按原始分辨率采样，取消按 64×64 兼容采样`
    : '当前皮肤只有 64×64 贴图';

  syncStageSkin();
  drawThumb(prepared.fullCanvas, prepared.hd);

  els.skinName.textContent = meta.name;
  els.skinMeta.textContent = `${prepared.rawWidth}×${prepared.rawHeight} · ${modelType === 'slim' ? '纤细模型' : '经典模型'}`;
  markSample(meta.sample || null);
  setStatus('');

  resetPreviewAnim();
  await generateGif();
}

async function loadDefaultSkin() {
  try {
    const img = await imageFromUrl('./assets/steve.png');
    await applySkinImage(img, { name: 'Steve', fileBase: 'steve', modelType: 'default', sample: 'steve' });
  } catch (err) {
    console.error(err);
    setStatus('加载默认皮肤失败：' + (err.message || err), 'error');
  }
}

async function loadAlexSample() {
  try {
    const img = await imageFromUrl('./assets/alex.png');
    await applySkinImage(img, { name: 'Alex', fileBase: 'alex', modelType: 'slim', sample: 'alex' });
  } catch (err) {
    console.error(err);
    setStatus('加载示例皮肤失败：' + (err.message || err), 'error');
  }
}

async function loadFromFile(file) {
  if (!file) return;
  const looksImage = /^image\//.test(file.type) || /\.(png|jpe?g|webp|gif|bmp)$/i.test(file.name);
  if (!looksImage) {
    setStatus('请选择皮肤图片文件（PNG）。', 'error');
    return;
  }
  setStatus(`正在读取「${file.name}」…`, '');
  try {
    const img = await imageFromBlob(file);
    await applySkinImage(img, { name: file.name, fileBase: safeFileBase(file.name) });
  } catch (err) {
    console.error(err);
    setStatus(err.message || '读取皮肤失败', 'error');
  }
}

async function fetchPlayerSkin(name) {
  const encodedName = encodeURIComponent(name);
  if (['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) {
    const local = await fetch(`./api/player?name=${encodedName}`, { signal: AbortSignal.timeout(20000) }).catch(() => null);
    if (local?.headers.get('content-type')?.includes('application/json')) {
      const data = await local.json();
      if (!local.ok) throw new Error(data.error || '查询皮肤失败，请稍后重试');
      return { name: data.name, url: data.skinProxy, modelType: data.slim ? 'slim' : 'default' };
    }
  }

  const response = await fetch(`https://playerdb.co/api/player/minecraft/${encodedName}`, {
    signal: AbortSignal.timeout(10000),
  }).catch(() => null);
  const data = await response?.json().catch(() => null);
  if (response?.status === 404 || data?.code === 'minecraft.invalid_username') {
    throw new Error(`找不到正版 ID「${name}」`);
  }
  const player = data?.data?.player;
  if (!response?.ok || !data?.success || !player?.username) {
    throw new Error('查询皮肤失败，请稍后重试或直接上传皮肤');
  }
  const textures = player.properties?.find((property) => property.name === 'textures');
  let skin;
  try {
    skin = textures && JSON.parse(atob(textures.value)).textures?.SKIN;
  } catch {
    // 仍可使用 PlayerDB 另外提供的皮肤地址，由贴图判断手臂类型。
  }
  const url = (skin?.url || player.skin_texture || '').replace(/^http:/, 'https:');
  if (!/^https:\/\/textures\.minecraft\.net\/texture\/[0-9a-f]+$/i.test(url)) {
    throw new Error(`账号「${player.username}」没有可用的皮肤，可以直接上传皮肤`);
  }
  return { name: player.username, url, modelType: skin && (skin.metadata?.model === 'slim' ? 'slim' : 'default') };
}

async function lookupPlayer(name) {
  if (!/^[A-Za-z0-9_]{1,16}$/.test(name)) {
    throw new Error('请输入有效的正版 ID（1–16 位字母、数字或下划线）');
  }
  const data = await fetchPlayerSkin(name);
  const img = await imageFromUrl(data.url);
  await applySkinImage(img, {
    name: data.name,
    fileBase: safeFileBase(data.name),
    modelType: data.modelType,
  });
}

// ---------- 生成 GIF ----------
function setGeneratingUI(busy) {
  els.genBtn.classList.toggle('is-busy', busy);
  els.genBtn.disabled = busy || !state.skin;
  els.genBtn.setAttribute('aria-busy', busy ? 'true' : 'false');
  els.dlBtn.disabled = busy || !state.outputCurrent;
}

async function generateGif() {
  if (!state.skin) return;
  if (state.busy) {
    state.pending = true;
    return;
  }
  state.busy = true;
  state.outputCurrent = false;
  setGeneratingUI(true);
  try {
    await nextFrame();

    const scale = Number(els.sizeSel.value);
    const action = stage.action;
    const delay = currentDelay(action);
    const smooth = els.smoothChk.checked;
    const background = els.whiteBgChk.checked ? [255, 255, 255] : null;
    const w = Math.round(REF_W * scale);
    const h = Math.round(REF_H * scale);
    const poses = buildPoseList(action, smooth);

    stage.setSize(w, h);
    const frames = [];
    for (const pose of poses) {
      stage.renderPose(pose);
      frames.push(stage.readPixels());
    }
    const bytes = encodeGif(frames, { width: w, height: h, delay, background, whiteEdge: els.whiteEdgeChk.checked });

    const blob = new Blob([bytes], { type: 'image/gif' });
    if (state.gifUrl) URL.revokeObjectURL(state.gifUrl);
    state.gifUrl = URL.createObjectURL(blob);
    const back = stage.viewName === 'back';
    state.gifName = `${state.skin.fileBase || 'skin'}-${back ? 'back-' : ''}${action}.gif`;

    els.gifImg.src = state.gifUrl;
    els.gifImg.hidden = false;
    els.gifFile.textContent = `${state.gifName} · ${formatBytes(bytes.length)}`;
    state.outputCurrent = true;
  } catch (err) {
    console.error(err);
    setStatus('生成 GIF 失败：' + (err.message || err), 'error');
  } finally {
    state.busy = false;
    // 不论成功失败都恢复预览尺寸并回到当前预览帧（生成期间会临时改成输出分辨率）
    stage.setSize(PREVIEW_W, PREVIEW_H);
    if (stage.player) stage.renderPose(poseList[animIdx] || poseList[0]);
    setGeneratingUI(false);
    if (state.pending) {
      state.pending = false;
      queueMicrotask(() => generateGif());
    }
  }
}

function downloadGif() {
  if (!state.outputCurrent) return;
  const a = document.createElement('a');
  a.href = state.gifUrl;
  a.download = state.gifName;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

// ---------- 事件绑定 ----------
// 标签页切换
const tabs = Array.from(document.querySelectorAll('.tab'));
function selectTab(name) {
  for (const tab of tabs) {
    const active = tab.dataset.tab === name;
    tab.classList.toggle('is-active', active);
    tab.setAttribute('aria-selected', active ? 'true' : 'false');
  }
  document.querySelectorAll('.pane').forEach((pane) => {
    pane.classList.toggle('hidden', pane.id !== `pane-${name}`);
  });
  if (name === 'id') els.playername.focus();
}
tabs.forEach((tab) => tab.addEventListener('click', () => selectTab(tab.dataset.tab)));

// 上传
els.file.addEventListener('change', () => {
  const f = els.file.files && els.file.files[0];
  els.file.value = '';
  if (f) loadFromFile(f);
});

// 拖拽
const dz = els.dropzone;
['dragenter', 'dragover'].forEach((ev) =>
  dz.addEventListener(ev, (e) => {
    e.preventDefault();
    dz.classList.add('is-drag');
  })
);
['dragleave', 'drop'].forEach((ev) =>
  dz.addEventListener(ev, (e) => {
    e.preventDefault();
    dz.classList.remove('is-drag');
  })
);
dz.addEventListener('drop', (e) => {
  const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
  if (f) loadFromFile(f);
});
dz.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    els.file.click();
  }
});
document.addEventListener('dragover', (e) => e.preventDefault());
document.addEventListener('drop', (e) => e.preventDefault());

// 正版 ID
els.idform.addEventListener('submit', async (e) => {
  e.preventDefault();
  const name = els.playername.value.trim();
  if (!name) {
    setStatus('请输入正版 ID。', 'error');
    els.playername.focus();
    return;
  }
  els.fetchBtn.disabled = true;
  els.fetchBtn.classList.add('is-busy');
  setStatus(`正在查询「${name}」…`, '');
  try {
    await lookupPlayer(name);
  } catch (err) {
    console.error(err);
    setStatus(err.message || '查询失败', 'error');
  } finally {
    els.fetchBtn.disabled = false;
    els.fetchBtn.classList.remove('is-busy');
  }
});

// 示例皮肤
els.sampleSteveBtn.addEventListener('click', loadDefaultSkin);
els.sampleAlexBtn.addEventListener('click', loadAlexSample);

// 输出选项（视角、尺寸、每帧、高清、平滑、白底）
let regenTimer = 0;
function onOptionsChanged() {
  els.customDelayField.hidden = els.delaySel.value !== 'custom';
  els.whiteEdgeChk.disabled = els.whiteBgChk.checked;
  syncStageSkin();
  resetPreviewAnim();
  state.outputCurrent = false;
  els.dlBtn.disabled = true;
  clearTimeout(regenTimer);
  regenTimer = setTimeout(() => generateGif(), 160);
}
[els.sizeSel, els.delaySel, els.hdChk, els.smoothChk, els.whiteBgChk, els.whiteEdgeChk].forEach((el) =>
  el.addEventListener('change', onOptionsChanged)
);
els.customDelay.addEventListener('change', () => {
  const value = els.customDelay.valueAsNumber;
  els.customDelay.value = gifDelay(Number.isFinite(value) ? value : 60);
  onOptionsChanged();
});
document.querySelectorAll('input[name="view"], input[name="action"]').forEach((el) =>
  el.addEventListener('change', onOptionsChanged)
);

els.genBtn.addEventListener('click', () => generateGif());
els.replayBtn.addEventListener('click', () => {
  animIdx = 0;
  lastTick = performance.now();
  if (stage.player) stage.renderPose(poseList[0]);
});
els.dlBtn.addEventListener('click', downloadGif);

// ---------- 启动 ----------
(async function init() {
  await loadDefaultSkin();
  requestAnimationFrame(previewTick);
  window.__appReady = true;
})();
