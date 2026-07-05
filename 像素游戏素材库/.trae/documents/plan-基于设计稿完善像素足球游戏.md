# 基于设计稿完善像素爆点足球游戏

> **项目根目录**：`e:\项目\trae\游戏开发\`（用户当前工作目录 `e:\项目\trae\游戏开发\像素游戏素材库` 是素材库子目录，所有改动针对项目根）
> **项目名称**：双键像素足球游戏 / Pixel Chaos Football
> **技术栈**：Phaser 3 + TypeScript + Vite（已锁定，遵循 AGENTS.md 不迁移）

---

## 一、Summary 概要

基于 `pixel-chaos-football/pages/` 下的 9 个 HTML 设计稿与 `colors_and_type.css` 设计 token，对现有 Phaser 项目进行**表现层重构**，让运行效果贴近设计稿的像素街机视觉，同时补齐设计稿中已设计但代码未实现的交互层（特写、连锁面板、稀有事件覆盖层、候选闪现、行动条 burst 等），并完成桌面/移动端适配。

**核心策略**：采用 **Phaser + HTML/CSS Overlay 混合架构**——
- Phaser canvas 作为底层，负责球场、球员、球、粒子等动态实体渲染
- HTML/CSS DOM 作为上层 overlay，负责 HUD（比分牌、行动条、A/B 按钮、播报、特写覆盖层、连锁面板、稀有事件覆盖层）
- 两层通过一个轻量事件总线通信

**为什么选混合架构**：
1. 直接复用设计稿的 HTML/CSS，零成本对齐视觉
2. 遵守 AGENTS.md "不得无充分理由迁移框架"——Phaser 保留
3. HTML/CSS 处理复杂 HUD 比 Phaser Graphics 高效得多
4. 移动端响应式用 CSS @media 即可，无需重写 Phaser scale 逻辑

---

## 二、Current State Analysis 现状分析

### 2.1 已有资产（无需重做）

| 类别 | 路径 | 状态 |
|------|------|------|
| 核心逻辑 | `src/core/` (RNG, ConfigLoader, InputController, MatchEngine, EventEngine, DramaDirector, OpponentAI, SkillManager) | ✅ 完整 |
| 表现层骨架 | `src/presenter/` (FXSystem, Presenter, EntityManager) | ⚠️ 骨架在但功能简陋 |
| 场景骨架 | `src/scenes/` (BootScene, StartScene, MatchScene, SettlementScene) | ⚠️ 流程通但 UI 简陋 |
| 数据配置 | `data/*.json` (9 个配置文件) | ✅ 完整 |
| 设计稿 | `pixel-chaos-football/pages/*.html` (9 页) + `colors_and_type.css` | ✅ 完整 |
| 设计素材 | `pixel-chaos-football/assets/*.jpg` (10 张) | ✅ 完整 |
| 素材库 | `像素游戏素材库/downloads/` (Kenney + football packs) | ✅ 可引用 |

### 2.2 关键差距（需要补齐）

| 差距项 | 设计稿有 | 现状 | 优先级 |
|--------|----------|------|--------|
| 像素字体 | Press Start 2P + Silkscreen | sans-serif/monospace | 高 |
| 3D 街机按钮 | 渐变+阴影+发光+按下下沉 | 简单 Image | 高 |
| 比分牌 | LED 闪烁+大字号+队名+计时器 | 简单 text | 高 |
| 行动条 | 垂直条+渐变+sparkle+100% burst+候选闪现 | 水平 rectangle | 高 |
| 特写覆盖层 | 图片+边框+SLOW-MO+稀有度+事件文字 | 无 | 高 |
| 连锁事件面板 | 左侧面板+连接线+completed/critical/current 状态 | 简单文字 | 中 |
| 稀有事件覆盖层 | 全屏 modal+稀有度边框+逐字显现 | 无 | 中 |
| 候选事件闪现 | 行动判定闪现+selected 高亮 | 无 | 中 |
| 像素角色 | 结构化（头/身体/腿/号码/方向箭头/光环） | 单 image | 中 |
| 灰尘粒子+球轨迹 | carrier 后方灰尘+球残影 | 无 | 低 |
| CRT 扫描线 | 全屏 repeating-linear-gradient | 无 | 低 |
| 移动端响应式 | @media 640px/400px 断点 | Phaser FIT 模式 | 高 |

### 2.3 MatchScene 现有 UI 实现（需要替换的部分）

[src/scenes/MatchScene.ts](file:///e:/项目/trae/游戏开发/src/scenes/MatchScene.ts) 当前在 `createUI()` 中用 Phaser Graphics + Text 绘制了：
- 顶栏 rectangle + scoreText + timeText + possessionText + tendencyText
- 水平行动条 rectangle
- commentaryText + chainText + skillText
- btnA/btnB Image

这些需要替换为 HTML overlay 实现。

---

## 三、Proposed Changes 提议改动

### 阶段 0：搭建混合架构基础设施

#### 3.1 创建 HTML overlay 容器
- **文件**：[index.html](file:///e:/项目/trae/游戏开发/index.html)（修改）
- **改动**：在 `#game-root` 内增加 `<div id="ui-overlay">` 兄弟节点，用于承载所有 HTML HUD
- **样式**：overlay 绝对定位覆盖 canvas，pointer-events 按需开启（按钮可点击，覆盖层透传）

#### 3.2 抽取设计 token 为共享 CSS
- **文件**：新建 `src/ui/theme.css`（基于 `pixel-chaos-football/colors_and_type.css` 精简）
- **内容**：所有 CSS 变量（颜色/字体/间距/阴影/动画 keyframes）
- **用途**：所有 HTML overlay 页面共享

#### 3.3 创建 UIOverlayManager（通信桥）
- **文件**：新建 `src/ui/UIOverlayManager.ts`
- **职责**：
  - 管理 HTML overlay 的创建/显示/隐藏
  - 暴露 API 供 Phaser 场景调用（如 `showCommentary(text, tone)`、`showCloseUp(imageUrl, label, rarity)`、`showRarityOverlay(label, name)`、`updateScore(home, away)`、`updateCharge(home, away)`、`updateTime(sec)` 等）
  - 接收 HTML 按钮点击事件，转发给 Phaser 场景
- **实现**：用 `EventTarget` 或简单回调，不引入第三方库

### 阶段 1：开始页（StartScene）对齐设计稿

#### 3.4 重构 StartScene
- **文件**：[src/scenes/StartScene.ts](file:///e:/项目/trae/游戏开发/src/scenes/StartScene.ts)（修改）
- **改动**：
  - 删除现有 Phaser Text/Button
  - 调用 `UIOverlayManager.loadScreen('start')` 加载 `pixel-chaos-football/pages/start-screen.html` 的结构
  - 绑定 `btn-start-match` 点击 → `this.scene.start('MatchScene')`
  - 绑定 `toggle-sound` / `toggle-vibration` → 本地状态
- **视觉效果**：完全复用设计稿的 logo 发光、hero image、A/B 教学卡、3D 开始按钮、设置 pill

#### 3.5 加载像素字体
- **文件**：[index.html](file:///e:/项目/trae/游戏开发/index.html)（修改）
- **改动**：在 `<head>` 添加 Google Fonts preconnect + `Press Start 2P` + `Silkscreen` 链接
- **备用**：若离线运行，下载字体到 `src/ui/fonts/` 并用 `@font-face` 本地引用

### 阶段 2：比赛主界面（MatchScene）对齐设计稿

#### 3.6 重构 MatchScene UI 层
- **文件**：[src/scenes/MatchScene.ts](file:///e:/项目/trae/游戏开发/src/scenes/MatchScene.ts)（修改）
- **改动**：
  - 删除 `createUI()` 中所有 Phaser Text/Rectangle UI
  - 保留 `drawPitch()` / `createPlayers()` / `createBall()`（Phaser 渲染球场动态）
  - 调用 `UIOverlayManager.loadScreen('match')` 加载比赛 HUD
  - 在 `update()` 中通过 `UIOverlayManager.updateMatch(state)` 推送状态到 HTML
  - A/B 按钮点击通过 overlay → Phaser 回调

#### 3.7 实现特写覆盖层系统
- **文件**：`src/ui/UIOverlayManager.ts`（新增方法）
- **触发**：当 MatchEvent 的 `rarity` 为 `epic`/`legendary` 或 `excitement >= 4` 时
- **效果**：
  - 球场 dim overlay（`pitch-dim-overlay`）
  - 右侧弹出 `close-up-overlay`（图片+边框+SLOW-MO 标签+稀有度标签+事件文字+结果文字）
  - 图片来源：`pixel-chaos-football/assets/closeup-*.jpg` 按 actionType 映射
- **集成**：在 `processEventSequence` 中，高光事件触发特写后再继续下一事件

#### 3.8 实现连锁事件面板
- **文件**：`src/ui/UIOverlayManager.ts`（新增方法）
- **触发**：当 `event.isChain === true` 时
- **效果**：左侧 `chain-event-panel` 显示，包含 chain-counter + chain-items 列表 + chaos-badge
- **状态映射**：
  - 已完成事件 → `completed`（✓ + 蓝色）
  - 关键转折（门柱/扑救）→ `critical`（✱ + 红色）
  - 当前事件 → `current`（▶ + 白色 + "当前" badge）

#### 3.9 实现稀有事件全屏覆盖层
- **文件**：`src/ui/UIOverlayManager.ts`（新增方法）
- **触发**：当 `event.rarity` 为 `epic`/`legendary` 且 `excitement >= 5` 时
- **效果**：全屏 `rarity-overlay` modal，显示稀有度标签+事件名（逐字显现）+副标题
- **时长**：1.5-2 秒后自动消失

#### 3.10 实现行动条 burst + 候选闪现
- **文件**：`src/ui/UIOverlayManager.ts`（新增方法）
- **触发**：当行动条达到 100% 时
- **效果**：
  - `action-bar-burst` 覆盖左侧 sidebar（蓄满! 文字 + glow）
  - `candidate-flash-panel` 显示 2-4 个候选事件名快速闪现，最后 `selected` 高亮一个
- **候选来源**：从 EventEngine 的候选动作池取前 4 个

#### 3.11 改进像素角色精灵
- **文件**：[src/scenes/MatchScene.ts](file:///e:/项目/trae/游戏开发/src/scenes/MatchScene.ts) `createPlayers()`（修改）
- **改动**：
  - 用 Phaser Graphics 程序化绘制结构化角色（头/身体/腿/号码/方向箭头）
  - 持球者加光环（`carrier-ring-pulse` 等效 tween）
  - 球员尺寸：普通 24x28，持球者 32x36
- **替代方案**：直接用 HTML overlay 绘制球员（但会失去 Phaser 物理能力，不推荐）

### 阶段 3：结算页（SettlementScene）对齐设计稿

#### 3.12 重构 SettlementScene
- **文件**：[src/scenes/SettlementScene.ts](file:///e:/项目/trae/游戏开发/src/scenes/SettlementScene.ts)（修改）
- **改动**：
  - 调用 `UIOverlayManager.loadScreen('settlement')` 加载结算页结构
  - 填充数据：最终比分、MVP、高光卡（用 `highlight-card.jpg`）、统计、称号
  - 绑定 `btn-play-again` → `this.scene.start('MatchScene')`
  - 绑定 `btn-back-to-start` → `this.scene.start('StartScene')`

### 阶段 4：多端适配

#### 3.13 移动端响应式
- **文件**：`src/ui/theme.css`（修改）
- **改动**：从 `match-main.html` 抽取 @media 640px/400px 断点
  - 640px 以下：按钮 90x90、字号缩小、隐藏 chain-panel 和 candidate-panel
  - 400px 以下：按钮 76x76、进一步压缩
- **触摸优化**：
  - A/B 按钮加 `touch-action: manipulation` 防双击缩放
  - `user-scalable=no` 已在 viewport 中
  - 按钮区域足够大（≥90px）

#### 3.14 Phaser scale 优化
- **文件**：[src/main.ts](file:///e:/项目/trae/游戏开发/src/main.ts)（修改）
- **改动**：
  - 保持 `Scale.FIT` + `CENTER_BOTH`
  - 监听 `resize` 事件，同步 overlay 尺寸
  - 移动端横屏提示（若竖屏显示"请旋转设备"）

### 阶段 5：素材引用整合

#### 3.15 数据库素材（data/*.json）
- **用途**：所有动作、技能、文案、稀有事件、平衡参数从 JSON 加载
- **现状**：ConfigLoader 已实现，无需改动

#### 3.16 网络素材
- **字体**：Google Fonts (Press Start 2P + Silkscreen)
- **图片**：设计稿 `pixel-chaos-football/assets/*.jpg` 用于特写覆盖层
- **实现**：在 UIOverlayManager 中按 actionType/rarity 映射到对应图片

#### 3.17 生成性素材（程序化）
- **像素角色**：用 Phaser Graphics 程序化绘制（不依赖外部精灵图）
- **球场**：用 tileSprite + graphics 绘制（已有）
- **粒子**：FXSystem 程序化生成（灰尘、火花、轨迹）
- **音效**：用 WebAudio 程序化合成简单 8-bit 音效（点击、蓄满、进球）——若时间不够可跳过

### 阶段 6：视觉细节打磨

#### 3.18 CRT 扫描线 + 像素渲染
- **文件**：`src/ui/theme.css`（修改）
- **改动**：
  - `#game-root::after` 添加 repeating-linear-gradient 扫描线
  - `image-rendering: pixelated` 应用到 canvas 和像素图片

#### 3.19 动画细节
- **文件**：`src/ui/theme.css`（修改）
- **改动**：从设计稿抽取所有 keyframes（pulse-glow、score-pop、carrier-ring-pulse、electric-border、chain-pulse、burst-text-glow 等）

---

## 四、文件改动清单

### 新建文件
| 文件路径 | 用途 |
|----------|------|
| `src/ui/theme.css` | 共享设计 token + 动画 keyframes |
| `src/ui/UIOverlayManager.ts` | HTML overlay 管理器 + 通信桥 |
| `src/ui/screens/start-screen.html` | 开始页 HTML 片段（从设计稿抽取） |
| `src/ui/screens/match-screen.html` | 比赛主界面 HTML 片段 |
| `src/ui/screens/settlement-screen.html` | 结算页 HTML 片段 |

### 修改文件
| 文件路径 | 改动 |
|----------|------|
| [index.html](file:///e:/项目/trae/游戏开发/index.html) | 添加字体链接、UI overlay 容器 |
| [src/main.ts](file:///e:/项目/trae/游戏开发/src/main.ts) | scale 优化、resize 同步 |
| [src/scenes/StartScene.ts](file:///e:/项目/trae/游戏开发/src/scenes/StartScene.ts) | 改用 overlay 加载开始页 |
| [src/scenes/MatchScene.ts](file:///e:/项目/trae/游戏开发/src/scenes/MatchScene.ts) | 删除 Phaser UI、接入 overlay、特写/连锁/稀有事件触发 |
| [src/scenes/SettlementScene.ts](file:///e:/项目/trae/游戏开发/src/scenes/SettlementScene.ts) | 改用 overlay 加载结算页 |
| [src/presenter/Presenter.ts](file:///e:/项目/trae/游戏开发/src/presenter/Presenter.ts) | 回调扩展（onCloseUp、onRarity、onChainUpdate 等） |

### 不改动文件（保持核心逻辑稳定）
- `src/core/*.ts` 全部 8 个核心模块
- `src/types/index.ts`
- `data/*.json` 全部 9 个配置
- `pixel-chaos-football/` 设计稿（只读引用）
- `package.json` / `tsconfig.json` / `vite.config.ts`

---

## 五、Assumptions & Decisions 假设与决策

### 决策
1. **保留 Phaser**：遵循 AGENTS.md "不得无充分理由迁移"
2. **混合架构**：Phaser 渲染球场动态，HTML/CSS 渲染 HUD——最高效对齐设计稿
3. **不引入新依赖**：不用 React/Vue，纯原生 DOM + TypeScript
4. **不改动核心逻辑**：MatchEngine/EventEngine 等不变，只改表现层
5. **设计稿只读引用**：从 `pixel-chaos-football/` 抽取 HTML/CSS 到 `src/ui/`，不破坏原稿

### 假设
1. 设计稿的 9 个页面代表完整产品形态
2. 现有核心逻辑（MatchEngine 等）功能正确，无需重写
3. 用户接受 Google Fonts CDN 引用（离线场景可下载本地）
4. 移动端横屏为主要游戏姿态
5. 像素角色用 Phaser Graphics 程序化绘制即可满足设计稿视觉

---

## 六、Verification 验证步骤

### 6.1 启动验证
```bash
cd e:\项目\trae\游戏开发
npm install
npm run dev
```
**成功标志**：浏览器打开 `http://localhost:3000`，显示开始页（像素字体+发光标题+3D 按钮）

### 6.2 流程验证（冒烟测试）
1. 开始页点击"开始比赛" → 进入比赛页
2. 比赛页显示：比分牌、计时器、球场、球员、球、行动条、A/B 按钮
3. 点击 A/B → 行动条增长、按钮按下反馈、播报文字
4. 行动条蓄满 → burst 效果 + 候选闪现 + 事件生成
5. 高光事件 → 特写覆盖层弹出
6. 连锁事件 → 左侧面板显示
7. 稀有事件 → 全屏覆盖层
8. 比赛结束 → 结算页
9. 结算页"再来一局" → 回到比赛页

### 6.3 视觉对齐验证
- 与 `pixel-chaos-football/pages/match-main.html` 设计稿对比：颜色、字体、布局、按钮样式、行动条方向（垂直）、特写覆盖层位置
- 截图比对主要元素

### 6.4 多端验证
- 桌面 1920x1080：完整布局
- 桌面 1366x768：完整布局
- 移动端 375x667（竖屏）：显示旋转提示或压缩布局
- 移动端 667x375（横屏）：640px 断点布局
- 平板 768x1024：完整布局

### 6.5 控制台验证
- 无持续报错
- 无未捕获 Promise rejection
- Phaser 场景切换正常

---

## 七、实施顺序（建议 todo 列表）

1. ✅ 阶段 0：搭建混合架构基础设施（theme.css + UIOverlayManager + index.html 改造）
2. ✅ 阶段 1：StartScene 对齐设计稿
3. ✅ 阶段 2.1：MatchScene UI 层重构（删除 Phaser UI、接入 overlay）
4. ✅ 阶段 2.2：行动条 burst + 候选闪现
5. ✅ 阶段 2.3：特写覆盖层系统
6. ✅ 阶段 2.4：连锁事件面板
7. ✅ 阶段 2.5：稀有事件全屏覆盖层
8. ✅ 阶段 2.6：像素角色精灵改进
9. ✅ 阶段 3：SettlementScene 对齐设计稿
10. ✅ 阶段 4：移动端响应式 + Phaser scale 优化
11. ✅ 阶段 5：素材引用整合（字体/图片/生成性）
12. ✅ 阶段 6：视觉细节打磨（CRT 扫描线、动画细节）
13. ✅ 最终验证：冒烟测试 + 视觉对齐 + 多端验证

---

## 八、风险与应对

| 风险 | 应对 |
|------|------|
| HTML overlay 与 Phaser canvas 层级冲突 | 用 z-index 严格控制：canvas (z:0) < overlay (z:10) < modal (z:60) |
| overlay 按钮遮挡 Phaser pointer 事件 | overlay 容器 `pointer-events: none`，仅按钮元素 `pointer-events: auto` |
| Google Fonts 加载失败 | fallback 到 'Courier New', monospace，确保功能不受影响 |
| 移动端横屏适配 | 用 CSS @media + JS orientation 检测，竖屏时显示旋转提示 |
| Phaser resize 后 overlay 不同步 | 在 main.ts 注册 resize 回调，同步 overlay 尺寸 |
| 设计稿图片路径相对 | 在 UIOverlayManager 中统一改为绝对路径 `/pixel-chaos-football/assets/...` |

---

## 九、不做的事（明确排除）

- ❌ 不重写 MatchEngine/EventEngine 等核心逻辑
- ❌ 不引入 React/Vue 等框架
- ❌ 不替换 Phaser 为其他引擎
- ❌ 不做后端/多人/账号系统（MVP 范围外）
- ❌ 不做完整音效库（用占位 WebAudio 即可）
- ❌ 不改动 `pixel-chaos-football/` 设计稿原文件
- ❌ 不做联赛/转会/抽卡（AGENTS.md 禁止）
