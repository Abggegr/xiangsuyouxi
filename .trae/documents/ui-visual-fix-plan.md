# 双键像素足球游戏 - UI 视觉修复计划

## 摘要

用户反馈 8 个视觉问题：球场/球员太小、守门员看不到、人员变化不明显、持球者过大、光环太大、进度条离球场太远、候选事件用纯文字而非转盘、事件结果文字太小。本计划通过 7 步修复，仅涉及表现层，不触碰规则逻辑。

## 现状诊断

| 问题 | 根因 | 当前值 |
|------|------|--------|
| 视觉太小 | `MatchScene.ts:152-153,180` | 球场 y=40~400，球员 ×1.5=36x42px |
| GK 看不到 | `EntityManager.ts:17-18` | GOAL_HOME=30/GOAL_AWAY=930，被 52px sidebar 遮挡 |
| 人员变化看不到 | `MatchScene.ts:180` | 球员 24x28 × 1.5 = 36x42px，偏小 |
| 持球者过大 | `MatchScene.ts:194` + `BootScene.ts:88-90` | 持球者 32x36×2.0=64x72 vs 普通 24x28×1.5=36x42 |
| 高亮太大 | `EntityManager.ts:54,87` | carrierAura 半径 22px，直径 44px 比球员大 |
| 进度条太远 | `match-screen.html:208,1114` | sidebar 52px 在屏幕边缘，半透明背景遮挡 |
| 要转盘 | `UIOverlayManager.ts:365-390` | showCandidateFlash 用文字列表 `"${name}?"` |
| 事件结果太小 | `match-screen.html:332,844,855` | commentary 12px，close-up event 20px，result 12px |

**坐标系问题**：Phaser 球场 y=40~400 与 HTML grid pitch 区域(y=96~420)不对齐，HTML commentary 遮挡 Phaser 球场上部。

## 实现步骤

### 批次 A：Phaser 坐标同步（第 1-2-4 步）

#### 第 1 步：扩大 Phaser 球场可视区域

**文件**：`src/scenes/MatchScene.ts`

1. `drawPitch()`：`pitchY = 40` → `pitchY = 80`，避开 HTML scoreboard+commentary 遮挡
2. `createPlayers()`：`pitchY = 40` → `pitchY = 80`，`setScale(1.5)` → `setScale(2.0)`
3. `createBall()`：`setScale(1.5)` → `setScale(2.0)`，y 坐标同步下移

#### 第 2 步：GK 内移避开 sidebar

**文件**：`src/presenter/EntityManager.ts`

更新 PITCH 常量：
- `TOP: 50` → `TOP: 80`
- `BOTTOM: 400` → `BOTTOM: 440`
- `CY: 225` → `CY: 260`
- `GOAL_HOME: 30` → `GOAL_HOME: 60`
- `GOAL_AWAY: 930` → `GOAL_AWAY: 900`

所有使用 goalX 的方法（getTeamFormation、animateShot、animateSave、animateDribble）自动生效。

#### 第 4 步：缩小 carrierAura

**文件**：`src/presenter/EntityManager.ts`

1. 创建光环：半径 `22` → `14`，边框 `2px` → `1.5px`
2. 脉冲幅度：`±0.15` → `±0.08`

效果：直径从 44~50px 缩小到 28~30px，比球员(48x56)小。

### 批次 B：尺寸差距消除（第 3 步）

#### 第 3 步：持球者与普通球员同尺寸

**文件 1**：`src/scenes/BootScene.ts`

`createDetailedPlayerTexture()`：持球者纹理尺寸从 32x36 改为 24x28，`scale` 统一为 1。保留球衣颜色加亮逻辑。

**文件 2**：`src/scenes/MatchScene.ts`

`updateCarrier()`：持球者和普通球员都 `setScale(2.0)`。

效果：所有球员视觉大小一致(48x56px)，持球者靠球衣加亮+光环区分。

### 批次 C：HTML/CSS 视觉（第 5-6-7 步）

#### 第 5 步：sidebar 透明化

**文件**：`src/ui/screens/match-screen.html`

1. `#left-sidebar`：`background: rgba(17,24,39,0.8)` → `transparent`，`border-right: none`
2. `#right-sidebar`：同上
3. `.action-bar-track` / `.opponent-bar-track`：背景改为 `rgba(10,14,23,0.85)`，边框改为 `var(--border-strong)`，添加 `box-shadow`

#### 第 6 步：转盘替换文字闪现

**文件 1**：`src/ui/screens/match-screen.html`

1. 删除旧的 `.candidate-flash-panel` HTML 和 CSS
2. 在 pitch-area 内添加 `.candidate-roulette` HTML：圆形转盘 + 4 扇区 + 顶部指针
3. 添加转盘 CSS：`conic-gradient` 4 色扇区，`roulette-pointer` 三角形指针，扇区文字圆周布局
4. 添加 `@keyframes roulette-spin` 动画
5. 移动端：`.candidate-roulette { transform: translateX(-50%) scale(0.75); }`

**文件 2**：`src/ui/UIOverlayManager.ts`

`showCandidateFlash` → `showCandidateRoulette`：
- 填充扇区文字
- 计算停止角度（3 圈 + 停在选中项）
- `transition: transform 1.2s cubic-bezier(0.17,0.67,0.12,0.99)`
- 1.8 秒后隐藏

**文件 3**：`src/scenes/MatchScene.ts`

1. `uiOverlay.showCandidateFlash(...)` → `uiOverlay.showCandidateRoulette(...)`
2. `setupMatchOverlay` 隐藏列表：`.candidate-flash-panel` → `.candidate-roulette`

#### 第 7 步：放大事件结果文字

**文件**：`src/ui/screens/match-screen.html`

| 元素 | 修改前 | 修改后 |
|------|--------|--------|
| commentary 普通 | 12px (--text-sm) | 16px (--text-lg) |
| commentary epic | 14px (--text-base) | 20px (--text-xl) |
| close-up event text | 20px (--text-xl) | 32px (--text-3xl) |
| close-up result 普通 | 12px (--text-sm) | 16px (--text-lg) |
| close-up result 成功 | 12px | 24px (--text-2xl) 金色脉冲 |
| close-up result 失败 | 12px | 20px (--text-xl) 红色 |

追加 `.close-up-result.success` 和 `.close-up-result.fail` 样式。

## 文件修改清单

| 文件 | 步骤 | 改动 |
|------|------|------|
| `src/scenes/MatchScene.ts` | 1,3,6 | pitchY, setScale, showCandidateRoulette 调用, setupMatchOverlay |
| `src/scenes/BootScene.ts` | 3 | 持球者纹理 32x36 → 24x28 |
| `src/presenter/EntityManager.ts` | 2,4 | PITCH 常量, carrierAura |
| `src/ui/screens/match-screen.html` | 5,6,7 | sidebar 透明, 转盘, 文字大小 |
| `src/ui/UIOverlayManager.ts` | 6 | showCandidateRoulette |

## 验证步骤

### 冒烟测试
1. 游戏能启动进入比赛
2. A/B 按钮和键盘可用
3. 行动条蓄满时转盘旋转
4. 能进球、比赛能结束
5. 控制台无持续错误

### 视觉验证（对照 8 个问题）
1. 球场和球员明显变大(48x56px)
2. GK 完全可见不被遮挡
3. 球员移动可见
4. 所有球员大小一致
5. 光环紧凑(直径约 28px)
6. 行动条贴近球场
7. 转盘动画替代文字
8. 高光事件文字 32px，结果 24px 金色

### 回归验证
- 持球者切换时纹理和光环正确跟随
- 射门动画球飞向球门(goalX=60/900)
- 门将扑救后回门位置正确
- 移动端横屏布局正常

## 注意事项

- 所有改动仅涉及表现层，不修改 MatchEngine/EventEngine/DramaDirector 逻辑
- 持球者识别靠球衣加亮(20% 白色混合) + carrierAura 光环
- sidebar 透明后行动条 track 用半透明深色背景保证对比度
- 转盘扇区文字定位使用 `rotate(X) translateY(-45px) rotate(-X)` 圆周布局
- Phaser 球场 y=80~440 与 HTML pitch 区域(y=96~420)有 16px 偏差，可接受
