# 像素混沌足球 — AI Agent 项目交接提示词

> 本文档是给 AI Agent（Claude/GPT/Cursor/Trae等）的完整项目交接说明。读完本文档即可接手开发。

---

## 一、项目概述

**项目名称**：像素混沌足球（Pixel Chaos Football）
**技术栈**：Phaser 3 + TypeScript + Vite + HTML/CSS（DOM overlay）
**游戏类型**：30秒快节奏像素风足球点击游戏
**核心玩法**：玩家交替点击 A/B 按钮（或键盘 J/K）充能行动条 → 蓄满后自动触发事件 → 事件生成连锁/稀有事件 → 进球得分
**部署方式**：纯前端静态站点（Vite 构建 → dist/ → 任何静态托管平台）

### 当前状态
- 编译零错误（`npx tsc --noEmit`）
- 核心循环完整：Boot → Start → Match → Settlement → 再战
- 已部署到 GitHub Pages / Vercel 等静态托管
- 已有 GitHub 仓库

---

## 二、架构总览（MVC 分层）

```
┌─────────────────────────────────────────────┐
│  Layer 1: Scene 层（Phaser Scene 控制器）      │
│  BootScene → StartScene → MatchScene → SettlementScene
├─────────────────────────────────────────────┤
│  Layer 2: Core 层（纯逻辑，不依赖 Phaser DOM）  │
│  MatchEngine · EventEngine · DramaDirector
│  OpponentAI · SkillManager · ConfigLoader
├─────────────────────────────────────────────┤
│  Layer 3: Presenter 层（渲染表现）              │
│  EntityManager · FxSystem · AudioManager · Presenter
├─────────────────────────────────────────────┤
│  Layer 4: Data 层（JSON 配置，数据驱动）         │
│  balance · actions · rare-events · commentary
│  teams · traits · skills · fx-presets · sound-presets
└─────────────────────────────────────────────┘
```

### 分层规则（严格遵守）
- **Core 层严禁**：操作 DOM、播放特效、访问 Phaser
- **Presenter 层严禁**：决定进球、修改比分、修改比赛状态
- **Scene 层**：协调 Core 和 Presenter，不包含业务逻辑
- **数据驱动**：改 JSON 即可调参，不改代码

---

## 三、核心数据流

```
玩家点击 A/B
  → InputController.recordInput()（记录输入历史、计算倾向）
  → MatchEngine.addPlayerCharge()（增加行动条）
  → 行动条蓄满 → handleChargeFull(side)
    → EventEngine.generateAction(matchState, inputState, side)
      → getCandidateActions()（按控球权过滤候选）
      → calculateActionWeight()（权重=base×bias×drama×player×chain衰减）
      → 加权抽取 → generateDefenseResponse() → determineOutcome()
      → generateChain()（递归连锁，maxChainDepth=6）
      → tryRareEvent()（概率曲线+冷却+连击）
      → 输出 MatchEvent[]
    → processEventSequence()（逐个处理）
      → Presenter.playEvent()（特效+音效+解说）
      → EntityManager.animateEvent()（球员动画）
      → applyEventToMatch()（更新比分/球权/区域）
      → handleEventOutcome()（进球庆典等）
```

---

## 四、文件结构与职责

### src/types/index.ts — 全局类型定义
所有模块共享的数据契约。关键类型：
- `MatchEvent`：核心事件结构（18+字段）
- `MatchState`：比赛状态快照（timeMs/score/possession/zone/phase/charge...）
- `InputState`：输入状态（history/aRatio/bRatio/clickSpeed/tendency...）
- `Rarity`：5级稀有度（common/rare/epic/legendary/mythic）
- `BalanceConfig`：25+可调平衡参数
- `RareEventConfig`：稀有事件配置（触发动作/概率/冷却/forceOutcome）

### src/core/ — 纯逻辑引擎

| 文件 | 职责 | 关键方法 |
|------|------|----------|
| `MatchEngine.ts` | 比分/时间/球权/行动条 | `update()` `addPlayerCharge()` `consumeCharge()` `getState()` |
| `EventEngine.ts` | 事件生成/连锁/稀有判定 | `generateAction()` → 返回 MatchEvent[] |
| `DramaDirector.ts` | 戏剧性调控/抑制重复/末段加成 | `update()` `getWeightModifiers()` `shouldChain()` |
| `OpponentAI.ts` | 对手行动条/风格策略 | `update()` `getTendency()` `getPreferredActions()` |
| `SkillManager.ts` | 技能触发/修正 | `update()` `getChargeSpeedModifier()` `registerSave()` |
| `ConfigLoader.ts` | 单例加载JSON配置 | `load()` `getAction(id)` `getRareEvent(id)` |
| `RNG.ts` | 种子随机数 | `next()` `roll(prob)` `pick(array)` |
| `InputController.ts` | 输入历史/倾向计算 | `recordInput()` `getState()` `getRiskMultiplier()` |

### src/presenter/ — 表现层

| 文件 | 职责 | 关键方法 |
|------|------|----------|
| `EntityManager.ts` | 球员/球精灵/动画 | `update()` `animateEvent(event, onComplete)` |
| `FxSystem.ts` | 特效（震动/闪光/粒子/定格/横幅） | `play(presetId)` `goalCinematic()` `rareEventCinematic()` |
| `Presenter.ts` | 协调EM+Fx+Audio | `playEvent(event)` `playClickFeedback(key)` |

### src/audio/ — 音频系统

| 文件 | 职责 |
|------|------|
| `Synth.ts` | Web Audio API 实时合成方波音效（无音频文件） |
| `AudioManager.ts` | 单例，管理SFX+BGM，35预设 |
| `BGMPlayer.ts` | BGM 循环播放 |

### src/scenes/ — Phaser 场景

| 文件 | 职责 |
|------|------|
| `BootScene.ts` | 加载配置+素材，跳转 StartScene |
| `StartScene.ts` | 开始页，选难度 |
| `MatchScene.ts` | **核心场景**：主循环+输入+事件分发+进球庆典 |
| `SettlementScene.ts` | 结算页：高光回放+数据统计+再战 |

### src/ui/ — HTML UI 层

| 文件 | 职责 |
|------|------|
| `UIOverlayManager.ts` | 单例，DOM overlay 管理（事件委托/状态更新/脏检查优化） |
| `screens/match-screen.html` | 比赛页 HTML+CSS（计分板/按钮/球场/特写卡/转盘/观众/球门） |
| `screens/start-screen.html` | 开始页 HTML+CSS |
| `screens/settlement-screen.html` | 结算页 HTML+CSS |
| `theme.css` | CSS 变量定义（颜色/间距/字体） |

### data/ — JSON 配置（数据驱动）

| 文件 | 说明 |
|------|------|
| `balance.json` | 25+平衡参数（比赛时长30s/行动条速度/概率/冷却/戏剧强度） |
| `actions.json` | 动作配置（pass/shot/dribble/breakthrough/tackle/interception） |
| `rare-events.json` | 16个稀有事件（rare×8/epic×5/legendary×4） |
| `commentary.json` | 解说文案池（6种tone，多variant，冷却去重） |
| `teams.json` | 球队配置 |
| `traits.json` | 球员特性 |
| `skills.json` | 技能配置（passive/conditional，7种触发条件） |
| `fx-presets.json` | 特效预设（shake/flash/particle/zoom/freeze/banner组合） |
| `sound-presets.json` | 35个音效预设（任天堂风格方波琶音） |
| `opponent-styles.json` | 对手AI风格 |

---

## 五、关键平衡参数（balance.json）

```
比赛时长: 30秒
玩家行动条基础速度: 108/sec
玩家每次点击充能: 132
对手行动条速度: 84/sec
连击窗口: 200ms
最大连锁深度: 6
基础进球率: 0.52
基础扑救率: 0.18
稀有事件概率: 0.22
连锁事件概率: 0.40
末段开始时间: 25秒
戏剧强度: high
FX强度: 0.8
```

### 稀有事件概率曲线（EventEngine）
- 0-5秒：1.5x 固定（开局高概率加成）
- 5-25秒：0.6x → 1.2x 线性上升
- 25-30秒：1.2x → 3.5x 指数爆发
- 落后方额外 1.2x

---

## 六、16个稀有事件

| ID | 名称 | 稀有度 | 特殊 |
|----|------|--------|------|
| rare_nutmeg | 穿裆过人 | rare | |
| rare_throughball_outerfoot | 外脚背直塞 | rare | |
| rare_one_two_combo | 连续二过一 | rare | minChainDepth:1 |
| rare_solo_run | 单刀赴会 | rare | forceOutcome:success |
| rare_bicycle | 倒钩射门 | epic | |
| rare_keeper_drop | 门将脱手 | rare | |
| rare_line_clearance | 门线解围 | epic | minChainDepth:1 |
| rare_post_in | 中柱后弹入 | epic | forceOutcome:goal |
| rare_late_winner | 补时绝杀 | legendary | 仅末5秒, forceOutcome:goal |
| rare_own_goal | 乌龙绝杀 | legendary | forceOutcome:own_goal |
| rare_double_save | 连续扑救 | epic | minChainDepth:1 |
| rare_counter_late | 补时反击 | epic | |
| rare_halfield_shot | 中圈吊射 | legendary | forceOutcome:goal |
| rare_keeper_assist | 守门员助攻 | epic | |
| rare_double_post | 两次门柱后进球 | legendary | forceOutcome:goal, minChainDepth:2 |
| rare_ref_block | 裁判挡球后继续进攻 | rare | |

---

## 七、UI 系统说明

### 双层渲染架构
- **Phaser canvas**：球场动态（球员精灵/球/光环/特效粒子）
- **HTML DOM overlay**：HUD（计分板/计时器/充能条/按钮/解说/特写卡/转盘/观众/球门）

### UIOverlayManager 单例
- `init(parent)` — 在 game-root 上创建 overlay div
- `loadScreen(name)` — 注入对应 HTML（含 style）
- 事件委托：监听 `click` + `touchstart`（300ms 去重）
- 脏检查优化：比分/充能/倾向未变则跳过 DOM 更新
- 计时器：0.1秒精度更新（减少 DOM 操作）
- 按钮通过 `data-dom-id` 属性查找

### 响应式断点
| 断点 | 适配 |
|------|------|
| 默认（Web） | 960×540 FIT 模式 |
| ≤768px（平板） | 缩小元素/转盘/特写卡 |
| ≤480px（手机） | 进一步缩小/侧边栏缩窄 |
| ≤360px（超小屏） | 转盘缩到角落/连锁卡缩小 |

### 按钮交互
- 触摸：`touchstart` → 加 `pressed` class（120ms后移除）
- 桌面：`click` → 加 `pressed` class
- 键盘：A/J→按钮A，B/K→按钮B，同步加 `pressed` class
- CSS：`.arcade-btn:active, .arcade-btn.pressed` 双选择器

---

## 八、音效系统

### 合成方式
- Web Audio API 实时合成，**无音频文件**
- 波形：以 square（方波）为主（任天堂芯片风格）
- 35个预设定义在 `sound-presets.json`
- 5种类型：wave / sweep / noise / arpeggio / composite

### BGM
- `match` — 比赛中
- `tense` — 末段（≤25秒）
- `goalBurst` — 进球庆典（1秒）

### 音效触发
- `AudioManager.playSfx(presetId)` — 按预设ID播放
- `Presenter.playEvent(event)` 内部自动播放对应音效
- 进球时额外播放 `sfx_crowd_cheer`（观众欢呼）

---

## 九、已知问题与待优化

### 已修复
- carrierIndex 空引用崩溃（animateEvent 入口保护）
- isProcessing 超时后状态卡住（完整状态清理）
- 按钮点击动画丢失（pressed class + data-dom-id）
- 键盘输入无动画（handleInput 同步加 pressed）
- 观众席/球门位置错误（移到球场外侧）
- 竖屏旋转 bug（删除强制旋转 CSS）

### 待优化（按优先级）
1. **存档/持久化**：无存档系统，战绩/解锁/成就未持久化（localStorage）
2. **AI 对手策略**：OpponentAI 基础决策，策略变化较少
3. **主动技能扩展**：SkillManager 只注册扑救/打飞，主动技能待扩展
4. **单元测试**：无测试，仅手动测试
5. **性能基准**：无性能监控

---

## 十、开发命令

```bash
# 安装依赖
npm install

# 开发服务器（http://localhost:3000）
npm run dev

# 类型检查
npx tsc --noEmit

# 构建（输出到 dist/）
npm run build

# 预览构建结果
npm run preview
```

### 技术配置
- Vite 5 + TypeScript 5
- Phaser 3.80
- Phaser 配置：960×540, FIT 模式, pixelArt, FPS 30, antialias:false
- vite.config.ts: `base: './'`（相对路径，可部署到子目录）

---

## 十一、编码规范

1. **TypeScript 严格模式**：所有变量必须显式类型
2. **Core 层零依赖**：Core 模块不 import Phaser
3. **数据驱动**：调参改 JSON 不改代码
4. **单例模式**：ConfigLoader / AudioManager / UIOverlayManager
5. **事件委托**：UIOverlayManager 用事件委托而非逐元素绑定
6. **脏检查**：UI 更新前检查值是否变化，避免无效 DOM 操作
7. **超时保护**：isProcessing 2秒超时强制解除
8. **按钮反馈**：所有输入（触摸/点击/键盘）都触发 pressed 动画
9. **CSS 选择器**：交互状态用 `:active, .pressed` 双选择器
10. **Git 提交**：中文提交信息，`fix:` / `feat:` 前缀

---

## 十二、迁移到微信小游戏指南

### 核心障碍
1. **DOM 依赖**：70% UI 是 HTML+CSS，微信小游戏没有 DOM
2. **Web Audio 合成**：小游戏不支持 Web Audio API

### 推荐路线
**路线A（最快）：web-view 嵌入**
- 小程序用 `<web-view src="线上URL">` 加载已部署的 H5
- 代码零改动，半天搭壳
- 限制：不能用微信原生 API

**路线B（原生体验）：UI 全改 Phaser 原生渲染**
- 计分板/计时器/充能条 → Phaser Text + Graphics
- 按钮/转盘/特写卡 → Phaser Container + Image
- 音效 → 预生成 wav/mp3 文件
- 工作量：3-5 天

---

## 十三、给 Agent 的工作提示

1. **修改前先读文件**：用 Read 工具获取最新内容，避免编辑失败
2. **改完编译检查**：`npx tsc --noEmit` 确保零错误
3. **改完推送**：`git add -A; git commit; git push`
4. **改 JSON 即调参**：平衡性/概率/事件/音效全在 data/ 下
5. **不要在 Core 层引入 Phaser**：保持分层纯净
6. **UI 改动**：match-screen.html 包含 HTML + CSS（style 标签内），注意 CSS 选择器唯一性
7. **新增稀有事件**：在 rare-events.json 加配置 + commentary.json 加文案 + sound-presets.json 加音效
8. **新增音效**：在 sound-presets.json 加预设，用 square 波 + C大调琶音保持任天堂风格
9. **性能敏感**：观众席用整体动画（1个动画驱动整行），不要每个观众独立动画
10. **响应式**：4个断点（768/480/360），超小屏智能缩小不隐藏
