// ============================================================
// UIOverlayManager - HTML Overlay 管理器 + 通信桥
// 职责：
//   1. 管理 HTML overlay 的创建/显示/隐藏
//   2. 暴露 API 供 Phaser 场景调用
//   3. 接收 HTML 按钮点击事件，转发给 Phaser 场景
// 实现：纯原生 DOM + EventTarget，不引入第三方库
// ============================================================

// 用 ?raw 导入 HTML 片段（Vite 原生支持，vite/client 已声明类型）
import startScreenHtml from './screens/start-screen.html?raw';
import matchScreenHtml from './screens/match-screen.html?raw';
import settlementScreenHtml from './screens/settlement-screen.html?raw';

export type ScreenName = 'start' | 'match' | 'settlement';

/** 比赛状态快照（推送给 HTML） */
export interface MatchStateSnapshot {
  scoreHome: number;
  scoreAway: number;
  remainSec: number;
  possession: 'home' | 'away' | 'loose';
  chargeHome: number; // 0-100
  chargeAway: number; // 0-100
  tendency: string;
  zoneLabel: string;
  comboA: number;
  comboB: number;
  opponentStyleLabel: string;
}

/** 特写覆盖层数据 */
export interface CloseUpData {
  imageUrl: string;
  label: string;      // SLOW-MO / 高光
  rarityLabel: string; // 史诗 / 传说
  eventText: string;   // 倒钩射门!
  resultText: string;  // 结果判定中... / 进球! / 扑救!
}

/** 连锁事件项 */
export interface ChainItem {
  icon: string;        // ✓ / ✱ / ▶
  text: string;        // 射门! / 门柱! / 补射!
  state: 'completed' | 'critical' | 'current';
}

/** 稀有事件覆盖层数据 */
export interface RarityData {
  label: string;    // 史诗事件 / 传说事件
  name: string;     // 门柱·门柱·补射
  subtitle: string; // 三重混乱
  rarity: 'rare' | 'epic' | 'legendary';
}

type EventHandler = (data?: any) => void;

export class UIOverlayManager {
  private overlay: HTMLElement | null = null;
  private currentScreen: ScreenName | null = null;
  private handlers: Map<string, Set<EventHandler>> = new Map();
  private boundClickHandler: (e: MouseEvent) => void;
  private boundTouchHandler: (e: TouchEvent) => void;
  private hideTimers: number[] = [];

  // DOM 引用缓存（loadScreen 时填充，避免每帧 querySelector）
  private _cache: {
    scoreHome?: HTMLElement;
    scoreAway?: HTMLElement;
    timer?: HTMLElement;
    timerContainer?: HTMLElement;
    chargeHomeFill?: HTMLElement;
    chargeHomePercent?: HTMLElement;
    chargeAwayFill?: HTMLElement;
    chargeAwayPercent?: HTMLElement;
    possessionHome?: HTMLElement;
    possessionAway?: HTMLElement;
    tendencyText?: HTMLElement;
    tendencyIndicator?: HTMLElement;
    comboA?: HTMLElement;
    comboB?: HTMLElement;
    opponentStyle?: HTMLElement;
  } = {};

  // 上次值缓存（脏检查，避免无变化的帧重复写 DOM）
  private _lastScoreHome = -1;
  private _lastScoreAway = -1;
  private _lastChargeHome = -1;
  private _lastChargeAway = -1;
  private _lastPossession = '';
  private _lastTendency = '';
  private _lastComboA = -1;
  private _lastComboB = -1;
  private _lastOpponentStyle = '';
  private _lastRemainSec = -1;

  // 触摸去重时间戳（避免移动端 touchstart + 合成 click 双触发）
  private _lastTouchTime = 0;

  private static screens: Record<ScreenName, string> = {
    start: startScreenHtml,
    match: matchScreenHtml,
    settlement: settlementScreenHtml,
  };

  constructor() {
    this.boundClickHandler = this.handleClick.bind(this);
    this.boundTouchHandler = this.handleTouch.bind(this);
  }

  /** 初始化 overlay 容器（在游戏启动时调用） */
  init(parent: HTMLElement): void {
    // 创建 overlay 容器
    this.overlay = document.createElement('div');
    this.overlay.id = 'ui-overlay';
    parent.appendChild(this.overlay);

    // 事件委托：监听所有点击
    this.overlay.addEventListener('click', this.boundClickHandler);
    this.overlay.addEventListener('touchstart', this.boundTouchHandler, { passive: true });
  }

  /** 加载屏幕 */
  loadScreen(name: ScreenName): void {
    if (!this.overlay) return;

    // 清理旧内容
    this.clearTimers();
    this.overlay.innerHTML = '';
    this.currentScreen = name;

    // 注入新屏幕 HTML（包含 <style> + 主体）
    this.overlay.innerHTML = UIOverlayManager.screens[name];

    // 缓存比赛页 DOM 引用（避免每帧 querySelector 15+ 次）
    if (name === 'match') {
      this._cache.scoreHome = this.overlay.querySelector('.home-score') as HTMLElement | null ?? undefined;
      this._cache.scoreAway = this.overlay.querySelector('.away-score') as HTMLElement | null ?? undefined;
      this._cache.timer = this.overlay.querySelector('.scoreboard-timer span') as HTMLElement | null ?? undefined;
      this._cache.timerContainer = this.overlay.querySelector('.scoreboard-timer') as HTMLElement | null ?? undefined;
      this._cache.chargeHomeFill = this.overlay.querySelector('.action-bar-fill') as HTMLElement | null ?? undefined;
      this._cache.chargeHomePercent = this.overlay.querySelector('.action-bar-percent') as HTMLElement | null ?? undefined;
      this._cache.chargeAwayFill = this.overlay.querySelector('.opponent-bar-fill') as HTMLElement | null ?? undefined;
      this._cache.chargeAwayPercent = this.overlay.querySelector('.opponent-bar-percent') as HTMLElement | null ?? undefined;
      this._cache.possessionHome = this.overlay.querySelector('.scoreboard-team.home') as HTMLElement | null ?? undefined;
      this._cache.possessionAway = this.overlay.querySelector('.scoreboard-team.away') as HTMLElement | null ?? undefined;
      this._cache.tendencyText = this.overlay.querySelector('.tendency-indicator span') as HTMLElement | null ?? undefined;
      this._cache.tendencyIndicator = this.overlay.querySelector('.tendency-indicator') as HTMLElement | null ?? undefined;
      this._cache.comboA = this.overlay.querySelector('.arcade-btn-a .combo-badge') as HTMLElement | null ?? undefined;
      this._cache.comboB = this.overlay.querySelector('.arcade-btn-b .combo-badge') as HTMLElement | null ?? undefined;
      this._cache.opponentStyle = this.overlay.querySelector('.opponent-style span') as HTMLElement | null ?? undefined;

      // 重置脏检查状态（新屏幕加载时强制下次 update 全量刷新）
      this._lastScoreHome = -1;
      this._lastScoreAway = -1;
      this._lastRemainSec = -1;
      this._lastChargeHome = -1;
      this._lastChargeAway = -1;
      this._lastPossession = '';
      this._lastTendency = '';
      this._lastComboA = -1;
      this._lastComboB = -1;
      this._lastOpponentStyle = '';
    } else {
      // 非比赛页清空缓存（避免持有已移除的 DOM 引用）
      this._cache = {};
    }

    // 触发屏幕加载完成事件
    this.emit('screenLoaded', name);
  }

  /** 获取当前屏幕名 */
  getCurrentScreen(): ScreenName | null {
    return this.currentScreen;
  }

  /** 销毁 overlay */
  destroy(): void {
    this.clearTimers();
    this.handlers.clear();
    if (this.overlay) {
      this.overlay.removeEventListener('click', this.boundClickHandler);
      this.overlay.removeEventListener('touchstart', this.boundTouchHandler);
      this.overlay.remove();
      this.overlay = null;
    }
    this._cache = {};
  }

  // ==================== 事件系统 ====================

  /** 注册事件 */
  on(event: string, handler: EventHandler): void {
    if (!this.handlers.has(event)) {
      this.handlers.set(event, new Set());
    }
    this.handlers.get(event)!.add(handler);
  }

  /** 注销事件 */
  off(event: string, handler: EventHandler): void {
    this.handlers.get(event)?.delete(handler);
  }

  /** 触发事件 */
  private emit(event: string, data?: any): void {
    this.handlers.get(event)?.forEach((h) => {
      try {
        h(data);
      } catch (err) {
        console.error(`[UIOverlayManager] 事件处理器出错: ${event}`, err);
      }
    });
  }

  /** 点击事件委托 */
  private handleClick(e: MouseEvent): void {
    // 若刚刚有 touchstart 触发，忽略浏览器合成的 click 事件（避免移动端双触发）
    if (Date.now() - this._lastTouchTime < 300) return;

    const target = e.target as HTMLElement;
    const actionable = target.closest('[data-dom-id]') as HTMLElement | null;
    if (!actionable) return;

    const domId = actionable.getAttribute('data-dom-id');
    if (!domId) return;

    // 桌面端点击反馈
    actionable.classList.add('pressed');
    setTimeout(() => actionable.classList.remove('pressed'), 120);

    this.emit('click:' + domId, { domId, originalEvent: e, element: actionable });
  }

  /** 触摸事件委托（避免移动端 300ms 延迟） */
  private handleTouch(e: TouchEvent): void {
    // 记录触摸时间戳，供 handleClick 去重合成 click
    this._lastTouchTime = Date.now();

    const touch = e.touches[0];
    if (!touch) return;
    const target = document.elementFromPoint(touch.clientX, touch.clientY) as HTMLElement | null;
    if (!target) return;
    const actionable = target.closest('[data-dom-id]') as HTMLElement | null;
    if (!actionable) return;

    const domId = actionable.getAttribute('data-dom-id');
    if (!domId) return;

    // 触摸反馈：按下下沉效果
    actionable.classList.add('pressed');
    setTimeout(() => actionable.classList.remove('pressed'), 120);

    this.emit('click:' + domId, { domId, originalEvent: e, element: actionable });
  }

  /** 获取 DOM 元素 */
  getElement(selector: string): HTMLElement | null {
    return (
      (this.overlay?.querySelector(`[data-dom-id="${selector}"]`) as HTMLElement | null) ||
      (this.overlay?.querySelector('#' + selector) as HTMLElement | null) ||
      (this.overlay?.querySelector(selector) as HTMLElement | null)
    );
  }

  /** 查询多个元素 */
  querySelectorAll(selector: string): NodeListOf<HTMLElement> {
    return this.overlay?.querySelectorAll(selector) || ([] as unknown as NodeListOf<HTMLElement>);
  }

  // ==================== 开始页 API ====================

  /** 设置开始页状态 */
  setStartScreenToggles(soundOn: boolean, vibrationOn: boolean): void {
    const soundPill = this.getElement('toggle-sound');
    const vibrationPill = this.getElement('toggle-vibration');
    if (soundPill) {
      soundPill.classList.toggle('off', !soundOn);
      const span = soundPill.querySelector('span:last-child');
      if (span) span.textContent = `音效 ${soundOn ? 'ON' : 'OFF'}`;
    }
    if (vibrationPill) {
      vibrationPill.classList.toggle('off', !vibrationOn);
      const span = vibrationPill.querySelector('span:last-child');
      if (span) span.textContent = `震动 ${vibrationOn ? 'ON' : 'OFF'}`;
    }
  }

  // ==================== 比赛页 API ====================

  /** 推送比赛状态快照到 HTML */
  updateMatch(state: MatchStateSnapshot): void {
    this.updateScore(state.scoreHome, state.scoreAway);
    this.updateTime(state.remainSec);
    this.updateCharge(state.chargeHome, state.chargeAway);
    this.updatePossession(state.possession);
    this.updateTendency(state.tendency);
    this.updateZone(state.zoneLabel);
    this.updateCombo(state.comboA, state.comboB);
    this.updateOpponentStyle(state.opponentStyleLabel);
  }

  /** 更新比分 */
  updateScore(home: number, away: number): void {
    // 脏检查：比分未变直接返回，避免每帧 reflow（offsetWidth 强制布局）
    if (this._lastScoreHome === home && this._lastScoreAway === away) return;
    this._lastScoreHome = home;
    this._lastScoreAway = away;

    const homeEl = this._cache.scoreHome;
    const awayEl = this._cache.scoreAway;
    if (homeEl) {
      homeEl.textContent = String(home);
      homeEl.classList.remove('score-pop');
      void homeEl.offsetWidth;
      homeEl.classList.add('score-pop');
    }
    if (awayEl) {
      awayEl.textContent = String(away);
      awayEl.classList.remove('score-pop');
      void awayEl.offsetWidth;
      awayEl.classList.add('score-pop');
    }
  }

  /** 更新计时器（2位小数精度） */
  updateTime(remainSec: number): void {
    // 脏检查：四舍五入到 0.1 秒精度，减少 DOM 更新频率
    const roundedSec = Math.round(remainSec * 10) / 10;
    if (this._lastRemainSec === roundedSec) return;
    this._lastRemainSec = roundedSec;

    const timerEl = this._cache.timer;
    if (timerEl) {
      const totalSec = Math.max(0, remainSec);
      const min = Math.floor(totalSec / 60);
      const sec = Math.floor(totalSec % 60);
      const centi = Math.floor((totalSec % 1) * 100);
      timerEl.textContent = `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}.${String(centi).padStart(2, '0')}`;
    }

    // 末段时间特写：添加 urgent 类
    const timerContainer = this._cache.timerContainer;
    if (timerContainer) {
      const isUrgent = remainSec <= 30 && remainSec > 0;
      timerContainer.classList.toggle('urgent', isUrgent);
    }
  }

  /** 更新行动条（垂直条，用 height） */
  updateCharge(home: number, away: number): void {
    // 脏检查：蓄力值未变直接返回
    if (this._lastChargeHome === home && this._lastChargeAway === away) return;
    this._lastChargeHome = home;
    this._lastChargeAway = away;

    const homeFill = this._cache.chargeHomeFill;
    const homePercent = this._cache.chargeHomePercent;
    const awayFill = this._cache.chargeAwayFill;
    const awayPercent = this._cache.chargeAwayPercent;

    if (homeFill) {
      homeFill.style.height = `${Math.min(100, Math.max(0, home))}%`;
      // 蓄满时加 full class
      homeFill.classList.toggle('full', home >= 100);
      const track = homeFill.parentElement;
      track?.classList.toggle('full', home >= 100);
    }
    if (homePercent) homePercent.textContent = `${Math.floor(home)}%`;
    if (awayFill) awayFill.style.height = `${Math.min(100, Math.max(0, away))}%`;
    if (awayPercent) awayPercent.textContent = `${Math.floor(away)}%`;
  }

  /** 更新控球权 */
  updatePossession(possession: 'home' | 'away' | 'loose'): void {
    // 脏检查：控球权未变直接返回
    if (this._lastPossession === possession) return;
    this._lastPossession = possession;

    // 比分牌高亮
    const homeTeam = this._cache.possessionHome;
    const awayTeam = this._cache.possessionAway;
    homeTeam?.classList.toggle('has-possession', possession === 'home');
    awayTeam?.classList.toggle('has-possession', possession === 'away');
  }

  /** 更新倾向 */
  updateTendency(tendency: string): void {
    // 脏检查：倾向未变直接返回
    if (this._lastTendency === tendency) return;
    this._lastTendency = tendency;

    const tendencyEl = this._cache.tendencyText;
    if (!tendencyEl) return;
    const labels: Record<string, string> = {
      rush: '冲击偏向',
      organize: '组织偏向',
      balanced: '均衡',
      alternating: '交替节奏',
    };
    tendencyEl.textContent = labels[tendency] || tendency;
    const indicator = this._cache.tendencyIndicator;
    indicator?.classList.toggle('tendency-rush', tendency === 'rush');
    indicator?.classList.toggle('tendency-organize', tendency === 'organize');
  }

  /** 更新区域 */
  updateZone(label: string): void {
    // 可选：在球场上方显示区域
  }

  /** 更新连击数 */
  updateCombo(comboA: number, comboB: number): void {
    // 脏检查：连击数未变直接返回
    if (this._lastComboA === comboA && this._lastComboB === comboB) return;
    this._lastComboA = comboA;
    this._lastComboB = comboB;

    const badgeA = this._cache.comboA;
    const badgeB = this._cache.comboB;
    if (badgeA) badgeA.textContent = `x${comboA}`;
    if (badgeB) badgeB.textContent = `x${comboB}`;
  }

  /** 更新对手风格 */
  updateOpponentStyle(label: string): void {
    // 脏检查：对手风格未变直接返回
    if (this._lastOpponentStyle === label) return;
    this._lastOpponentStyle = label;

    const styleEl = this._cache.opponentStyle;
    if (styleEl) styleEl.textContent = label;
  }

  /** 显示解说文案 */
  showCommentary(text: string, tone: string): void {
    const commentaryEl = this.overlay?.querySelector('#commentary .commentary-text') as HTMLElement | null;
    if (!commentaryEl) return;

    commentaryEl.textContent = text;
    // 清除旧的 tone class
    commentaryEl.className = 'commentary-text';
    // 添加新 tone class
    if (tone) commentaryEl.classList.add(tone);

    // 重置入场动画（强制 reflow）
    commentaryEl.classList.remove('fade-in');
    void commentaryEl.offsetWidth;
    commentaryEl.classList.add('fade-in');
  }

  /** 显示技能弹窗 */
  showSkillPopup(skillName: string): void {
    const popup = this.overlay?.querySelector('#skill-popup') as HTMLElement | null;
    const nameEl = popup?.querySelector('.skill-popup-name');
    if (!popup || !nameEl) return;

    nameEl.textContent = skillName;
    popup.classList.add('active');
    popup.classList.remove('hidden');

    // 2 秒后自动隐藏
    const timer = window.setTimeout(() => {
      popup.classList.remove('active');
      popup.classList.add('hidden');
    }, 2000);
    this.hideTimers.push(timer);
  }

  /** 显示比赛开始操作提示 */
  showMatchStartHint(): void {
    const hint = this.overlay?.querySelector('#match-start-hint') as HTMLElement | null;
    if (!hint) return;
    hint.classList.remove('hidden');

    // 3 秒后自动隐藏
    const timer = window.setTimeout(() => {
      hint.classList.add('hidden');
    }, 3000);
    this.hideTimers.push(timer);
  }

  /** 隐藏比赛开始提示 */
  hideMatchStartHint(): void {
    const hint = this.overlay?.querySelector('#match-start-hint') as HTMLElement | null;
    if (hint) hint.classList.add('hidden');
  }

  // ==================== 行动条 burst + 候选闪现 ====================

  /** 显示行动条蓄满 burst */
  showActionBarBurst(): void {
    const burst = this.overlay?.querySelector('.action-bar-burst') as HTMLElement | null;
    if (!burst) return;
    burst.classList.add('active');
    const timer = window.setTimeout(() => {
      burst.classList.remove('active');
    }, 1000);
    this.hideTimers.push(timer);
  }

  /**
   * 显示候选事件转盘（攻防分离）
   * @param candidates 候选项文字数组
   * @param selectedIndex 选中项索引（-1 = 不旋转）
   * @param mode 'attack' = 进攻转盘, 'defense' = 防守转盘
   */
  showCandidateRoulette(candidates: string[], selectedIndex: number = -1, mode: 'attack' | 'defense' = 'attack'): void {
    const className = mode === 'defense' ? 'roulette-defense' : 'roulette-attack';
    const roulette = this.overlay?.querySelector(`.candidate-roulette.${className}`) as HTMLElement | null;
    const wheel = roulette?.querySelector('.roulette-wheel') as HTMLElement | null;
    if (!roulette || !wheel) return;

    // 填充候选文字
    const sectors = roulette.querySelectorAll('.roulette-sector');
    sectors.forEach((sector, i) => {
      if (candidates[i]) sector.textContent = candidates[i];
    });

    roulette.classList.remove('hidden');

    // 计算停止角度：旋转 3 圈 + 停在选中项
    if (selectedIndex >= 0 && candidates.length > 0) {
      const sectorAngle = 360 / candidates.length;
      const stopAngle = 360 * 3 - (selectedIndex * sectorAngle + sectorAngle / 2);

      // 重置变换（强制 reflow）
      wheel.style.transition = 'none';
      wheel.style.transform = 'rotate(0deg)';
      void wheel.offsetWidth;
      // 启动旋转
      wheel.style.transition = 'transform 1.2s cubic-bezier(0.17, 0.67, 0.12, 0.99)';
      wheel.style.transform = `rotate(${stopAngle}deg)`;
    }

    // 1.8 秒后隐藏（转盘旋转 1.2s + 停留 0.6s）
    const timer = window.setTimeout(() => {
      roulette.classList.add('hidden');
      wheel.style.transition = 'none';
      wheel.style.transform = 'rotate(0deg)';
    }, 1800);
    this.hideTimers.push(timer);
  }

  // ==================== 特写覆盖层 ====================

  /** 显示特写覆盖层 */
  showCloseUp(data: CloseUpData, onComplete?: () => void): void {
    const overlay = this.overlay?.querySelector('.close-up-overlay') as HTMLElement | null;
    const dimOverlay = this.overlay?.querySelector('.pitch-dim-overlay') as HTMLElement | null;

    // 安全回调：无论 overlay 是否存在，都保证 onComplete 被调用
    const safeComplete = () => onComplete?.();

    if (!overlay) {
      // overlay 不存在，延迟 500ms 后回调，避免阻塞事件链
      const timer = window.setTimeout(safeComplete, 500);
      this.hideTimers.push(timer);
      return;
    }

    // 填充数据
    const img = overlay.querySelector('.close-up-image') as HTMLImageElement | null;
    const labelEl = overlay.querySelector('.close-up-label');
    const rarityEl = overlay.querySelector('.close-up-rarity');
    const eventTextEl = overlay.querySelector('.close-up-event-text');
    const resultTextEl = overlay.querySelector('.close-up-result');

    if (img) img.src = data.imageUrl;
    if (labelEl) labelEl.textContent = data.label;
    if (rarityEl) {
      rarityEl.textContent = data.rarityLabel;
      // 设置稀有度颜色
      rarityEl.className = `close-up-rarity rarity-${data.rarityLabel}`;
    }
    if (eventTextEl) eventTextEl.textContent = data.eventText;
    if (resultTextEl) {
      resultTextEl.textContent = data.resultText;
      resultTextEl.className = 'close-up-result';
      // 进球/成功 → success 样式（金色爆炸）
      if (data.resultText.includes('进球') || data.resultText.includes('绝杀') || data.resultText.includes('成功')) {
        resultTextEl.classList.add('success');
      } else if (data.resultText.includes('扑救') || data.resultText.includes('失败') || data.resultText.includes('偏出') || data.resultText.includes('中柱')) {
        resultTextEl.classList.add('fail');
      }
    }

    // 根据稀有度给边框加 class
    const frame = overlay.querySelector('.close-up-frame');
    if (frame) {
      frame.className = 'close-up-frame';
      const rarityLower = data.rarityLabel.toLowerCase();
      if (rarityLower.includes('传说') || rarityLower.includes('legendary')) {
        frame.classList.add('rare-legendary');
      } else if (rarityLower.includes('史诗') || rarityLower.includes('epic')) {
        frame.classList.add('rare-epic');
      } else if (rarityLower.includes('稀有') || rarityLower.includes('rare')) {
        frame.classList.add('rare-rare');
      }
    }

    // 显示
    overlay.classList.add('active');
    overlay.classList.remove('hidden');
    dimOverlay?.classList.add('active');
    dimOverlay?.classList.remove('hidden');

    // 2 秒后隐藏
    const timer = window.setTimeout(() => {
      overlay.classList.remove('active');
      overlay.classList.add('hidden');
      dimOverlay?.classList.remove('active');
      dimOverlay?.classList.add('hidden');
      safeComplete();
    }, 2000);
    this.hideTimers.push(timer);
  }

  /** 更新特写结果文字 */
  updateCloseUpResult(resultText: string, isSuccess: boolean): void {
    const resultEl = this.overlay?.querySelector('.close-up-result');
    if (resultEl) {
      resultEl.textContent = resultText;
      resultEl.classList.toggle('success', isSuccess);
      resultEl.classList.toggle('fail', !isSuccess);
    }
  }

  /** 隐藏特写覆盖层 */
  hideCloseUp(): void {
    const overlay = this.overlay?.querySelector('.close-up-overlay') as HTMLElement | null;
    const dimOverlay = this.overlay?.querySelector('.pitch-dim-overlay') as HTMLElement | null;
    if (overlay) overlay.classList.add('hidden');
    if (dimOverlay) dimOverlay.classList.add('hidden');
  }

  /** 隐藏稀有事件覆盖层 */
  hideRarityOverlay(): void {
    const overlay = this.overlay?.querySelector('#rarity-overlay') as HTMLElement | null;
    if (overlay) overlay.classList.add('hidden');
  }

  // ==================== 连锁事件面板 ====================

  /** 显示/更新连锁事件面板 */
  showChainPanel(counter: number, items: ChainItem[]): void {
    const panel = this.overlay?.querySelector('.chain-event-panel') as HTMLElement | null;
    const counterEl = panel?.querySelector('.chain-counter');
    const itemsEl = panel?.querySelector('.chain-items');
    if (!panel || !itemsEl) return;

    panel.classList.add('active');
    panel.classList.remove('hidden');

    if (counterEl) counterEl.textContent = `连锁 x${counter}`;

    // 渲染连锁项
    itemsEl.innerHTML = '';
    items.forEach((item) => {
      const itemEl = document.createElement('div');
      itemEl.className = `chain-item ${item.state}`;
      itemEl.innerHTML = `
        <span class="chain-item-icon">${item.icon}</span>
        <span class="chain-item-text">${item.text}</span>
        ${item.state === 'current' ? '<span class="chain-current-badge">当前</span>' : ''}
      `;
      itemsEl.appendChild(itemEl);
    });

    // 混乱升级 badge（连锁 >= 3 时显示）
    const chaosBadge = panel.querySelector('.chain-chaos-badge');
    if (chaosBadge) {
      chaosBadge.classList.toggle('active', counter >= 3);
    }
  }

  /** 隐藏连锁事件面板 */
  hideChainPanel(): void {
    const panel = this.overlay?.querySelector('.chain-event-panel');
    panel?.classList.remove('active');
    panel?.classList.add('hidden');
  }

  // ==================== 稀有事件全屏覆盖层 ====================

  /** 显示稀有事件全屏覆盖层 */
  showRarityOverlay(data: RarityData, onComplete?: () => void): void {
    const overlay = this.overlay?.querySelector('#rarity-overlay') as HTMLElement | null;

    // 安全回调
    const safeComplete = () => onComplete?.();

    if (!overlay) {
      const timer = window.setTimeout(safeComplete, 500);
      this.hideTimers.push(timer);
      return;
    }

    const labelEl = overlay.querySelector('.rarity-event-label');
    const nameEl = overlay.querySelector('.rarity-event-name');
    const subtitleEl = overlay.querySelector('.rarity-event-subtitle');

    if (labelEl) labelEl.textContent = data.label;
    if (nameEl) nameEl.textContent = data.name;
    if (subtitleEl) subtitleEl.textContent = data.subtitle;

    // 设置稀有度 class
    overlay.className = `rarity-${data.rarity}`;
    overlay.classList.add('active');
    overlay.classList.remove('hidden');

    // 逐字显现效果
    if (nameEl) {
      nameEl.classList.remove('text-reveal');
      void (nameEl as HTMLElement).offsetWidth;
      nameEl.classList.add('text-reveal');
    }

    // 2 秒后隐藏
    const timer = window.setTimeout(() => {
      overlay.classList.remove('active');
      overlay.classList.add('hidden');
      safeComplete();
    }, 2000);
    this.hideTimers.push(timer);
  }

  // ==================== 结算页 API ====================

  /** 填充结算页数据 */
  updateSettlement(data: {
    result: 'win' | 'lose' | 'draw';
    scoreHome: number;
    scoreAway: number;
    title: string;
    stats: { label: string; home: string | number; away?: string | number; isSingle?: boolean }[];
    highlightImage: string;
    highlightDesc: string;
    rarityLabel?: string;
    mvpName?: string;
    mvpNumber?: string;
    mvpTrait?: string;
    raritySummary?: { rarity: string; count: number }[];
  }): void {
    if (!this.overlay) return;

    // 1. 结果徽章
    const resultBadge = this.overlay.querySelector('.result-badge');
    const resultDetail = this.overlay.querySelector('.result-detail');
    if (resultBadge) {
      resultBadge.textContent = data.result === 'win' ? '胜利!' : data.result === 'lose' ? '失败...' : '平局';
    }
    if (resultDetail) {
      resultDetail.textContent = data.result === 'win' ? 'HOME WIN' : data.result === 'lose' ? 'HOME LOSE' : 'DRAW';
    }

    // 2. 比分（胜方加 winner class）
    const scoreValues = this.overlay.querySelectorAll('.score-value');
    if (scoreValues.length >= 2) {
      (scoreValues[0] as HTMLElement).textContent = String(data.scoreHome);
      (scoreValues[1] as HTMLElement).textContent = String(data.scoreAway);
      scoreValues[0].classList.toggle('winner', data.result === 'win');
      scoreValues[1].classList.toggle('winner', data.result === 'lose');
    }

    // 3. 称号
    const awardTitle = this.overlay.querySelector('.award-title');
    if (awardTitle) awardTitle.textContent = data.title;

    // 4. 高光卡图片和描述
    const highlightImg = this.overlay.querySelector('.highlight-card img') as HTMLImageElement | null;
    if (highlightImg) highlightImg.src = data.highlightImage;
    const highlightDesc = this.overlay.querySelector('.highlight-desc');
    if (highlightDesc) highlightDesc.textContent = data.highlightDesc;
    const rarityBadge = this.overlay.querySelector('.rarity-badge');
    if (rarityBadge && data.rarityLabel) {
      rarityBadge.textContent = this.getRarityLabel(data.rarityLabel);
    }

    // 5. 统计数据
    const statsGrid = this.overlay.querySelector('.stats-grid');
    if (statsGrid) {
      // 保留表头行（前3个 span），清空其余子元素
      const headers = statsGrid.querySelectorAll('span:first-child, span:nth-child(2), span:nth-child(3)');
      statsGrid.innerHTML = '';
      // 重新添加表头
      const headerHome = document.createElement('span');
      headerHome.className = 'stat-home';
      headerHome.style.borderBottom = '1px solid var(--border-subtle)';
      headerHome.style.paddingBottom = 'var(--space-1)';
      headerHome.textContent = '蓝电';
      const headerSep = document.createElement('span');
      headerSep.className = 'stat-sep';
      headerSep.style.borderBottom = '1px solid var(--border-subtle)';
      headerSep.style.paddingBottom = 'var(--space-1)';
      const headerAway = document.createElement('span');
      headerAway.className = 'stat-away';
      headerAway.style.borderBottom = '1px solid var(--border-subtle)';
      headerAway.style.paddingBottom = 'var(--space-1)';
      headerAway.textContent = '红焰';
      statsGrid.appendChild(headerHome);
      statsGrid.appendChild(headerSep);
      statsGrid.appendChild(headerAway);

      // 添加统计行
      data.stats.forEach((stat) => {
        if (stat.isSingle) {
          // 单值行（跨3列）
          const row = document.createElement('div');
          row.className = 'stat-single';
          row.innerHTML = `
          <span class="stat-single-label">${stat.label}</span>
          <span class="stat-single-value">${stat.home}</span>
        `;
          statsGrid.appendChild(row);
        } else {
          // 双值行
          const homeEl = document.createElement('span');
          homeEl.className = 'stat-home';
          homeEl.textContent = String(stat.home);
          const sepEl = document.createElement('span');
          sepEl.className = 'stat-sep';
          sepEl.textContent = stat.label;
          const awayEl = document.createElement('span');
          awayEl.className = 'stat-away';
          awayEl.textContent = String(stat.away ?? '');
          statsGrid.appendChild(homeEl);
          statsGrid.appendChild(sepEl);
          statsGrid.appendChild(awayEl);
        }
      });
    }

    // 6. MVP
    if (data.mvpName) {
      const mvpAvatar = this.overlay.querySelector('.mvp-avatar');
      const mvpName = this.overlay.querySelector('.mvp-name');
      const mvpTrait = this.overlay.querySelector('.mvp-trait');
      if (mvpAvatar && data.mvpNumber) mvpAvatar.textContent = data.mvpNumber;
      if (mvpName) mvpName.textContent = data.mvpName;
      if (mvpTrait && data.mvpTrait) mvpTrait.textContent = data.mvpTrait;
    }

    // 7. 稀有度统计
    if (data.raritySummary && data.raritySummary.length > 0) {
      const raritySummary = this.overlay.querySelector('.rarity-summary');
      if (raritySummary) {
        raritySummary.innerHTML = '';
        data.raritySummary.forEach((r) => {
          const pill = document.createElement('span');
          pill.className = 'rarity-pill';
          pill.innerHTML = `<span class="rarity-dot ${r.rarity}"></span> ${this.getRarityLabel(r.rarity)} x${r.count}`;
          raritySummary.appendChild(pill);
        });
      }
    }
  }

  /** 稀有度中文标签 */
  private getRarityLabel(rarity: string): string {
    const labels: Record<string, string> = {
      common: '普通', uncommon: '优秀', rare: '稀有',
      epic: '史诗', legendary: '传说',
    };
    return labels[rarity] ?? rarity;
  }

  // ==================== 工具方法 ====================

  /** 清理所有定时器 */
  private clearTimers(): void {
    this.hideTimers.forEach((t) => clearTimeout(t));
    this.hideTimers = [];
  }

  /** 同步 overlay 尺寸（resize 时调用） */
  resize(width: number, height: number): void {
    if (this.overlay) {
      this.overlay.style.width = `${width}px`;
      this.overlay.style.height = `${height}px`;
    }
  }

  /** 显示移动端旋转提示 */
  showOrientationHint(): void {
    let hint = document.getElementById('orientation-hint');
    if (!hint) {
      hint = document.createElement('div');
      hint.id = 'orientation-hint';
      hint.innerHTML = `
        <div style="text-align:center;font-family:var(--font-pixel-title);color:var(--brand-primary);font-size:20px;text-shadow:0 0 10px var(--brand-primary-glow);">
          请旋转设备
        </div>
        <div style="margin-top:16px;font-family:var(--font-pixel-body);color:var(--text-secondary);font-size:12px;">
          横屏体验更佳
        </div>
      `;
      hint.style.cssText = `
        position:fixed;top:0;left:0;width:100%;height:100%;
        background:var(--bg-deep);z-index:9999;
        display:flex;flex-direction:column;align-items:center;justify-content:center;
      `;
      document.body.appendChild(hint);
    }
    hint.style.display = 'flex';
  }

  /** 隐藏移动端旋转提示 */
  hideOrientationHint(): void {
    const hint = document.getElementById('orientation-hint');
    if (hint) hint.style.display = 'none';
  }
}

/** 单例实例 */
export const uiOverlay = new UIOverlayManager();
