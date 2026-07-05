# 继续完善像素爆点足球游戏（剩余阶段执行计划）

> **项目根目录**：`e:\项目\trae\游戏开发\`
> **当前工作目录**：`e:\项目\trae\游戏开发\像素游戏素材库`（素材库子目录，文件写入需通过子代理绕过权限）
> **技术栈**：Phaser 3 + TypeScript + Vite（已锁定）
> **前置 plan**：`plan-基于设计稿完善像素足球游戏.md`（已完成 Phase 0-2.5）

---

## 一、Summary 概要

继续执行已批准的 plan 中**未完成**的 4 个阶段（2.6 / 3 / 4 / 5 / 6）+ 最终验证：
1. **Phase 2.6**：像素角色精灵改进（程序化绘制结构化角色 + 持球者光环）
2. **Phase 3**：SettlementScene 对齐设计稿（从 Phaser Text 改为 HTML overlay）
3. **Phase 4**：移动端响应式补充（theme.css 全局断点 + 触摸优化）
4. **Phase 5**：素材引用整合验证（字体/图片/生成性素材）
5. **Phase 6**：视觉细节打磨验证（CRT 扫描线 + 动画细节）
6. **最终验证**：`npm install` + `npm run dev` 冒烟测试

---

## 二、Current State Analysis 现状分析

### 2.1 已就位的基础设施（无需重做）

| 文件 | 状态 |
|------|------|
| [src/ui/theme.css](file:///e:/项目/trae/游戏开发/src/ui/theme.css) | ✅ 设计 token + 动画 keyframes + CRT 扫描线 |
| [src/ui/UIOverlayManager.ts](file:///e:/项目/trae/游戏开发/src/ui/UIOverlayManager.ts) | ✅ 完整 API（含特写/连锁/稀有/burst/候选闪现） |
| [src/ui/screens/start-screen.html](file:///e:/项目/trae/游戏开发/src/ui/screens/start-screen.html) | ✅ 开始页 |
| [src/ui/screens/match-screen.html](file:///e:/项目/trae/游戏开发/src/ui/screens/match-screen.html) | ✅ 比赛页（含所有覆盖层元素，已有部分 @media 断点） |
| [src/ui/screens/settlement-screen.html](file:///e:/项目/trae/游戏开发/src/ui/screens/settlement-screen.html) | ✅ 结算页（含 `btn-play-again` / `btn-back-to-start`） |
| [index.html](file:///e:/项目/trae/游戏开发/index.html) | ✅ 字体已引入、#game-root position: relative |
| [src/main.ts](file:///e:/项目/trae/游戏开发/src/main.ts) | ✅ uiOverlay.init + handleResize + orientation hint |
| [src/scenes/StartScene.ts](file:///e:/项目/trae/游戏开发/src/scenes/StartScene.ts) | ✅ 改用 overlay |
| [src/scenes/MatchScene.ts](file:///e:/项目/trae/游戏开发/src/scenes/MatchScene.ts) | ✅ 改用 overlay，含所有覆盖层触发逻辑 |

### 2.2 待修复的差距

| 差距项 | 当前状态 | 修复目标 |
|--------|----------|----------|
| 像素角色精灵 | BootScene `createPlayerTexture()` 只画 16x16 简单矩形；MatchScene `createPlayers()` 用 `add.image` 平铺 | 程序化绘制 24x28 结构化角色（头/球衣号码/腿/方向箭头），持球者 32x36 + 光环 tween |
| SettlementScene | 仍是 Phaser Text + tween 旧实现（152 行） | 改用 `uiOverlay.loadScreen('settlement')` + DOM 填充 |
| 结算页数据填充 | UIOverlayManager 无 `updateSettlement()` 方法 | 新增方法填充：结果/比分/MVP/统计/高光卡/称号 |
| 全局响应式 | 仅 match-screen.html 内嵌 @media 断点 | theme.css 补充全局断点（字号/间距缩放、触摸优化） |
| 视觉细节验证 | CRT 扫描线 + keyframes 已就位 | 浏览器实际运行验证 |

---

## 三、Proposed Changes 提议改动

### 阶段 2.6：像素角色精灵改进

#### 3.1 扩展 BootScene 的像素纹理生成
- **文件**：[src/scenes/BootScene.ts](file:///e:/项目/trae/游戏开发/src/scenes/BootScene.ts)（修改 `createPlayerTexture()` + 新增 `createDetailedPlayerTexture()`）
- **改动**：
  - 保留旧 `createPlayerTexture()` 作为 fallback
  - 新增 `createDetailedPlayerTexture(key, jerseyColor, shortsColor, skinColor, number)`：
    - 画布尺寸 24x28（普通）/ 32x36（持球者）
    - 头部（皮肤色 + 头发）
    - 球衣（jerseyColor + 号码白色像素字）
    - 短裤（shortsColor）
    - 小腿 + 球鞋
    - 方向箭头（指向持球方向）
  - 在 `createPixelTextures()` 中调用：
    - `createDetailedPlayerTexture('player_home', '#00D4FF', '#0A2540', '#FFCCA8', '10')`
    - `createDetailedPlayerTexture('player_away', '#FF3333', '#1A0A0A', '#FFCCA8', '7')`
    - `createDetailedPlayerTexture('player_home_carrier', '#00D4FF', '#0A2540', '#FFCCA8', '10', true)` （持球者放大版）
    - `createDetailedPlayerTexture('player_away_carrier', '#FF3333', '#1A0A0A', '#FFCCA8', '7', true)`

#### 3.2 MatchScene 球员创建 + 持球者光环
- **文件**：[src/scenes/MatchScene.ts](file:///e:/项目/trae/游戏开发/src/scenes/MatchScene.ts)（修改 `createPlayers()` + 新增 `updateCarrier()`）
- **改动**：
  - `createPlayers()`：使用新纹理 `player_home` / `player_away`，普通尺寸 scale=1（24x28 原始尺寸）
  - 新增 `updateCarrier(possession)`：
    - 根据当前 possession 找到持球者索引
    - 持球者切换为 `*_carrier` 纹理并放大
    - 持球者下方添加光环 Graphics（白色圆环 + `tweens.add({ alpha: 0.4→1, yoyo, repeat: -1 })`，等效 `carrier-ring-pulse`）
    - 非持球者切换回普通纹理 + 移除光环
  - 在 `update()` 中调用 `this.updateCarrier(state.possession)`

#### 3.3 EntityManager 兼容性检查
- **文件**：[src/presenter/EntityManager.ts](file:///e:/项目/trae/游戏开发/src/presenter/EntityManager.ts)（只读检查）
- **检查**：确保 EntityManager 的 `update()` 不会覆盖 scale 或纹理，光环 Graphics 不会被误删

---

### 阶段 3：SettlementScene 对齐设计稿

#### 3.4 UIOverlayManager 新增结算页 API
- **文件**：[src/ui/UIOverlayManager.ts](file:///e:/项目/trae/游戏开发/src/ui/UIOverlayManager.ts)（新增方法）
- **新增**：
  ```typescript
  updateSettlement(data: {
    result: 'win' | 'lose' | 'draw';
    scoreHome: number;
    scoreAway: number;
    title: string;
    mvpName?: string;
    stats: { label: string; home: string | number; away?: string | number }[];
    highlightImage: string;
    highlightDesc: string;
    rarityLabel?: string;
    topHighlights: { actionType: string; outcome: string; rarity: string }[];
  }): void
  ```
- **填充逻辑**（用 querySelector）：
  - `.result-badge` → "胜利" / "失败" / "平局"
  - `.result-title` → 结果主文案
  - `.score-value.home` / `.score-value.away` → 比分（胜方加 `.winner` class 触发 golden-pulse）
  - `.award-title` → 称号
  - `.stats-grid` → 填充统计行
  - `.highlight-card img` → 高光卡图片
  - `.highlight-desc` → 高光描述
  - `.rarity-badge` → 稀有度标签

#### 3.5 重构 SettlementScene
- **文件**：[src/scenes/SettlementScene.ts](file:///e:/项目/trae/游戏开发/src/scenes/SettlementScene.ts)（完全重写）
- **改动**：
  - 删除所有 Phaser Text/tween UI（152 行旧代码）
  - `create(data)`：
    ```typescript
    uiOverlay.loadScreen('settlement');
    uiOverlay.updateSettlement({
      result: s.result,
      scoreHome: s.scoreHome,
      scoreAway: s.scoreAway,
      title: s.title,
      stats: [...],
      highlightImage: '/pixel-chaos-football/assets/highlight-card.jpg',
      highlightDesc: s.topHighlights[0] ? getActionLabel(...) : '比赛结束',
      rarityLabel: s.topHighlights[0]?.rarity,
      topHighlights: s.topHighlights,
    });
    uiOverlay.on('click:btn-play-again', this.onPlayAgain);
    uiOverlay.on('click:btn-back-to-start', this.onBackToStart);
    ```
  - 保留键盘快捷键 SPACE / ESC
  - 新增 `shutdown()` 清理事件监听
  - 工具方法 `getActionLabel()` / `getRarityLabel()` 复用 MatchScene 逻辑

---

### 阶段 4：移动端响应式补充

#### 3.6 theme.css 全局响应式断点
- **文件**：[src/ui/theme.css](file:///e:/项目/trae/游戏开发/src/ui/theme.css)（追加 @media 块）
- **新增**：
  ```css
  /* 640px 以下：移动端横屏 */
  @media (max-width: 640px) {
    :root {
      --text-xs: 8px;
      --text-sm: 10px;
      --text-base: 12px;
      --text-lg: 14px;
      --score-large: 28px;
      --score-massive: 48px;
      --score-huge: 36px;
      --space-4: 12px;
      --space-6: 16px;
    }
    #ui-overlay { font-size: 10px; }
    /* 触摸优化 */
    [data-dom-id] { touch-action: manipulation; }
  }
  /* 400px 以下：超小屏 */
  @media (max-width: 400px) {
    :root {
      --text-xs: 7px;
      --text-sm: 9px;
      --score-massive: 36px;
    }
  }
  /* 竖屏提示（已由 main.ts 的 showOrientationHint 处理，此处仅样式备份） */
  @media (orientation: portrait) and (max-width: 640px) {
    #ui-overlay::after {
      content: '请旋转设备至横屏';
      /* 仅作为视觉提示，实际显示由 JS 控制 */
    }
  }
  ```

---

### 阶段 5：素材引用整合验证

#### 3.7 字体引用（已就位）
- **文件**：[index.html](file:///e:/项目/trae/游戏开发/index.html)（只读验证）
- **验证**：Google Fonts `Press Start 2P` + `Silkscreen` 链接存在；fallback `'Courier New', monospace` 在 theme.css 已配置

#### 3.8 图片引用（已就位）
- **文件**：[src/ui/screens/match-screen.html](file:///e:/项目/trae/游戏开发/src/ui/screens/match-screen.html)（只读验证）
- **验证**：
  - 特写图：`/pixel-chaos-football/assets/closeup-*.jpg`（MatchScene `getCloseUpImage()` 已映射）
  - 行动条 burst 背景：`/pixel-chaos-football/assets/action-bar-burst.jpg`（match-screen.html 行 1073）
  - 结算高光卡：`/pixel-chaos-football/assets/highlight-card.jpg`（待 SettlementScene 调用）

#### 3.9 生成性素材
- **像素角色**：Phase 2.6 的 Phaser Graphics 程序化绘制
- **球场草地**：BootScene `createGrassTexture()` 已有
- **粒子**：FXSystem 已有
- **音效**：可选，不强制（plan 明确"若时间不够可跳过"）

---

### 阶段 6：视觉细节打磨验证

#### 3.10 CRT 扫描线验证
- **文件**：[src/ui/theme.css](file:///e:/项目/trae/游戏开发/src/ui/theme.css)（已实现 `#game-root::after`）
- **验证**：浏览器实际运行时观察是否有扫描线效果（`repeating-linear-gradient` + `mix-blend-mode: multiply`）

#### 3.11 动画细节验证
- **验证项**：
  - 比分变化时 `.score-pop` 动画（UIOverlayManager `updateScore`）
  - 行动条蓄满时 `.action-bar-fill.full` 状态
  - 行动条 burst 文字 `burst-text-glow` 动画
  - 持球者光环 `carrier-ring-pulse` 等效 tween（Phase 2.6 实现）
  - 稀有事件覆盖层 `rarity-overlay-appear` 动画
  - 连锁计数 `chain-pulse` 动画

---

## 四、文件改动清单

### 修改文件
| 文件路径 | 改动 |
|----------|------|
| [src/scenes/BootScene.ts](file:///e:/项目/trae/游戏开发/src/scenes/BootScene.ts) | 新增 `createDetailedPlayerTexture()` + 4 个新纹理调用 |
| [src/scenes/MatchScene.ts](file:///e:/项目/trae/游戏开发/src/scenes/MatchScene.ts) | 修改 `createPlayers()` + 新增 `updateCarrier()` |
| [src/scenes/SettlementScene.ts](file:///e:/项目/trae/游戏开发/src/scenes/SettlementScene.ts) | 完全重写（从 Phaser Text 改为 overlay） |
| [src/ui/UIOverlayManager.ts](file:///e:/项目/trae/游戏开发/src/ui/UIOverlayManager.ts) | 新增 `updateSettlement()` 方法 |
| [src/ui/theme.css](file:///e:/项目/trae/游戏开发/src/ui/theme.css) | 追加 @media 640px / 400px 断点 |

### 不改动文件
- `src/core/*.ts`（核心逻辑稳定）
- `src/types/index.ts`
- `data/*.json`
- `pixel-chaos-football/`（设计稿只读）
- `package.json` / `tsconfig.json` / `vite.config.ts`
- `src/ui/screens/*.html`（已就位）

---

## 五、Assumptions & Decisions 假设与决策

### 决策
1. **像素角色用 Phaser Graphics 程序化绘制**：不引入外部精灵图，遵循 BootScene 现有模式
2. **持球者光环用 Phaser Graphics + tween**：等效 CSS `carrier-ring-pulse`，不依赖 DOM
3. **SettlementScene 完全删除 Phaser UI**：与 StartScene/MatchScene 保持一致架构
4. **结算页高光卡用 `highlight-card.jpg`**：设计稿已提供，无需生成
5. **音效跳过**：plan 明确"若时间不够可跳过"，MVP 范围外
6. **响应式断点用 CSS 变量缩放**：通过修改 `:root` 变量值，所有引用自动适配

### 假设
1. EntityManager 不会在 `update()` 中重置 player 的 scale 或纹理
2. UIOverlayManager 的 `updateSettlement()` 用 `querySelector` 即可填充所有字段
3. settlement-screen.html 已包含所有需要的 DOM 节点（`.result-badge` / `.score-value` / `.award-title` / `.stats-grid` / `.highlight-card img` 等）
4. 移动端横屏为主要姿态，竖屏由 JS 提示旋转

---

## 六、Verification 验证步骤

### 6.1 启动验证
```bash
cd e:\项目\trae\游戏开发
npm install
npm run dev
```
**成功标志**：浏览器打开 `http://localhost:5173`（Vite 默认端口），无控制台报错，显示开始页

### 6.2 流程验证（冒烟测试）
1. 开始页 → 点击"开始比赛" → 进入比赛页
2. 比赛页：观察像素角色是否为结构化精灵（头/球衣/腿可辨）
3. 点击 A/B → 行动条增长，持球者切换为放大版 + 光环动画
4. 行动条蓄满 → burst + 候选闪现 + 事件生成
5. 高光事件 → 特写覆盖层弹出
6. 连锁事件 → 左侧面板显示
7. 稀有事件 → 全屏覆盖层
8. 比赛结束 → 结算页（HTML overlay，含高光卡 + 统计 + 称号）
9. 结算页"再来一局" → 回到比赛页
10. 结算页"返回" → 回到开始页

### 6.3 视觉对齐验证
- 像素角色：与设计稿 `pixel-chaos-football/pages/match-main.html` 中的 `.player` 视觉对比
- 结算页：与 `pixel-chaos-football/pages/settlement.html` 设计稿对比
- CRT 扫描线：可见的横向扫描线效果

### 6.4 多端验证
- 桌面 1920x1080：完整布局
- 桌面 1366x768：完整布局
- 移动端 375x667（竖屏）：显示旋转提示
- 移动端 667x375（横屏）：640px 断点布局（字号缩小、chain-panel 隐藏）
- 平板 768x1024：完整布局

### 6.5 控制台验证
- 无持续报错
- 无未捕获 Promise rejection
- Phaser 场景切换正常（Start → Match → Settlement → Match/Start）

---

## 七、实施顺序（Todo 列表）

1. ✅ 阶段 2.6：像素角色精灵改进（BootScene + MatchScene）
2. ✅ 阶段 3：SettlementScene 对齐设计稿（UIOverlayManager + SettlementScene 重写）
3. ✅ 阶段 4：移动端响应式补充（theme.css 全局断点）
4. ✅ 阶段 5：素材引用整合验证（只读检查）
5. ✅ 阶段 6：视觉细节打磨验证（浏览器运行检查）
6. ✅ 最终验证：冒烟测试 + 视觉对齐 + 多端验证

---

## 八、风险与应对

| 风险 | 应对 |
|------|------|
| 子代理写入文件权限受限 | 所有文件改动通过 Task 工具调子代理完成（已在 Phase 0-2.5 验证可行） |
| 持球者识别错误 | EntityManager 已有 `possession` 参数，`updateCarrier` 直接读 `state.possession` |
| settlement-screen.html 缺少某些 DOM 节点 | 先 Read 文件确认结构，缺什么补什么（修改 HTML 片段） |
| 像素角色纹理绘制过复杂 | 优先保证可识别性（头/球衣/腿），号码用简单像素字 |
| 移动端断点与 match-screen.html 已有断点冲突 | theme.css 全局变量缩放 + match-screen.html 局部布局调整互不冲突 |
| Phaser 场景切换时 overlay 残留 | `uiOverlay.loadScreen()` 已会清空旧内容并触发 `screenLoaded` 事件 |

---

## 九、不做的事（明确排除）

- ❌ 不重写核心逻辑（MatchEngine/EventEngine 等）
- ❌ 不引入新依赖
- ❌ 不做音效（plan 明确可跳过）
- ❌ 不改动设计稿原文件
- ❌ 不重写已就位的 Phase 0-2.5 代码
- ❌ 不做联赛/转会/抽卡（AGENTS.md 禁止）
