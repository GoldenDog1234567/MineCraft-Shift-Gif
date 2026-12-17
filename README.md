# MC 蹲起 GIF 生成器

上传你的 Minecraft 皮肤，或输入正版 MC ID —— 一键生成**和 `steve.gif` 一样**的蹲起（潜行）动图，并导出 GIF。

- 打开即有默认示例 Steve，自动生成与 `steve.gif` 同规格的 GIF（236×239 · 2 帧 · 60 ms/帧 · 无限循环 · 透明背景）。
- 摄像机视角可切换：**正面**（与 `steve.gif` 相同的机位）或 **背后**（从背后录制，蹲下时臀部后翘的「撅屁股版」）。
- 兼容 128×128 及以上的高清皮肤：默认按 64×64 兼容采样，勾选「高清贴图」兼容性选项后按原始分辨率渲染贴图。
- 上传的皮肤与 GIF 都在浏览器里处理。使用正版 ID 查询时，静态站点会将用户名发给 PlayerDB 获取公开档案，再从 Minecraft 贴图服务器读取皮肤。

## 发布到 GitHub Pages

将项目文件提交到 GitHub 仓库根目录。在仓库 **Settings → Pages** 中选择 **Deploy from a branch**，再选择包含项目的分支和 **`/(root)`**，保存后即可通过 Pages 提供的地址访问。根目录的 `.nojekyll` 让 GitHub Pages 直接发布静态文件。网页资源使用相对路径，支持 `https://用户名.github.io/仓库名/`。

正式站点页脚通过 Hits.sh 显示启用以来的累计页面访问次数，本地预览不计入。计数由浏览器请求第三方图片产生，刷新可能增加次数。

## 快速开始

需要 Node.js 18+（实测 Node 24），无需 `npm install`。

```bash
cd ZhaPi
node server.mjs          # 默认 http://127.0.0.1:8787/
# 端口被占用会自动 +1；也可以指定：node server.mjs --port 9000  或  PORT=9000 node server.mjs
```

浏览器打开终端里打印的地址，或访问已发布的 GitHub Pages 地址。直接双击 `index.html` 时，浏览器会限制 ES 模块的加载。

## 功能

| 功能 | 说明 |
| --- | --- |
| 上传皮肤 | 点击或拖拽 PNG。支持 64×64、64×32（老版，自动补全左右肢体）、任意 64 整数倍的方形高清皮肤（128×128、256×256、512×512…最大 1024×1024）以及老版高清（如 128×64）；自动识别经典（4px 手臂）/ 纤细 slim（3px 手臂）模型 |
| 正版 MC ID | 静态站点通过 PlayerDB 查询公开档案并读取 Minecraft 贴图。本机运行 `server.mjs` 时继续使用 Mojang 接口 |
| 摄像机视角 | `正面（同 steve.gif）`：正交 yaw≈42.9°、pitch≈31.8°；`背后（撅屁股版）`：相机绕到角色背后 3/4 处（yaw = 正面 + π），俯角更平（pitch≈18.3°）以突出蹲下时臀部后翘，灯光同步绕 Y 轴转 π |
| 高清贴图（兼容性选项） | 仅对存在 128×+ 贴图的皮肤可用（否则置灰）；默认关闭 = 按 64×64 兼容采样；勾选后按皮肤原始分辨率采样贴图，1px 级细节保留 |
| 实时预览 | 和导出 GIF 同机位、同构图、同节奏的 3D 蹲起循环；下方直接显示生成的 GIF 结果 |
| 动作 | 蹲起或跳起攻击。跳起一格高，在空中蹲下并向前挥动右手，落地后保持片刻蹲姿再起身。支持正面、背后机位，文件名以 `-attack.gif` 结尾 |
| 输出设置 | 尺寸 236×239（原版）/ 2× 472×478 / 3× 708×717；每帧 40 / 60 / 80 / 120 ms；平滑过渡（4 帧，含中间帧）；白色背景（默认透明） |
| 导出 | 点击「下载 GIF」：正面 `<名字>-crouch.gif`，背后 `<名字>-back-crouch.gif`（如 `steve-crouch.gif`、`alex-back-crouch.gif`） |
| 示例 | 默认 Steve（经典）+ Alex（纤细）示例皮肤，可一键切换（`assets/`） |

## 和 `steve.gif` 的一致程度

项目里原有的 `steve.gif` 是 236×239、2 帧（帧 0 蹲下、帧 1 站立）、每帧 60 ms、无限循环、透明背景。本工具用无头 Chrome 对照这两帧做了逐像素参数拟合（相机正交视角 yaw≈42.9°、pitch≈31.8°、取景框高度 43.86 世界单位；环境光 + 顶主光 + 正前辅光；蹲姿 13 个关节/位移参数）。

默认 Steve 皮肤、正面视角导出后与原 `steve.gif` 逐像素对比（预乘 alpha 后按通道统计，0–255）：

| 帧 | 轮廓 IoU（α>128） | 平均通道误差 |
| --- | --- | --- |
| 帧 0（蹲下） | 0.9646 | 2.41 |
| 帧 1（站立） | 0.9717 | 2.13 |

输出 GIF 的结构与原文件一致：`GIF89a`、236×239、2 帧、`delay=[60,60]`、NETSCAPE loop=0（无限循环）、透明索引（1 位 alpha）、每帧 dispose=2。

**背后（撅屁股）机位**：不是另一套姿势，而是同一组站立/蹲下姿势换机位——相机 yaw = 0.7487 + π（绕到背后 3/4）、pitch = 0.32、按站立+蹲下两帧并集包围盒居中（中心与正面构图一致），灯光方向随相机转 π 保持同样的明暗分布。蹲下时上身向远处前倾、臀部朝镜头方向后翘。

## 高清贴图（兼容性选项）说明

- **为什么原生 UV 就支持高清**：模型的 UV 是「相对 64 网格的比例」（`u = 网格坐标 / 64`），128×128 / 256×256 等高清皮肤只是同一布局的整体放大，同一组归一化 UV 直接映射到高清贴图即可正确采样；贴图用 `NearestFilter`，放大的细节会按像素保留。
- **默认为什么还是 64×64**：保持和 `steve.gif` / 主流皮肤站一致的兼容观感（高清皮肤默认先高质量降到 64×64）。只有勾选「高清贴图」才把原始分辨率的贴图交给渲染器。该勾选会记忆：换回 64×64 皮肤时选项置灰但不丢状态，再上传高清皮肤会自动继续生效。
- **验证结果**（236×239 输出，逐像素对比）：
  - 把经典 Steve 用最近邻放大 2× 成 128×128 / 4× 成 256×256 后上传：勾选高清贴图时渲染结果与 64×64 基准**逐像素完全一致**（平均通道差 0.000），证明 UV 与高清布局对齐；关闭时与基准平均差 0.253（仅边缘抗锯齿差异）。
  - 在 128×128 皮肤的脸部/后背画 1 像素棋盘格：高清开/关两版输出平均差 0.753、最大 96，脸部细节区域（约 460 像素）肉眼可见（高清开为清晰品红/绿棋盘，关闭被平均为灰色）。
  - 老版 128×64 高清皮肤：转换补全为 128×128 后同样支持高清采样。

## 目录结构

```
ZhaPi/
├── index.html            页面
├── styles.css            样式（深色主题、响应式）
├── app.js                交互逻辑：皮肤来源、视角/高清选项、实时预览、生成/下载 GIF
├── server.mjs            本地服务（零依赖）：静态文件 + 正版 ID / 皮肤代理
├── src/
│   ├── skin.js           皮肤校验与规范化（保留 64×64 标准版 + 原始分辨率 full 版，slim 检测）
│   ├── player.js         玩家模型：复用 skinview3d 的 PlayerObject，重组上半身到髋部 rig
│   ├── pose.js           姿势：站立 / 蹲下参数与插值（blendPose 用于 4 帧平滑）
│   ├── stage.js          three.js 舞台：正面/背后双机位 VIEWS、对应灯光、透明背景、读像素
│   └── gif.js            gifenc 封装：全局调色板量化 + 透明索引 + 循环
├── vendor/               本地化的第三方库（离线可用）
│   ├── three.module.js   three.js r160（MIT）
│   ├── gifenc.esm.js     gifenc 1.0.3（MIT）
│   ├── skinview3d-model.js   皮肤模型/UV/slim/第二层（skinview3d 3.4.2，MIT）
│   └── skinview-utils.js     皮肤规范化（skinview-utils 0.7.1，MIT）
├── assets/
│   ├── steve.png         默认经典 Steve 皮肤（Mojang 官方默认皮肤）
│   └── alex.png          示例 Alex 皮肤（纤细模型，Mojang 官方默认皮肤）
├── steve.gif             参考文件（原有，未改动）
└── README.md
```

## 实现要点

- **模型与 UV**：`vendor/skinview3d-model.js` 提供带正确 UV、slim 3px 手臂、第二层（帽子/外套）的玩家模型；`src/player.js` 把头、躯干、双臂挂到以髋部为轴心的 `rig` 组里做前倾蹲姿，腿保留为独立髋关节；贴图直接按传入 canvas 尺寸做 `CanvasTexture`（64 或高清均可）。
- **皮肤规范化**：`vendor/skinview-utils.js` 负责校验、64×32 老版补全、不透明背景清理；`src/skin.js` 额外产出两份画布——`stdCanvas`（64×64）与 `fullCanvas`（保留原始高清尺寸），并按当前选项交给渲染器。
- **渲染**：`src/stage.js` 用正交相机 + 环境光/两盏方向光，关闭 three.js 色彩管理（按 sRGB 数值直接做 Lambert 光照，接近 MC 观感），透明清屏、MSAA 抗锯齿；`VIEWS.front` / `VIEWS.back` 各自带相机与灯光参数，`setView()` 切换；`readPixels()` 通过 2D canvas 读出未预乘 RGBA。
- **GIF 编码**：`src/gif.js` 汇总所有帧的不透明像素生成一张全局调色板（透明时保留索引 0 作透明色），`dispose=2` 逐帧清回背景，`repeat=0` 无限循环。白底模式先把半透明边缘合成到白色。
- **正版 ID 查询**：`server.mjs` 的 `/api/player?name=` 调 `api.mojang.com` 解析 UUID，再调 `sessionserver.mojang.com` 取 `textures` 属性（BASE64 JSON）拿到皮肤地址与 `metadata.model`；`/api/skin?url=` 只允许代理 `https://textures.minecraft.net/texture/<hex>`。结果在内存中缓存 5 分钟。

## 限制

- 正版 ID 查询需要联网，静态站点还取决于 PlayerDB 的可用性。上传皮肤和导出 GIF 在浏览器内完成。
- 高清贴图只是兼容性选项：默认仍按 64×64 渲染；高清细节能保留多少还受输出尺寸限制（236×239 原版下每个皮肤像素约 2.7px，想看清细节可同时选 2×/3× 输出）。
- 皮肤尺寸上限 1024×1024，必须是正方形（或 2:1 的老版格式）；GIF 只支持 1 位透明，需要无锯齿边缘可选 2×/3× 或白底。
- 需要支持 WebGL 与 import maps 的现代浏览器（Chrome/Edge/Firefox/Safari 16.4+）。
- 没有披风/鞘翅渲染（GIF 用不到）。

## 第三方与素材

- [three.js](https://threejs.org/) r160 — MIT
- [gifenc](https://github.com/mattdesl/gifenc) 1.0.3 — MIT
- [skinview3d](https://github.com/bs-community/skinview3d) 3.4.2 与 [skinview-utils](https://github.com/bs-community/skinview-utils) 0.7.1 — MIT（文件头保留了原始许可声明）
- `assets/steve.png`、`assets/alex.png`：Mojang 官方默认皮肤，取自 [InventivetalentDev/minecraft-assets](https://github.com/InventivetalentDev/minecraft-assets)（1.20.4 / 1.16.5 资源）。
