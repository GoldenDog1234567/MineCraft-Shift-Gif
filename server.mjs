#!/usr/bin/env node
// 本地服务：静态文件 + Mojang 正版皮肤查询代理（Mojang 接口没有 CORS，浏览器不能直接调）。
// 零依赖，只用 Node 内置模块。用法：node server.mjs [--port 8787]
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_PORT = 8787;
const HOST = process.env.HOST || '127.0.0.1';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.md': 'text/plain; charset=utf-8',
};

const PROFILE_CACHE = new Map(); // name(lower) -> { at, data }
const CACHE_TTL = 5 * 60 * 1000;
const USER_AGENT = 'zha-pi-skin-gif/1.0 (local tool)';

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

function parsePortArg(argv) {
  const i = argv.indexOf('--port');
  if (i >= 0 && argv[i + 1]) return Number(argv[i + 1]);
  return Number(process.env.PORT) || DEFAULT_PORT;
}

async function serveStatic(req, res, pathname) {
  let rel = decodeURIComponent(pathname);
  if (rel === '/' || rel === '') rel = '/index.html';
  const filePath = path.normalize(path.join(ROOT, rel));
  if (filePath !== ROOT && !filePath.startsWith(ROOT + path.sep)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('Forbidden');
  }
  const base = path.basename(filePath);
  if (base.startsWith('.')) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('Not Found');
  }
  try {
    const info = await stat(filePath);
    if (info.isDirectory()) {
      res.writeHead(302, { Location: pathname.replace(/\/?$/, '/') + 'index.html' });
      return res.end();
    }
    const data = await readFile(filePath);
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Content-Length': data.length,
      'Cache-Control': ext === '.png' || ext === '.gif' ? 'public, max-age=3600' : 'no-cache',
    });
    if (req.method === 'HEAD') return res.end();
    res.end(data);
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Not Found');
    }
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Internal Error');
  }
}

async function handlePlayer(url, res) {
  const rawName = (url.searchParams.get('name') || '').trim();
  if (!/^[A-Za-z0-9_]{1,16}$/.test(rawName)) {
    return sendJson(res, 400, { error: '请输入有效的正版 ID（1–16 位字母、数字或下划线）' });
  }
  const key = rawName.toLowerCase();
  const cached = PROFILE_CACHE.get(key);
  if (cached && Date.now() - cached.at < CACHE_TTL) {
    return sendJson(res, 200, cached.data);
  }

  let r;
  try {
    r = await fetch(`https://api.mojang.com/users/profiles/minecraft/${encodeURIComponent(rawName)}`, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
      signal: AbortSignal.timeout(8000),
    });
  } catch (err) {
    return sendJson(res, 502, { error: '连接 Mojang 接口失败，请检查网络后重试' });
  }
  if (r.status === 204 || r.status === 404) {
    return sendJson(res, 404, { error: `找不到正版 ID「${rawName}」：可能拼写有误，或该账号不存在` });
  }
  if (!r.ok) {
    const hint = r.status === 429 ? '（请求过于频繁，请稍后再试）' : '';
    return sendJson(res, 502, { error: `Mojang 账号接口返回 ${r.status}${hint}` });
  }
  let profile;
  try {
    profile = await r.json();
  } catch {
    return sendJson(res, 502, { error: 'Mojang 账号接口返回了无法解析的内容' });
  }
  if (!profile || !profile.id) {
    return sendJson(res, 404, { error: `找不到正版 ID「${rawName}」` });
  }

  let sp;
  try {
    const sr = await fetch(`https://sessionserver.mojang.com/session/minecraft/profile/${profile.id}`, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
      signal: AbortSignal.timeout(8000),
    });
    if (!sr.ok) {
      const hint = sr.status === 429 ? '（请求过于频繁，请稍后再试）' : '';
      return sendJson(res, 502, { error: `Mojang 皮肤接口返回 ${sr.status}${hint}` });
    }
    sp = await sr.json();
  } catch {
    return sendJson(res, 502, { error: '获取皮肤档案失败，请稍后重试' });
  }

  let skinUrl = null;
  let slim = false;
  let capeUrl = null;
  try {
    const prop = (sp.properties || []).find((p) => p.name === 'textures');
    if (prop && prop.value) {
      const textures = JSON.parse(Buffer.from(prop.value, 'base64').toString('utf8')).textures || {};
      if (textures.SKIN && textures.SKIN.url) {
        skinUrl = String(textures.SKIN.url).replace(/^http:\/\//, 'https://');
        slim = textures.SKIN.metadata && textures.SKIN.metadata.model === 'slim';
      }
      if (textures.CAPE && textures.CAPE.url) capeUrl = String(textures.CAPE.url);
    }
  } catch {
    /* 解析失败按无皮肤处理 */
  }
  if (!skinUrl) {
    return sendJson(res, 404, { error: `账号「${sp.name || rawName}」没有设置皮肤` });
  }
  if (!/^https:\/\/textures\.minecraft\.net\/texture\/[0-9a-f]+$/.test(skinUrl)) {
    return sendJson(res, 502, { error: '皮肤地址格式异常' });
  }

  const data = {
    id: sp.id || profile.id,
    name: sp.name || profile.name || rawName,
    skinUrl,
    slim,
    // 图片同样走本地代理，避免混合内容和跨域问题
    skinProxy: `/api/skin?url=${encodeURIComponent(skinUrl)}`,
    capeUrl,
  };
  PROFILE_CACHE.set(key, { at: Date.now(), data });
  return sendJson(res, 200, data);
}

async function handleSkin(url, res) {
  const target = url.searchParams.get('url') || '';
  let u;
  try {
    u = new URL(target);
  } catch {
    return sendJson(res, 400, { error: '无效的皮肤地址' });
  }
  if (u.protocol !== 'https:' || u.hostname !== 'textures.minecraft.net' || !/^\/texture\/[0-9a-f]+$/.test(u.pathname)) {
    return sendJson(res, 400, { error: '只允许代理 textures.minecraft.net 的皮肤' });
  }
  try {
    const r = await fetch(u, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(10000) });
    if (!r.ok) {
      res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
      return res.end(JSON.stringify({ error: `皮肤下载失败（${r.status}）` }));
    }
    const buf = Buffer.from(await r.arrayBuffer());
    res.writeHead(200, {
      'Content-Type': 'image/png',
      'Content-Length': buf.length,
      'Cache-Control': 'public, max-age=3600',
    });
    res.end(buf);
  } catch {
    res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: '皮肤下载失败，请检查网络' }));
  }
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const pathname = url.pathname;
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8', Allow: 'GET, HEAD' });
      return res.end('Method Not Allowed');
    }
    if (pathname === '/api/player') return await handlePlayer(url, res);
    if (pathname === '/api/skin') return await handleSkin(url, res);
    if (pathname === '/api/health') return sendJson(res, 200, { ok: true });
    return await serveStatic(req, res, pathname);
  } catch (err) {
    if (!res.headersSent) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    }
    res.end('Internal Error');
  }
});

async function listen(port, attempt = 0) {
  return new Promise((resolve, reject) => {
    const onError = (err) => {
      server.off('listening', onListening);
      if (err.code === 'EADDRINUSE' && attempt < 15) {
        resolve(listen(port + 1, attempt + 1));
      } else {
        reject(err);
      }
    };
    const onListening = () => {
      server.off('error', onError);
      resolve(port);
    };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(port, HOST);
  });
}

const wanted = parsePortArg(process.argv);
const port = await listen(wanted);
console.log(`\n  MC 蹲起 GIF 生成器 已启动： http://${HOST}:${port}/\n`);
