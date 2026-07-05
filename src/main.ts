import Phaser from 'phaser';
import './ui/theme.css';
import { uiOverlay } from './ui/UIOverlayManager';
import { BootScene } from './scenes/BootScene';
import { StartScene } from './scenes/StartScene';
import { MatchScene } from './scenes/MatchScene';
import { SettlementScene } from './scenes/SettlementScene';

// 游戏配置 - 960x540 保持16:9，像素风清晰
const GAME_WIDTH = 960;
const GAME_HEIGHT = 540;

const config: Phaser.Types.Core.GameConfig = {
  type: Phaser.AUTO,
  parent: 'game-root',
  width: GAME_WIDTH,
  height: GAME_HEIGHT,
  backgroundColor: '#0a0e17',
  pixelArt: true,
  fps: {
    target: 30,
    forceSetTimeOut: false,
  },
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
  render: {
    antialias: false,
    roundPixels: true,
    powerPreference: 'high-performance',
  },
  physics: {
    default: 'arcade',
    arcade: { gravity: { x: 0, y: 0 }, debug: false },
  },
  scene: [BootScene, StartScene, MatchScene, SettlementScene],
};

const game = new Phaser.Game(config);

// 初始化 HTML overlay（承载所有 HUD）
const gameRoot = document.getElementById('game-root');
if (gameRoot) {
  uiOverlay.init(gameRoot);
}

// 监听 resize，同步 overlay 尺寸 + 移动端横屏提示
function handleResize(): void {
  const w = window.innerWidth;
  const h = window.innerHeight;
  uiOverlay.resize(w, h);

  // 移动端竖屏提示（宽 < 高 且为触屏设备）
  const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  if (isTouch && w < h) {
    uiOverlay.showOrientationHint();
  } else {
    uiOverlay.hideOrientationHint();
  }
}

window.addEventListener('resize', handleResize);
window.addEventListener('orientationchange', () => setTimeout(handleResize, 100));
handleResize();

export { game };
