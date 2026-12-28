import {
  ARENA_H,
  ARENA_W,
  WALL_PAD,
  buildStage,
  createAttractBricks,
  isBossStageNumber,
} from './levels';
import { getBestScore, qualifiesForLeaderboard } from './leaderboard';
import { sound } from './sound';
import {
  POWERUP_META,
  type ActivePowerUpHud,
  type Ball,
  type BossEntity,
  type Brick,
  type EnemyProjectile,
  type FloatingText,
  type GamePhase,
  type HudSnapshot,
  type LaserBolt,
  type Paddle,
  type Particle,
  type PowerUpCapsule,
  type PowerUpType,
  type Shockwave,
} from './types';

const MAX_PARTICLES = 360;
const MAX_BALLS = 12;
const COMBO_WINDOW = 2.6;
const PADDLE_BASE_W = 124;
const PADDLE_WIDE_W = 186;
const PADDLE_H = 16;
const PADDLE_Y = ARENA_H - 48;

interface StarPoint {
  x: number;
  y: number;
  size: number;
  speed: number;
  alpha: number;
}

export class PrismBreakerEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private onHud: (snapshot: HudSnapshot) => void;

  private rafId: number | null = null;
  private lastTime = 0;
  private dpr = 1;
  private viewW = 1;
  private viewH = 1;
  private scale = 1;
  private offsetX = 0;
  private offsetY = 0;

  private phase: GamePhase = 'TITLE';
  private stage = 1;
  private stageName = 'Prism Gate';
  private isBossStage = false;
  private score = 0;
  private bestScore = 0;
  private lives = 3;
  private combo = 0;
  private comboTimer = 0;
  private maxCombo = 0;
  private bossesDefeated = 0;
  private lastStageBonus = 0;
  private lastClearWasBoss = false;
  private newHighScore = false;
  private stageClearTimer = 0;
  private bossIntroTimer = 0;
  private bossDropTimer = 5.5;

  private ballBaseSpeed = 420;
  private shieldActive = false;
  private shieldPulse = 0;
  private laserTimer = 0;
  private wideTimer = 0;
  private pierceTimer = 0;

  private paddle: Paddle;
  private balls: Ball[] = [];
  private bricks: Brick[] = [];
  private boss: BossEntity | null = null;
  private lasers: LaserBolt[] = [];
  private enemyProjectiles: EnemyProjectile[] = [];
  private powerUps: PowerUpCapsule[] = [];
  private particles: Particle[] = [];
  private shockwaves: Shockwave[] = [];
  private floatingTexts: FloatingText[] = [];
  private stars: StarPoint[] = [];

  // Juice
  private hitstopTimer = 0;
  private shakeMag = 0;
  private shakeX = 0;
  private shakeY = 0;
  private shakeDirX = 0;
  private shakeDirY = 0;
  private flashAlpha = 0;
  private flashColor = '#ffffff';
  private bgTime = 0;
  private gridPulse = 0;

  // Input
  private heldLeft = false;
  private heldRight = false;
  private heldFire = false;
  private pointerActive = false;
  private pointerArenaX = ARENA_W / 2;
  private pointerDown = false;
  private attractAiTargetX = ARENA_W / 2;

  // HUD throttling
  private lastHudPush = 0;
  private hudDirty = true;

  // Bound listeners
  private handleResizeBound: () => void;
  private handleKeyDownBound: (e: KeyboardEvent) => void;
  private handleKeyUpBound: (e: KeyboardEvent) => void;
  private handleBlurBound: () => void;
  private handlePointerMoveBound: (e: PointerEvent) => void;
  private handlePointerDownBound: (e: PointerEvent) => void;
  private handlePointerUpBound: () => void;

  constructor(canvas: HTMLCanvasElement, onHud: (snapshot: HudSnapshot) => void) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) {
      throw new Error('Could not acquire 2D canvas context');
    }
    this.ctx = ctx;
    this.onHud = onHud;
    this.bestScore = getBestScore();

    this.paddle = this.createPaddle();
    this.particles = Array.from({ length: MAX_PARTICLES }, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      life: 0,
      maxLife: 1,
      size: 2,
      color: '#ffffff',
      kind: 'spark',
      rot: 0,
      vrot: 0,
    }));

    this.stars = Array.from({ length: 70 }, () => ({
      x: Math.random() * ARENA_W,
      y: Math.random() * ARENA_H,
      size: 0.9 + Math.random() * 1.8,
      speed: 8 + Math.random() * 24,
      alpha: 0.14 + Math.random() * 0.42,
    }));

    this.handleResizeBound = this.resize.bind(this);
    this.handleKeyDownBound = this.onKeyDown.bind(this);
    this.handleKeyUpBound = this.onKeyUp.bind(this);
    this.handleBlurBound = this.onBlur.bind(this);
    this.handlePointerMoveBound = this.onPointerMove.bind(this);
    this.handlePointerDownBound = this.onPointerDown.bind(this);
    this.handlePointerUpBound = this.onPointerUp.bind(this);

    this.setupAttractMode();
    this.attachEvents();
    this.resize();
    this.pushHud(true);
    this.startLoop();
  }

  private createPaddle(): Paddle {
    return {
      x: ARENA_W / 2,
      y: PADDLE_Y,
      w: PADDLE_BASE_W,
      baseW: PADDLE_BASE_W,
      targetW: PADDLE_BASE_W,
      h: PADDLE_H,
      vx: 0,
      lastX: ARENA_W / 2,
      squash: 0,
      hitFlash: 0,
      laserCooldown: 0,
      stunTimer: 0,
    };
  }

  private createBall(attached = true, offset = 0): Ball {
    return {
      x: this.paddle.x + offset,
      y: this.paddle.y - this.paddle.h / 2 - 10,
      vx: 0,
      vy: 0,
      r: 8.5,
      speed: this.ballBaseSpeed,
      attached,
      attachOffset: offset,
      pierce: this.pierceTimer > 0,
      trail: [],
      hitCooldown: 0,
      stuckTimer: 0,
    };
  }

  private setupAttractMode(): void {
    this.phase = 'TITLE';
    this.boss = null;
    this.isBossStage = false;
    this.lasers = [];
    this.enemyProjectiles = [];
    this.powerUps = [];
    this.shockwaves = [];
    this.floatingTexts = [];
    this.shieldActive = true;
    this.ballBaseSpeed = 460;
    this.bricks = createAttractBricks();
    this.paddle = this.createPaddle();
    this.balls = [];
    for (let i = 0; i < 2; i++) {
      const b = this.createBall(false, i === 0 ? -18 : 18);
      const ang = -Math.PI / 2 + (i === 0 ? -0.45 : 0.42);
      b.vx = Math.cos(ang) * this.ballBaseSpeed;
      b.vy = Math.sin(ang) * this.ballBaseSpeed;
      b.y = PADDLE_Y - 120 - i * 40;
      b.x = ARENA_W / 2 + (i === 0 ? -90 : 90);
      this.balls.push(b);
    }
    this.hudDirty = true;
  }

  // ---------- Public API for React Shell ----------

  public startNewGame(startStage = 1): void {
    sound.unlock();
    sound.playUiClick();
    this.score = 0;
    this.lives = 3;
    this.combo = 0;
    this.comboTimer = 0;
    this.maxCombo = 0;
    this.bossesDefeated = 0;
    this.lastStageBonus = 0;
    this.lastClearWasBoss = false;
    this.newHighScore = false;
    this.bestScore = getBestScore();
    this.stage = Math.max(1, startStage);
    this.loadStage(this.stage);
    this.phase = 'PLAYING';
    this.pushHud(true);
  }

  public togglePause(): void {
    if (this.phase === 'PLAYING') {
      this.phase = 'PAUSED';
      this.clearHeldInputs();
      sound.playUiClick();
      this.pushHud(true);
    } else if (this.phase === 'PAUSED') {
      this.phase = 'PLAYING';
      this.lastTime = performance.now();
      sound.playUiClick();
      this.pushHud(true);
    }
  }

  public returnToTitle(): void {
    sound.playUiClick();
    this.clearHeldInputs();
    this.bestScore = getBestScore();
    this.setupAttractMode();
    this.pushHud(true);
  }

  public advanceNextStage(): void {
    if (this.phase !== 'STAGE_CLEAR') return;
    sound.playUiClick();
    this.stage += 1;
    this.loadStage(this.stage);
    this.phase = 'PLAYING';
    this.pushHud(true);
  }

  public toggleMute(): boolean {
    const muted = sound.toggleMute();
    this.pushHud(true);
    return muted;
  }

  public refreshBestScore(): void {
    this.bestScore = getBestScore();
    this.pushHud(true);
  }

  public destroy(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    window.removeEventListener('resize', this.handleResizeBound);
    window.removeEventListener('keydown', this.handleKeyDownBound);
    window.removeEventListener('keyup', this.handleKeyUpBound);
    window.removeEventListener('blur', this.handleBlurBound);
    this.canvas.removeEventListener('pointermove', this.handlePointerMoveBound);
    this.canvas.removeEventListener('pointerdown', this.handlePointerDownBound);
    window.removeEventListener('pointerup', this.handlePointerUpBound);
  }

  private loadStage(stageNum: number): void {
    const def = buildStage(stageNum);
    this.stageName = def.name;
    this.isBossStage = def.isBoss;
    this.bricks = def.bricks;
    this.boss = def.boss;
    this.ballBaseSpeed = def.ballBaseSpeed;
    this.lasers = [];
    this.enemyProjectiles = [];
    this.powerUps = [];
    this.shockwaves = [];
    this.floatingTexts = [];
    this.laserTimer = 0;
    this.wideTimer = 0;
    this.pierceTimer = 0;
    this.shieldActive = false;
    this.combo = 0;
    this.comboTimer = 0;
    this.paddle = this.createPaddle();
    this.balls = [this.createBall(true, 0)];
    this.bossIntroTimer = def.isBoss ? 1.8 : 0;
    this.bossDropTimer = 5.0;
    this.gridPulse = 1.0;

    if (def.isBoss) {
      this.addFloatingText(ARENA_W / 2, ARENA_H / 2 - 40, `WARNING · ${def.name.toUpperCase()}`, '#FF2E93', 1.35);
      sound.playBossTelegraph();
    } else {
      this.addFloatingText(ARENA_W / 2, ARENA_H / 2 + 20, `STAGE ${stageNum}`, '#00F0FF', 1.25);
    }
    this.hudDirty = true;
  }

  // ---------- Events ----------

  private attachEvents(): void {
    window.addEventListener('resize', this.handleResizeBound);
    window.addEventListener('keydown', this.handleKeyDownBound, { passive: false });
    window.addEventListener('keyup', this.handleKeyUpBound);
    window.addEventListener('blur', this.handleBlurBound);
    this.canvas.addEventListener('pointermove', this.handlePointerMoveBound);
    this.canvas.addEventListener('pointerdown', this.handlePointerDownBound);
    window.addEventListener('pointerup', this.handlePointerUpBound);
  }

  private resize(): void {
    const parent = this.canvas.parentElement;
    const width = parent ? parent.clientWidth : window.innerWidth;
    const height = parent ? parent.clientHeight : window.innerHeight;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.viewW = Math.max(1, width);
    this.viewH = Math.max(1, height);
    this.canvas.width = Math.round(this.viewW * this.dpr);
    this.canvas.height = Math.round(this.viewH * this.dpr);
    this.canvas.style.width = `${this.viewW}px`;
    this.canvas.style.height = `${this.viewH}px`;

    // Fit arena cleanly with breathing room for top HUD
    const topSafe = 64;
    const sideSafe = 16;
    const bottomSafe = 14;
    const availW = Math.max(200, this.viewW - sideSafe * 2);
    const availH = Math.max(200, this.viewH - topSafe - bottomSafe);
    this.scale = Math.min(availW / ARENA_W, availH / ARENA_H);
    this.offsetX = Math.round((this.viewW - ARENA_W * this.scale) / 2);
    this.offsetY = Math.round(topSafe + (availH - ARENA_H * this.scale) / 2);
  }

  private clearHeldInputs(): void {
    this.heldLeft = false;
    this.heldRight = false;
    this.heldFire = false;
    this.pointerDown = false;
  }

  private onBlur(): void {
    this.clearHeldInputs();
  }

  private clientToArenaX(clientX: number): number {
    const rect = this.canvas.getBoundingClientRect();
    const x = (clientX - rect.left - this.offsetX) / this.scale;
    return Math.max(WALL_PAD, Math.min(ARENA_W - WALL_PAD, x));
  }

  private onPointerMove(e: PointerEvent): void {
    if (this.phase !== 'PLAYING') return;
    this.pointerActive = true;
    this.pointerArenaX = this.clientToArenaX(e.clientX);
  }

  private onPointerDown(e: PointerEvent): void {
    if (this.phase !== 'PLAYING') return;
    sound.unlock();
    this.pointerActive = true;
    this.pointerDown = true;
    this.pointerArenaX = this.clientToArenaX(e.clientX);
    this.triggerLaunchOrFire();
  }

  private onPointerUp(): void {
    this.pointerDown = false;
  }

  private onKeyDown(e: KeyboardEvent): void {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;

    if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
      e.preventDefault();
      this.heldLeft = true;
      this.pointerActive = false;
    } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
      e.preventDefault();
      this.heldRight = true;
      this.pointerActive = false;
    } else if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
      if (this.phase === 'PLAYING') {
        e.preventDefault();
        sound.unlock();
        if (!this.heldFire) {
          this.triggerLaunchOrFire();
        }
        this.heldFire = true;
      } else if (this.phase === 'STAGE_CLEAR' && !e.repeat) {
        e.preventDefault();
        this.advanceNextStage();
      }
    } else if (e.code === 'Escape' || e.code === 'KeyP') {
      if (this.phase === 'PLAYING' || this.phase === 'PAUSED') {
        e.preventDefault();
        this.togglePause();
      }
    } else if (e.code === 'KeyM' && !e.repeat) {
      this.toggleMute();
    } else if (e.code === 'Enter' && !e.repeat) {
      if (this.phase === 'STAGE_CLEAR') {
        e.preventDefault();
        this.advanceNextStage();
      }
    }
  }

  private onKeyUp(e: KeyboardEvent): void {
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') this.heldLeft = false;
    else if (e.code === 'ArrowRight' || e.code === 'KeyD') this.heldRight = false;
    else if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') this.heldFire = false;
  }

  private triggerLaunchOrFire(): void {
    let launched = false;
    for (const ball of this.balls) {
      if (ball.attached) {
        const aimRatio = (ball.x - ARENA_W / 2) / (ARENA_W / 2);
        const angle = -Math.PI / 2 + Math.max(-0.52, Math.min(0.52, aimRatio * 0.42 + (this.paddle.vx / 900) * 0.35));
        ball.attached = false;
        ball.vx = Math.cos(angle) * ball.speed;
        ball.vy = Math.sin(angle) * ball.speed;
        launched = true;
      }
    }
    if (launched) {
      sound.playLaunch();
      this.spawnShockwave(this.paddle.x, this.paddle.y - 12, 46, '#00F0FF', 2.5);
      this.hudDirty = true;
    } else if (this.laserTimer > 0 && this.paddle.laserCooldown <= 0) {
      this.fireLasers();
    }
  }

  private fireLasers(): void {
    if (this.paddle.stunTimer > 0) return;
    this.paddle.laserCooldown = 0.21;
    const offset = this.paddle.w * 0.39;
    const leftX = this.paddle.x - offset;
    const rightX = this.paddle.x + offset;
    const topY = this.paddle.y - this.paddle.h / 2 - 8;
    this.lasers.push(
      { x: leftX, y: topY, vy: -820, w: 5, h: 22, color: '#FFB800' },
      { x: rightX, y: topY, vy: -820, w: 5, h: 22, color: '#FFB800' }
    );
    this.paddle.squash = Math.max(this.paddle.squash, 0.28);
    this.addShake(2.2, 0, 1);
    this.spawnBurst(leftX, topY, '#FFB800', 4, 150, 'spark');
    this.spawnBurst(rightX, topY, '#FFB800', 4, 150, 'spark');
    sound.playLaser();
  }

  // ---------- Loop ----------

  private startLoop(): void {
    this.lastTime = performance.now();
    const tick = (now: number) => {
      const rawDt = (now - this.lastTime) / 1000;
      this.lastTime = now;
      const dt = Math.min(Math.max(rawDt, 0), 0.05);

      this.update(dt);
      this.render();

      if (this.hudDirty || now - this.lastHudPush > 90) {
        this.pushHud(false);
        this.lastHudPush = now;
        this.hudDirty = false;
      }

      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private update(dt: number): void {
    this.bgTime += dt;
    this.gridPulse = Math.max(0, this.gridPulse - dt * 1.4);
    this.flashAlpha = Math.max(0, this.flashAlpha - dt * 3.8);

    // Decay screen shake even during hitstop for crisp tactile feel
    if (this.shakeMag > 0.1) {
      this.shakeMag *= Math.pow(0.0018, dt);
      const jitterX = (Math.random() * 2 - 1) * this.shakeMag;
      const jitterY = (Math.random() * 2 - 1) * this.shakeMag;
      this.shakeX = jitterX + this.shakeDirX * this.shakeMag * 0.45;
      this.shakeY = jitterY + this.shakeDirY * this.shakeMag * 0.45;
    } else {
      this.shakeMag = 0;
      this.shakeX = 0;
      this.shakeY = 0;
      this.shakeDirX = 0;
      this.shakeDirY = 0;
    }

    // Drifting ambient stars
    for (const s of this.stars) {
      s.y += s.speed * dt;
      if (s.y > ARENA_H + 4) {
        s.y = -4;
        s.x = Math.random() * ARENA_W;
      }
    }

    if (this.phase === 'PAUSED' || this.phase === 'GAME_OVER') {
      this.updateParticles(dt * 0.35);
      this.updateShockwaves(dt * 0.5);
      return;
    }

    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= dt;
      this.updateParticles(dt * 0.18);
      this.updateShockwaves(dt * 0.35);
      return;
    }

    if (this.phase === 'STAGE_CLEAR') {
      this.stageClearTimer -= dt;
      this.updateParticles(dt);
      this.updateShockwaves(dt);
      this.updateFloatingTexts(dt);
      if (this.stageClearTimer <= 0) {
        this.stage += 1;
        this.loadStage(this.stage);
        this.phase = 'PLAYING';
        this.pushHud(true);
      }
      return;
    }

    // Combo decay
    if (this.combo > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) {
        this.combo = 0;
        this.hudDirty = true;
      }
    }

    // Power-up timers
    if (this.laserTimer > 0) {
      this.laserTimer = Math.max(0, this.laserTimer - dt);
      if (this.laserTimer === 0) this.hudDirty = true;
    }
    if (this.wideTimer > 0) {
      this.wideTimer = Math.max(0, this.wideTimer - dt);
      if (this.wideTimer === 0) {
        this.paddle.targetW = this.paddle.baseW;
        this.hudDirty = true;
      }
    }
    if (this.pierceTimer > 0) {
      this.pierceTimer = Math.max(0, this.pierceTimer - dt);
      if (this.pierceTimer === 0) {
        for (const b of this.balls) b.pierce = false;
        this.hudDirty = true;
      }
    }
    this.shieldPulse += dt * 4;

    if (this.phase === 'TITLE') {
      this.updateAttractPaddle(dt);
    } else {
      this.updatePlayerPaddle(dt);
    }

    // Auto-fire lasers while holding Space or mouse button
    if (
      this.phase === 'PLAYING' &&
      this.laserTimer > 0 &&
      (this.heldFire || this.pointerDown) &&
      this.balls.every((b) => !b.attached) &&
      this.paddle.laserCooldown <= 0
    ) {
      this.fireLasers();
    }

    // Update bricks hit flashes
    for (const brick of this.bricks) {
      if (brick.hitFlash > 0) brick.hitFlash = Math.max(0, brick.hitFlash - dt * 5);
    }

    // Update boss
    if (this.boss) {
      if (this.bossIntroTimer > 0) {
        this.bossIntroTimer -= dt;
      }
      this.updateBoss(dt);
      // Periodically drop helpful power-up capsule during boss fight
      if (this.phase === 'PLAYING' && !this.boss.dying) {
        this.bossDropTimer -= dt;
        if (this.bossDropTimer <= 0) {
          this.bossDropTimer = 6.5 + Math.random() * 2.5;
          const pool: PowerUpType[] = ['MULTI', 'LASER', 'WIDE', 'SHIELD', 'MULTI', 'LASER'];
          const pick = pool[Math.floor(Math.random() * pool.length)];
          this.spawnPowerUp(this.boss.x, this.boss.y + this.boss.h / 2 + 12, pick);
        }
      }
    }

    this.updateBalls(dt);
    this.updateLasers(dt);
    this.updateEnemyProjectiles(dt);
    this.updatePowerUps(dt);
    this.updateParticles(dt);
    this.updateShockwaves(dt);
    this.updateFloatingTexts(dt);

    // Check clear conditions
    if (this.phase === 'TITLE') {
      const remaining = this.bricks.filter((b) => b.kind !== 'steel').length;
      if (remaining < 8) {
        this.bricks = createAttractBricks();
      }
    } else if (this.phase === 'PLAYING') {
      this.checkStageClear();
    }
  }

  private updateAttractPaddle(dt: number): void {
    // Follow lowest active ball smoothly for a lively background demo
    let targetBall: Ball | null = null;
    for (const b of this.balls) {
      if (!targetBall || b.y > targetBall.y) targetBall = b;
    }
    if (targetBall) {
      this.attractAiTargetX = targetBall.x + Math.sin(this.bgTime * 2.1) * 18;
    }
    const diff = this.attractAiTargetX - this.paddle.x;
    this.paddle.lastX = this.paddle.x;
    this.paddle.x += diff * Math.min(1, dt * 8.5);
    const half = this.paddle.w / 2;
    this.paddle.x = Math.max(WALL_PAD + half, Math.min(ARENA_W - WALL_PAD - half, this.paddle.x));
    this.paddle.vx = (this.paddle.x - this.paddle.lastX) / Math.max(dt, 0.001);
    this.paddle.squash = Math.max(0, this.paddle.squash - dt * 5);
    this.paddle.hitFlash = Math.max(0, this.paddle.hitFlash - dt * 4);
  }

  private updatePlayerPaddle(dt: number): void {
    const p = this.paddle;
    p.lastX = p.x;
    p.laserCooldown = Math.max(0, p.laserCooldown - dt);
    p.squash = Math.max(0, p.squash - dt * 5.2);
    p.hitFlash = Math.max(0, p.hitFlash - dt * 4.2);
    p.stunTimer = Math.max(0, p.stunTimer - dt);

    // Smooth width interpolation
    p.w += (p.targetW - p.w) * Math.min(1, dt * 10);

    const speedMult = p.stunTimer > 0 ? 0.35 : 1.0;

    if (this.pointerActive && !this.heldLeft && !this.heldRight) {
      const followRate = p.stunTimer > 0 ? 7 : 26;
      p.x += (this.pointerArenaX - p.x) * Math.min(1, dt * followRate);
    } else {
      let dir = 0;
      if (this.heldLeft) dir -= 1;
      if (this.heldRight) dir += 1;
      const moveSpeed = 790 * speedMult;
      p.x += dir * moveSpeed * dt;
    }

    const half = p.w / 2;
    p.x = Math.max(WALL_PAD + half, Math.min(ARENA_W - WALL_PAD - half, p.x));
    p.vx = (p.x - p.lastX) / Math.max(dt, 0.001);
  }

  private updateBalls(dt: number): void {
    const alive: Ball[] = [];

    for (const ball of this.balls) {
      ball.hitCooldown = Math.max(0, ball.hitCooldown - dt);

      if (ball.attached) {
        ball.x = this.paddle.x + ball.attachOffset;
        ball.y = this.paddle.y - this.paddle.h / 2 - ball.r - 1;
        ball.trail = [];
        alive.push(ball);
        continue;
      }

      // Dynamic speed ramp with combo
      const targetSpeed = Math.min(720, this.ballBaseSpeed + Math.min(90, this.combo * 4.5));
      const curMag = Math.hypot(ball.vx, ball.vy);
      if (curMag > 0.01) {
        const blended = curMag + (targetSpeed - curMag) * Math.min(1, dt * 2.2);
        ball.vx = (ball.vx / curMag) * blended;
        ball.vy = (ball.vy / curMag) * blended;
        ball.speed = blended;
      }

      // Record ribbon trail
      ball.trail.unshift({ x: ball.x, y: ball.y });
      if (ball.trail.length > 12) ball.trail.pop();

      // Anti-horizontal-loop guard
      if (Math.abs(ball.vy) < ball.speed * 0.19) {
        ball.stuckTimer += dt;
        if (ball.stuckTimer > 0.9) {
          const sign = ball.vy >= 0 ? 1 : -1;
          ball.vy = sign * ball.speed * 0.32;
          const horizSign = ball.vx >= 0 ? 1 : -1;
          ball.vx = horizSign * Math.sqrt(Math.max(0, ball.speed * ball.speed - ball.vy * ball.vy));
          ball.stuckTimer = 0;
        }
      } else {
        ball.stuckTimer = 0;
      }

      // Sub-step to guarantee zero tunneling at high speed
      const stepDist = Math.hypot(ball.vx * dt, ball.vy * dt);
      const subSteps = Math.max(1, Math.min(6, Math.ceil(stepDist / (ball.r * 0.65))));
      const subDt = dt / subSteps;

      let fellOut = false;

      for (let s = 0; s < subSteps; s++) {
        ball.x += ball.vx * subDt;
        ball.y += ball.vy * subDt;

        // Left / Right walls
        if (ball.x - ball.r < WALL_PAD) {
          ball.x = WALL_PAD + ball.r;
          ball.vx = Math.abs(ball.vx);
          if (this.phase === 'PLAYING') sound.playWallHit();
          this.spawnBurst(ball.x - ball.r, ball.y, '#00F0FF', 5, 130, 'spark');
        } else if (ball.x + ball.r > ARENA_W - WALL_PAD) {
          ball.x = ARENA_W - WALL_PAD - ball.r;
          ball.vx = -Math.abs(ball.vx);
          if (this.phase === 'PLAYING') sound.playWallHit();
          this.spawnBurst(ball.x + ball.r, ball.y, '#00F0FF', 5, 130, 'spark');
        }

        // Ceiling wall
        if (ball.y - ball.r < WALL_PAD) {
          ball.y = WALL_PAD + ball.r;
          ball.vy = Math.abs(ball.vy);
          if (this.phase === 'PLAYING') sound.playWallHit();
          this.spawnBurst(ball.x, ball.y - ball.r, '#00F0FF', 5, 130, 'spark');
        }

        // Paddle collision (only when descending)
        const p = this.paddle;
        if (
          ball.vy > 0 &&
          ball.y + ball.r >= p.y - p.h / 2 &&
          ball.y - ball.r <= p.y + p.h / 2 + 8 &&
          ball.x >= p.x - p.w / 2 - ball.r * 0.8 &&
          ball.x <= p.x + p.w / 2 + ball.r * 0.8
        ) {
          ball.y = p.y - p.h / 2 - ball.r;
          const offsetRatio = Math.max(-1, Math.min(1, (ball.x - p.x) / (p.w / 2)));
          // Responsive angle curve + horizontal paddle spin/english
          const spin = Math.max(-0.22, Math.min(0.22, (p.vx / 1100) * 0.25));
          const maxAngle = (68 * Math.PI) / 180;
          const angle = -Math.PI / 2 + Math.max(-maxAngle, Math.min(maxAngle, offsetRatio * maxAngle + spin));
          ball.vx = Math.cos(angle) * ball.speed;
          ball.vy = Math.sin(angle) * ball.speed;

          p.squash = 1.0;
          p.hitFlash = 1.0;
          this.addShake(2.4, -Math.cos(angle) * 0.3, 0.8);
          this.spawnBurst(ball.x, p.y - p.h / 2, '#00F0FF', 9, 190, 'spark');
          if (this.phase === 'PLAYING') {
            sound.playPaddleHit(offsetRatio);
          }
          break;
        }

        // Shield floor bounce
        const shieldY = ARENA_H - 18;
        if (this.shieldActive && ball.vy > 0 && ball.y + ball.r >= shieldY) {
          ball.y = shieldY - ball.r;
          ball.vy = -Math.abs(ball.vy);
          this.shieldActive = this.phase === 'TITLE'; // endless in title attract demo
          this.addShake(6.5, 0, -1);
          this.spawnShockwave(ball.x, shieldY, 110, '#00F0FF', 3.5);
          this.spawnBurst(ball.x, shieldY, '#00F0FF', 18, 260, 'spark');
          if (this.phase === 'PLAYING') {
            sound.playShieldSave();
            this.addFloatingText(ball.x, shieldY - 24, 'SHIELD SAVE', '#00F0FF', 0.95);
            this.hudDirty = true;
          }
          break;
        }

        // Brick collisions
        if (this.collideBallWithBricks(ball)) {
          if (!ball.pierce) break;
        }

        // Boss collisions
        if (this.boss && !this.boss.dying) {
          if (this.collideBallWithBoss(ball, this.boss)) {
            break;
          }
        }

        // Bottom out
        if (ball.y - ball.r > ARENA_H + 14) {
          fellOut = true;
          break;
        }
      }

      if (!fellOut) {
        alive.push(ball);
      }
    }

    this.balls = alive;

    if (this.balls.length === 0) {
      if (this.phase === 'TITLE') {
        const b = this.createBall(false, 0);
        b.y = PADDLE_Y - 80;
        b.vx = (Math.random() > 0.5 ? 1 : -1) * 240;
        b.vy = -380;
        this.balls.push(b);
      } else if (this.phase === 'PLAYING') {
        this.handleLifeLost();
      }
    }
  }

  private collideBallWithBricks(ball: Ball): boolean {
    for (let i = 0; i < this.bricks.length; i++) {
      const b = this.bricks[i];
      const closestX = Math.max(b.x, Math.min(ball.x, b.x + b.w));
      const closestY = Math.max(b.y, Math.min(ball.y, b.y + b.h));
      const dx = ball.x - closestX;
      const dy = ball.y - closestY;
      const distSq = dx * dx + dy * dy;

      if (distSq <= ball.r * ball.r) {
        const pierceThrough = ball.pierce && b.kind !== 'steel';
        if (!pierceThrough) {
          const overlapLeft = ball.x + ball.r - b.x;
          const overlapRight = b.x + b.w - (ball.x - ball.r);
          const overlapTop = ball.y + ball.r - b.y;
          const overlapBottom = b.y + b.h - (ball.y - ball.r);
          const minX = Math.min(overlapLeft, overlapRight);
          const minY = Math.min(overlapTop, overlapBottom);
          if (minX < minY) {
            ball.vx = overlapLeft < overlapRight ? -Math.abs(ball.vx) : Math.abs(ball.vx);
            ball.x += overlapLeft < overlapRight ? -minX - 0.5 : minX + 0.5;
          } else {
            ball.vy = overlapTop < overlapBottom ? -Math.abs(ball.vy) : Math.abs(ball.vy);
            ball.y += overlapTop < overlapBottom ? -minY - 0.5 : minY + 0.5;
          }
        }
        this.damageBrick(i, 1, ball.x, ball.y);
        return true;
      }
    }
    return false;
  }

  private damageBrick(index: number, dmg: number, hitX: number, hitY: number): void {
    const b = this.bricks[index];
    if (!b) return;

    if (b.kind === 'steel') {
      b.hitFlash = 1;
      this.spawnBurst(hitX, hitY, '#E2E8F0', 6, 150, 'spark');
      this.addShake(1.6);
      if (this.phase === 'PLAYING') sound.playSteelClink();
      return;
    }

    b.hp -= dmg;
    b.hitFlash = 1;

    if (b.hp <= 0) {
      this.bricks.splice(index, 1);
      const cx = b.x + b.w / 2;
      const cy = b.y + b.h / 2;

      if (this.phase === 'PLAYING') {
        this.combo += 1;
        this.comboTimer = COMBO_WINDOW;
        if (this.combo > this.maxCombo) this.maxCombo = this.combo;
        const mult = this.getMultiplier();
        const gained = b.points * mult;
        this.addScore(gained);

        sound.playBrickHit(this.combo, true);
        if (b.kind !== 'explosive') {
          this.addFloatingText(
            cx,
            cy,
            mult > 1 ? `+${gained}` : `${gained}`,
            b.color,
            mult >= 4 ? 1.0 : 0.84
          );
        }
      }

      this.spawnBrickShatter(b);

      if (b.kind === 'explosive') {
        this.triggerBrickExplosion(cx, cy);
      } else {
        this.addShake(3.6);
        this.gridPulse = Math.max(this.gridPulse, 0.25);
      }

      if (this.phase === 'PLAYING') {
        if (b.dropHint) {
          this.spawnPowerUp(cx, cy, b.dropHint);
        } else if (Math.random() < 0.16) {
          this.spawnRandomPowerUp(cx, cy);
        }
      }
      this.hudDirty = true;
    } else {
      this.addShake(2.2);
      this.spawnBurst(hitX, hitY, b.color, 7, 170, 'spark');
      if (this.phase === 'PLAYING') {
        this.combo += 1;
        this.comboTimer = COMBO_WINDOW;
        if (this.combo > this.maxCombo) this.maxCombo = this.combo;
        sound.playBrickHit(this.combo, false);
        this.hudDirty = true;
      }
    }
  }

  private triggerBrickExplosion(cx: number, cy: number): void {
    this.hitstopTimer = Math.max(this.hitstopTimer, 0.048);
    this.addShake(11.5);
    this.flashAlpha = Math.max(this.flashAlpha, 0.22);
    this.flashColor = '#FFB800';
    this.gridPulse = 1.0;
    this.spawnShockwave(cx, cy, 128, '#FFB800', 4.5);
    this.spawnShockwave(cx, cy, 88, '#FFFFFF', 2.5);
    this.spawnBurst(cx, cy, '#FFB800', 26, 360, 'spark');
    this.spawnBurst(cx, cy, '#FF2E93', 14, 280, 'shard');

    if (this.phase === 'PLAYING') {
      sound.playExplosion();
      this.addFloatingText(cx, cy - 10, 'BOOM!', '#FFB800', 1.25);
    }

    // Damage neighbors inside blast radius (track by ID so chain explosions cannot shift indices)
    const radius = 104;
    const hitIds: number[] = [];
    for (let i = 0; i < this.bricks.length; i++) {
      const nb = this.bricks[i];
      if (nb.kind === 'steel') continue;
      const dist = Math.hypot(nb.x + nb.w / 2 - cx, nb.y + nb.h / 2 - cy);
      if (dist <= radius) hitIds.push(nb.id);
    }
    for (const id of hitIds) {
      const idx = this.bricks.findIndex((b) => b.id === id);
      if (idx !== -1) {
        const nb = this.bricks[idx];
        this.damageBrick(idx, 2, nb.x + nb.w / 2, nb.y + nb.h / 2);
      }
    }

    // Also damage boss if nearby
    if (this.boss && !this.boss.dying) {
      const d = Math.hypot(this.boss.x - cx, this.boss.y - cy);
      if (d < radius + this.boss.w * 0.45) {
        this.damageBoss(3, cx, cy);
      }
    }
  }

  // ---------- Boss Logic ----------

  private updateBoss(dt: number): void {
    const boss = this.boss;
    if (!boss) return;

    boss.hitFlash = Math.max(0, boss.hitFlash - dt * 5.2);
    boss.invulnTimer = Math.max(0, boss.invulnTimer - dt);

    if (boss.dying) {
      boss.dyingTimer -= dt;
      if (Math.random() < 0.45) {
        const ex = boss.x + (Math.random() - 0.5) * boss.w * 1.1;
        const ey = boss.y + (Math.random() - 0.5) * boss.h * 1.2;
        this.spawnBurst(ex, ey, Math.random() > 0.5 ? boss.color : '#FFB800', 14, 300, 'spark');
        this.spawnShockwave(ex, ey, 72, boss.accent, 3);
        this.addShake(9);
      }
      if (boss.dyingTimer <= 0) {
        this.completeBossDefeat(boss);
      }
      return;
    }

    // Movement patterns per archetype
    boss.moveTime += dt * (1 + (boss.phase - 1) * 0.28);
    const minX = WALL_PAD + boss.w / 2 + 24;
    const maxX = ARENA_W - WALL_PAD - boss.w / 2 - 24;

    if (boss.archetype === 'AEGIS_SENTINEL') {
      boss.x += boss.vx * (1 + (boss.phase - 1) * 0.22) * dt;
      if (boss.x < minX) {
        boss.x = minX;
        boss.vx = Math.abs(boss.vx);
      } else if (boss.x > maxX) {
        boss.x = maxX;
        boss.vx = -Math.abs(boss.vx);
      }
      boss.y = boss.baseY + Math.sin(boss.moveTime * 1.9) * 16;
    } else if (boss.archetype === 'PRISM_HYDRA') {
      const mid = ARENA_W / 2;
      const ampX = (maxX - minX) * 0.46;
      boss.x = mid + Math.sin(boss.moveTime * 1.15) * ampX;
      boss.y = boss.baseY + Math.sin(boss.moveTime * 2.3) * 32;
    } else {
      const mid = ARENA_W / 2;
      const ampX = (maxX - minX) * 0.48;
      boss.x = mid + Math.sin(boss.moveTime * 1.35) * ampX;
      boss.y = boss.baseY + Math.cos(boss.moveTime * 2.0) * 28;
    }

    // Orbiting deflector orbs
    for (const orb of boss.orbs) {
      orb.hitFlash = Math.max(0, orb.hitFlash - dt * 5);
      if (orb.hp <= 0) {
        orb.respawnTimer -= dt;
        if (orb.respawnTimer <= 0) {
          orb.hp = orb.maxHp;
          this.spawnShockwave(
            boss.x + Math.cos(orb.angle) * orb.dist,
            boss.y + Math.sin(orb.angle) * (orb.dist * 0.56),
            36,
            boss.accent,
            2
          );
        }
      } else {
        orb.angle += dt * (1.2 + (boss.phase - 1) * 0.35);
      }
    }

    // Active telegraph beams
    const remainingBeams = [];
    for (const beam of boss.telegraphBeams) {
      if (!beam.firing) {
        beam.timer += dt;
        if (beam.timer >= beam.duration) {
          beam.firing = true;
          beam.timer = 0;
          this.addShake(7.5, 0, 1);
          sound.playBossLaserFire();
          this.spawnBurst(beam.x, boss.y + boss.h / 2, beam.color, 16, 260, 'spark');
        }
        remainingBeams.push(beam);
      } else {
        beam.timer += dt;
        // Beam collision with player paddle
        if (
          this.phase === 'PLAYING' &&
          this.paddle.stunTimer <= 0 &&
          Math.abs(this.paddle.x - beam.x) < beam.w * 0.48 + this.paddle.w * 0.42
        ) {
          this.stunPaddle(beam.x, beam.color);
        }
        if (beam.timer < beam.fireDuration) {
          remainingBeams.push(beam);
        }
      }
    }
    boss.telegraphBeams = remainingBeams;

    // Charging radial volley telegraph
    if (boss.chargingVolley > 0) {
      boss.chargingVolley -= dt;
      if (boss.chargingVolley <= 0) {
        this.fireBossVolley(boss);
      }
    }

    // Attack scheduling
    if (this.bossIntroTimer <= 0 && this.phase === 'PLAYING') {
      boss.attackTimer -= dt;
      if (boss.attackTimer <= 0) {
        const cooldownBase =
          boss.archetype === 'HYPER_CORE' ? 2.5 : boss.archetype === 'PRISM_HYDRA' ? 2.9 : 3.2;
        boss.attackTimer = Math.max(1.55, cooldownBase - (boss.phase - 1) * 0.42);
        this.triggerBossAttack(boss);
      }
    }
  }

  private triggerBossAttack(boss: BossEntity): void {
    const idx = boss.attackIndex++;

    if (boss.archetype === 'AEGIS_SENTINEL') {
      if (idx % 2 === 0) {
        // Twin Beam Telegraph locking near player + offset
        const leftX = Math.max(WALL_PAD + 48, Math.min(ARENA_W - WALL_PAD - 48, this.paddle.x - 105));
        const rightX = Math.max(WALL_PAD + 48, Math.min(ARENA_W - WALL_PAD - 48, this.paddle.x + 105));
        boss.telegraphBeams.push(
          { x: leftX, w: 34, timer: 0, duration: 1.05, firing: false, fireDuration: 0.42, color: '#FF2E93' },
          { x: rightX, w: 34, timer: 0, duration: 1.05, firing: false, fireDuration: 0.42, color: '#FF2E93' }
        );
        sound.playBossTelegraph();
      } else {
        boss.chargingVolley = 0.72;
        boss.volleyTargetX = this.paddle.x;
        sound.playBossTelegraph();
      }
    } else if (boss.archetype === 'PRISM_HYDRA') {
      if (idx % 2 === 0) {
        boss.chargingVolley = 0.78;
        boss.volleyTargetX = this.paddle.x;
        sound.playBossTelegraph();
      } else {
        const spread = [-180, 0, 180];
        for (const ox of spread) {
          const bx = Math.max(WALL_PAD + 48, Math.min(ARENA_W - WALL_PAD - 48, this.paddle.x + ox));
          boss.telegraphBeams.push({
            x: bx,
            w: 32,
            timer: 0,
            duration: 1.0,
            firing: false,
            fireDuration: 0.38,
            color: '#B06BFF',
          });
        }
        sound.playBossTelegraph();
      }
    } else {
      // HYPER_CORE mixes rapid volleys and twin/triple laser lanes
      if (idx % 3 === 0) {
        const count = boss.phase >= 2 ? 3 : 2;
        for (let i = 0; i < count; i++) {
          const lane = WALL_PAD + 110 + ((ARENA_W - WALL_PAD * 2 - 220) * i) / Math.max(1, count - 1);
          const jitter = (Math.random() - 0.5) * 90;
          boss.telegraphBeams.push({
            x: Math.max(WALL_PAD + 48, Math.min(ARENA_W - WALL_PAD - 48, lane + jitter)),
            w: 38,
            timer: 0,
            duration: 0.92,
            firing: false,
            fireDuration: 0.42,
            color: '#FFB800',
          });
        }
        sound.playBossTelegraph();
      } else {
        boss.chargingVolley = 0.65;
        boss.volleyTargetX = this.paddle.x;
        sound.playBossTelegraph();
      }
    }
  }

  private fireBossVolley(boss: BossEntity): void {
    const startX = boss.x;
    const startY = boss.y + boss.h / 2 + 6;
    const aimAngle = Math.atan2(this.paddle.y - startY, boss.volleyTargetX - startX);
    const count =
      boss.archetype === 'HYPER_CORE'
        ? 5 + (boss.phase >= 3 ? 2 : 0)
        : boss.archetype === 'PRISM_HYDRA'
        ? 5
        : 3;
    const spread = count === 3 ? 0.42 : count === 5 ? 0.72 : 0.94;
    const spd = 290 + boss.phase * 28;

    for (let i = 0; i < count; i++) {
      const ratio = count === 1 ? 0 : i / (count - 1) - 0.5;
      const ang = aimAngle + ratio * spread;
      this.enemyProjectiles.push({
        x: startX,
        y: startY,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        r: 9,
        color: boss.color,
        kind: boss.archetype === 'PRISM_HYDRA' ? 'beam_shard' : 'orb',
      });
    }
    this.spawnShockwave(startX, startY, 54, boss.color, 2.5);
    this.addShake(4.2, 0, -0.5);
    sound.playBossLaserFire();
  }

  private collideBallWithBoss(ball: Ball, boss: BossEntity): boolean {
    // First check active orbiting shield orbs
    for (const orb of boss.orbs) {
      if (orb.hp <= 0) continue;
      const ox = boss.x + Math.cos(orb.angle) * orb.dist;
      const oy = boss.y + Math.sin(orb.angle) * (orb.dist * 0.56);
      const dx = ball.x - ox;
      const dy = ball.y - oy;
      const minD = ball.r + orb.r;
      if (dx * dx + dy * dy <= minD * minD) {
        const d = Math.max(0.01, Math.hypot(dx, dy));
        const nx = dx / d;
        const ny = dy / d;
        ball.x = ox + nx * (minD + 1);
        ball.y = oy + ny * (minD + 1);
        const dot = ball.vx * nx + ball.vy * ny;
        ball.vx -= 2 * dot * nx;
        ball.vy -= 2 * dot * ny;
        orb.hp -= 1;
        orb.hitFlash = 1;
        this.addShake(4.5, -nx, -ny);
        this.spawnBurst(ox, oy, boss.accent, 10, 200, 'spark');
        if (orb.hp <= 0) {
          orb.respawnTimer = 9.5;
          this.spawnShockwave(ox, oy, 58, boss.accent, 3);
          this.addScore(300 * this.getMultiplier());
          this.addFloatingText(ox, oy, 'SHIELD DOWN', boss.accent, 0.9);
          sound.playExplosion();
        } else {
          sound.playSteelClink();
        }
        return true;
      }
    }

    // Core hull box
    const left = boss.x - boss.w / 2;
    const right = boss.x + boss.w / 2;
    const top = boss.y - boss.h / 2;
    const bottom = boss.y + boss.h / 2;
    const closestX = Math.max(left, Math.min(ball.x, right));
    const closestY = Math.max(top, Math.min(ball.y, bottom));
    const dx = ball.x - closestX;
    const dy = ball.y - closestY;

    if (dx * dx + dy * dy <= ball.r * ball.r) {
      const overlapL = ball.x + ball.r - left;
      const overlapR = right - (ball.x - ball.r);
      const overlapT = ball.y + ball.r - top;
      const overlapB = bottom - (ball.y - ball.r);
      const minX = Math.min(overlapL, overlapR);
      const minY = Math.min(overlapT, overlapB);
      if (minX < minY) {
        ball.vx = overlapL < overlapR ? -Math.abs(ball.vx) : Math.abs(ball.vx);
        ball.x += overlapL < overlapR ? -minX - 1 : minX + 1;
      } else {
        ball.vy = overlapT < overlapB ? -Math.abs(ball.vy) : Math.abs(ball.vy);
        ball.y += overlapT < overlapB ? -minY - 1 : minY + 1;
      }
      this.damageBoss(ball.pierce ? 2 : 1, closestX, closestY);
      return true;
    }
    return false;
  }

  private damageBoss(amount: number, hitX: number, hitY: number): void {
    const boss = this.boss;
    if (!boss || boss.dying || boss.invulnTimer > 0) return;

    boss.hp = Math.max(0, boss.hp - amount);
    boss.hitFlash = 1;
    this.combo += 1;
    this.comboTimer = COMBO_WINDOW;
    if (this.combo > this.maxCombo) this.maxCombo = this.combo;
    this.addScore(180 * amount * this.getMultiplier());
    this.addShake(6.2);
    this.spawnBurst(hitX, hitY, boss.color, 12, 240, 'spark');
    this.spawnShockwave(hitX, hitY, 44, '#FFFFFF', 2);
    sound.playBossHit();

    const ratio = boss.hp / boss.maxHp;
    if (boss.hp <= 0) {
      boss.dying = true;
      boss.dyingTimer = 1.45;
      boss.telegraphBeams = [];
      this.enemyProjectiles = [];
      this.hitstopTimer = 0.085;
      this.addShake(16);
      this.flashAlpha = 0.35;
      this.flashColor = boss.color;
      sound.playBossDefeated();
      this.addFloatingText(boss.x, boss.y, 'CORE SHATTERED', '#FFB800', 1.4);
      this.hudDirty = true;
      return;
    }

    const nextPhase: 1 | 2 | 3 = ratio <= 0.34 ? 3 : ratio <= 0.67 ? 2 : 1;
    if (nextPhase > boss.phase) {
      boss.phase = nextPhase;
      boss.invulnTimer = 0.45;
      this.hitstopTimer = 0.06;
      this.addShake(12.5);
      this.flashAlpha = 0.25;
      this.flashColor = boss.accent;
      this.spawnShockwave(boss.x, boss.y, 190, boss.color, 5);
      this.spawnBurst(boss.x, boss.y, boss.accent, 32, 380, 'shard');
      this.addFloatingText(boss.x, boss.y - 28, `PHASE ${nextPhase}`, '#FFFFFF', 1.3);
      // Drop a celebratory multi-ball or laser capsule on phase break!
      this.spawnPowerUp(boss.x, boss.y + boss.h / 2 + 8, nextPhase === 2 ? 'MULTI' : 'LASER');
      sound.playBossPhaseBreak();
    }
    this.hudDirty = true;
  }

  private completeBossDefeat(boss: BossEntity): void {
    this.bossesDefeated += 1;
    this.spawnShockwave(boss.x, boss.y, 260, boss.color, 6);
    this.spawnShockwave(boss.x, boss.y, 175, '#FFFFFF', 3);
    this.spawnBurst(boss.x, boss.y, boss.color, 44, 420, 'shard');
    this.spawnBurst(boss.x, boss.y, '#FFB800', 30, 380, 'spark');
    this.lives = Math.min(5, this.lives + 1);
    const bonus = 5000 + this.stage * 500;
    this.lastStageBonus = bonus;
    this.lastClearWasBoss = true;
    this.addScore(bonus);
    this.boss = null;
    this.phase = 'STAGE_CLEAR';
    this.stageClearTimer = 2.6;
    this.hudDirty = true;
  }

  private stunPaddle(hitX: number, color: string): void {
    this.paddle.stunTimer = 0.7;
    this.paddle.hitFlash = 1.0;
    this.combo = 0;
    this.addShake(9, 0, 1);
    this.spawnBurst(hitX, this.paddle.y, color, 16, 220, 'spark');
    this.spawnShockwave(hitX, this.paddle.y, 58, color, 3);
    this.addFloatingText(this.paddle.x, this.paddle.y - 26, 'DISRUPTED', color, 0.9);
    sound.playPaddleStun();
    this.hudDirty = true;
  }

  // ---------- Lasers / Projectiles / Power-Ups ----------

  private updateLasers(dt: number): void {
    const kept: LaserBolt[] = [];
    for (const l of this.lasers) {
      l.y += l.vy * dt;
      if (l.y < WALL_PAD) continue;

      let hit = false;
      for (let i = 0; i < this.bricks.length; i++) {
        const b = this.bricks[i];
        if (l.x + l.w / 2 >= b.x && l.x - l.w / 2 <= b.x + b.w && l.y <= b.y + b.h && l.y + l.h >= b.y) {
          this.damageBrick(i, 1, l.x, l.y);
          this.spawnBurst(l.x, l.y, '#FFB800', 5, 130, 'spark');
          hit = true;
          break;
        }
      }
      if (hit) continue;

      if (this.boss && !this.boss.dying) {
        let hitOrb = false;
        for (const orb of this.boss.orbs) {
          if (orb.hp <= 0) continue;
          const ox = this.boss.x + Math.cos(orb.angle) * orb.dist;
          const oy = this.boss.y + Math.sin(orb.angle) * (orb.dist * 0.56);
          if (Math.hypot(l.x - ox, l.y - oy) <= orb.r + l.w * 0.5) {
            orb.hp -= 1;
            orb.hitFlash = 1;
            this.spawnBurst(ox, oy, this.boss.accent, 6, 150, 'spark');
            if (orb.hp <= 0) {
              orb.respawnTimer = 9.5;
              this.spawnShockwave(ox, oy, 54, this.boss.accent, 3);
              this.addScore(300 * this.getMultiplier());
              this.addFloatingText(ox, oy, 'SHIELD DOWN', this.boss.accent, 0.9);
              sound.playExplosion();
            } else {
              sound.playSteelClink();
            }
            hitOrb = true;
            break;
          }
        }
        if (hitOrb) continue;

        const bx = this.boss.x;
        const by = this.boss.y;
        if (
          Math.abs(l.x - bx) <= this.boss.w / 2 &&
          l.y <= by + this.boss.h / 2 &&
          l.y + l.h >= by - this.boss.h / 2
        ) {
          this.damageBoss(0.65, l.x, l.y);
          continue;
        }
      }

      kept.push(l);
    }
    this.lasers = kept;
  }

  private updateEnemyProjectiles(dt: number): void {
    const kept: EnemyProjectile[] = [];
    for (const proj of this.enemyProjectiles) {
      proj.x += proj.vx * dt;
      proj.y += proj.vy * dt;
      if (proj.y > ARENA_H + 24 || proj.x < 0 || proj.x > ARENA_W) continue;

      if (
        this.phase === 'PLAYING' &&
        Math.abs(proj.x - this.paddle.x) <= this.paddle.w / 2 + proj.r * 0.6 &&
        Math.abs(proj.y - this.paddle.y) <= this.paddle.h / 2 + proj.r
      ) {
        if (this.paddle.stunTimer <= 0) {
          this.stunPaddle(proj.x, proj.color);
        }
        continue;
      }
      kept.push(proj);
    }
    this.enemyProjectiles = kept;
  }

  private spawnRandomPowerUp(x: number, y: number): void {
    // Weighted toward the signature Multi-Ball & Laser power-ups!
    const bag: PowerUpType[] = [
      'MULTI', 'MULTI', 'MULTI',
      'LASER', 'LASER', 'LASER',
      'WIDE', 'WIDE',
      'SHIELD',
      'PIERCE',
    ];
    this.spawnPowerUp(x, y, bag[Math.floor(Math.random() * bag.length)]);
  }

  private spawnPowerUp(x: number, y: number, type: PowerUpType): void {
    if (this.powerUps.length >= 6) return;
    this.powerUps.push({
      x: Math.max(WALL_PAD + 34, Math.min(ARENA_W - WALL_PAD - 34, x)),
      y,
      vy: 155,
      w: 58,
      h: 24,
      type,
      pulse: Math.random() * Math.PI * 2,
    });
  }

  private updatePowerUps(dt: number): void {
    const kept: PowerUpCapsule[] = [];
    const p = this.paddle;
    for (const cap of this.powerUps) {
      cap.y += cap.vy * dt;
      cap.pulse += dt * 7;
      if (cap.y > ARENA_H + 32) continue;

      if (
        Math.abs(cap.x - p.x) <= p.w / 2 + cap.w / 2 &&
        Math.abs(cap.y - p.y) <= p.h / 2 + cap.h / 2
      ) {
        this.collectPowerUp(cap.type, cap.x, cap.y);
        continue;
      }
      kept.push(cap);
    }
    this.powerUps = kept;
  }

  private collectPowerUp(type: PowerUpType, x: number, y: number): void {
    const meta = POWERUP_META[type];
    this.spawnShockwave(x, y, 68, meta.color, 3);
    this.spawnBurst(x, y, meta.color, 18, 230, 'spark');
    this.addFloatingText(x, y - 24, meta.label.toUpperCase(), meta.color, 1.05);
    this.addScore(150);
    sound.playPowerUp(type === 'MULTI');

    if (type === 'MULTI') {
      const additions: Ball[] = [];
      for (const base of this.balls) {
        if (this.balls.length + additions.length >= MAX_BALLS) break;
        const speed = Math.max(this.ballBaseSpeed, base.speed);
        const angleBase = base.attached ? -Math.PI / 2 : Math.atan2(base.vy, base.vx);
        for (const delta of [-0.42, 0.42]) {
          if (this.balls.length + additions.length >= MAX_BALLS) break;
          const nb: Ball = {
            x: base.x,
            y: base.y,
            vx: Math.cos(angleBase + delta) * speed,
            vy: Math.sin(angleBase + delta) * speed,
            r: base.r,
            speed,
            attached: false,
            attachOffset: 0,
            pierce: this.pierceTimer > 0,
            trail: [],
            hitCooldown: 0,
            stuckTimer: 0,
          };
          additions.push(nb);
        }
        if (base.attached) {
          base.attached = false;
          base.vx = 0;
          base.vy = -speed;
        }
      }
      this.balls.push(...additions);
      this.addShake(5.5);
    } else if (type === 'LASER') {
      this.laserTimer = Math.max(this.laserTimer, meta.duration);
    } else if (type === 'WIDE') {
      this.wideTimer = Math.max(this.wideTimer, meta.duration);
      this.paddle.targetW = PADDLE_WIDE_W;
    } else if (type === 'SHIELD') {
      this.shieldActive = true;
    } else if (type === 'PIERCE') {
      this.pierceTimer = Math.max(this.pierceTimer, meta.duration);
      for (const b of this.balls) b.pierce = true;
    }

    this.hudDirty = true;
  }

  private handleLifeLost(): void {
    this.lives -= 1;
    this.combo = 0;
    this.laserTimer = 0;
    this.wideTimer = 0;
    this.pierceTimer = 0;
    this.paddle.targetW = PADDLE_BASE_W;
    this.paddle.w = PADDLE_BASE_W;
    this.paddle.stunTimer = 0;
    this.lasers = [];
    this.enemyProjectiles = [];
    this.addShake(12, 0, 1);
    this.flashAlpha = 0.28;
    this.flashColor = '#FF2E93';
    sound.playLifeLost();

    if (this.lives <= 0) {
      this.phase = 'GAME_OVER';
      this.newHighScore = qualifiesForLeaderboard(this.score);
      this.bestScore = Math.max(this.bestScore, this.score);
    } else {
      this.balls = [this.createBall(true, 0)];
    }
    this.hudDirty = true;
  }

  private checkStageClear(): void {
    if (this.boss) return; // boss stage ends when boss dies
    const remainingBreakable = this.bricks.filter((b) => b.kind !== 'steel').length;
    if (remainingBreakable === 0) {
      const bonus = 1000 + this.stage * 250 + this.lives * 250;
      this.lastStageBonus = bonus;
      this.lastClearWasBoss = false;
      this.addScore(bonus);
      this.phase = 'STAGE_CLEAR';
      this.stageClearTimer = 2.0;
      this.lasers = [];
      this.enemyProjectiles = [];
      this.powerUps = [];
      this.flashAlpha = 0.2;
      this.flashColor = '#00F0FF';
      sound.playStageClear();
      this.hudDirty = true;
    }
  }

  private getMultiplier(): number {
    return Math.min(8, 1 + Math.floor(this.combo / 5));
  }

  private addScore(points: number): void {
    this.score += Math.round(points);
    if (this.score > this.bestScore) this.bestScore = this.score;
  }

  // ---------- Particles & Juice ----------

  private addShake(mag: number, dirX = 0, dirY = 0): void {
    if (mag > this.shakeMag) {
      this.shakeMag = Math.min(18, mag);
      this.shakeDirX = dirX;
      this.shakeDirY = dirY;
    } else {
      this.shakeMag = Math.min(18, this.shakeMag + mag * 0.22);
    }
  }

  private spawnBurst(
    x: number,
    y: number,
    color: string,
    count: number,
    speed: number,
    kind: Particle['kind']
  ): void {
    let spawned = 0;
    for (let i = 0; i < this.particles.length && spawned < count; i++) {
      const p = this.particles[i];
      if (!p.active) {
        const ang = Math.random() * Math.PI * 2;
        const spd = speed * (0.35 + Math.random() * 0.78);
        p.active = true;
        p.x = x;
        p.y = y;
        p.vx = Math.cos(ang) * spd;
        p.vy = Math.sin(ang) * spd - (kind === 'shard' ? 40 : 0);
        p.maxLife = kind === 'shard' ? 0.55 + Math.random() * 0.35 : 0.28 + Math.random() * 0.26;
        p.life = p.maxLife;
        p.size = kind === 'shard' ? 4 + Math.random() * 5 : 2 + Math.random() * 2.8;
        p.color = color;
        p.kind = kind;
        p.rot = Math.random() * Math.PI * 2;
        p.vrot = (Math.random() - 0.5) * 14;
        spawned++;
      }
    }
  }

  private spawnBrickShatter(b: Brick): void {
    const cx = b.x + b.w / 2;
    const cy = b.y + b.h / 2;
    this.spawnBurst(cx, cy, b.color, 10, 260, 'shard');
    this.spawnBurst(cx, cy, '#FFFFFF', 5, 210, 'spark');
    this.spawnShockwave(cx, cy, 42, b.color, 2);
  }

  private spawnShockwave(x: number, y: number, maxR: number, color: string, lineWidth = 2.5): void {
    if (this.shockwaves.length > 24) this.shockwaves.shift();
    this.shockwaves.push({
      x,
      y,
      r: 8,
      maxR,
      life: 0.38,
      maxLife: 0.38,
      color,
      lineWidth,
    });
  }

  private addFloatingText(x: number, y: number, text: string, color: string, scale = 1): void {
    if (this.floatingTexts.length > 18) this.floatingTexts.shift();
    this.floatingTexts.push({
      x: Math.max(WALL_PAD + 56, Math.min(ARENA_W - WALL_PAD - 56, x)),
      y,
      vy: -56,
      text,
      color,
      life: 0.82,
      maxLife: 0.82,
      scale,
    });
  }

  private updateParticles(dt: number): void {
    for (const p of this.particles) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind === 'shard') {
        p.vy += 420 * dt;
        p.rot += p.vrot * dt;
      } else {
        p.vx *= Math.pow(0.18, dt);
        p.vy *= Math.pow(0.18, dt);
      }
    }
  }

  private updateShockwaves(dt: number): void {
    const kept: Shockwave[] = [];
    for (const sw of this.shockwaves) {
      sw.life -= dt;
      if (sw.life <= 0) continue;
      const t = 1 - sw.life / sw.maxLife;
      sw.r = 8 + (sw.maxR - 8) * (1 - Math.pow(1 - t, 3));
      kept.push(sw);
    }
    this.shockwaves = kept;
  }

  private updateFloatingTexts(dt: number): void {
    const kept: FloatingText[] = [];
    for (const ft of this.floatingTexts) {
      ft.life -= dt;
      if (ft.life <= 0) continue;
      ft.y += ft.vy * dt;
      ft.vy *= Math.pow(0.25, dt);
      kept.push(ft);
    }
    this.floatingTexts = kept;
  }

  private pushHud(force: boolean): void {
    const activePowerUps: ActivePowerUpHud[] = [];
    if (this.laserTimer > 0) {
      activePowerUps.push({
        type: 'LASER',
        label: 'Laser',
        remaining: this.laserTimer,
        duration: POWERUP_META.LASER.duration,
        color: POWERUP_META.LASER.color,
      });
    }
    if (this.wideTimer > 0) {
      activePowerUps.push({
        type: 'WIDE',
        label: 'Wide',
        remaining: this.wideTimer,
        duration: POWERUP_META.WIDE.duration,
        color: POWERUP_META.WIDE.color,
      });
    }
    if (this.pierceTimer > 0) {
      activePowerUps.push({
        type: 'PIERCE',
        label: 'Pierce',
        remaining: this.pierceTimer,
        duration: POWERUP_META.PIERCE.duration,
        color: POWERUP_META.PIERCE.color,
      });
    }

    const snap: HudSnapshot = {
      phase: this.phase,
      score: this.score,
      bestScore: this.bestScore,
      stage: this.stage,
      stageName: this.stageName,
      lives: this.lives,
      combo: this.combo,
      multiplier: this.getMultiplier(),
      maxCombo: this.maxCombo,
      bossesDefeated: this.bossesDefeated,
      bricksRemaining: this.bricks.filter((b) => b.kind !== 'steel').length,
      isBossStage: isBossStageNumber(this.stage),
      ballCount: this.balls.length,
      ballAttached: this.balls.some((b) => b.attached),
      shieldActive: this.shieldActive,
      muted: sound.isMuted(),
      powerUps: activePowerUps,
      boss: this.boss
        ? {
            name: this.boss.name,
            hp: Math.ceil(this.boss.hp),
            maxHp: this.boss.maxHp,
            phase: this.boss.phase,
            color: this.boss.color,
          }
        : null,
      lastStageBonus: this.lastStageBonus,
      lastClearWasBoss: this.lastClearWasBoss,
      newHighScore: this.newHighScore,
    };

    if (force || true) {
      this.onHud(snap);
    }
  }

  // ---------- Rendering ----------

  private render(): void {
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    // Full-bleed midnight void backdrop
    ctx.fillStyle = '#05070e';
    ctx.fillRect(0, 0, this.viewW, this.viewH);

    // Subtle outer ambient radial glow matching current stage accent
    const accentGlow = this.boss ? this.boss.color : '#00F0FF';
    const bgGrad = ctx.createRadialGradient(
      this.viewW * 0.5,
      this.viewH * 0.44,
      20,
      this.viewW * 0.5,
      this.viewH * 0.48,
      Math.max(this.viewW, this.viewH) * 0.65
    );
    bgGrad.addColorStop(0, this.boss ? 'rgba(255,46,147,0.09)' : 'rgba(0,240,255,0.06)');
    bgGrad.addColorStop(1, 'rgba(5,7,14,0)');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, this.viewW, this.viewH);

    // Enter scaled arena space + screen shake
    ctx.save();
    ctx.translate(
      this.offsetX + this.shakeX * this.scale,
      this.offsetY + this.shakeY * this.scale
    );
    ctx.scale(this.scale, this.scale);

    // Arena background panel
    ctx.fillStyle = '#070b16';
    ctx.fillRect(0, 0, ARENA_W, ARENA_H);

    // Subtle synth grid + horizon parallax
    this.renderArenaGrid(ctx);

    // Cabinet neon rails
    this.renderArenaWalls(ctx, accentGlow);

    // Clip dynamic entities slightly inside walls
    ctx.save();
    ctx.beginPath();
    ctx.rect(WALL_PAD, WALL_PAD, ARENA_W - WALL_PAD * 2, ARENA_H - WALL_PAD);
    ctx.clip();

    // Telegraph laser beams under bricks/paddle
    if (this.boss) {
      this.renderBossTelegraphs(ctx, this.boss);
    }

    // Energy shield rail
    if (this.shieldActive) {
      this.renderShieldRail(ctx);
    }

    // Bricks
    this.renderBricks(ctx);

    // Boss entity
    if (this.boss) {
      this.renderBoss(ctx, this.boss);
    }

    // Lasers & enemy projectiles
    this.renderLasers(ctx);
    this.renderEnemyProjectiles(ctx);

    // Power-ups
    this.renderPowerUps(ctx);

    // Paddle & aim guide
    this.renderAimGuide(ctx);
    this.renderPaddle(ctx);

    // Balls + ribbon trails
    this.renderBalls(ctx);

    // Shockwaves, particles, floating text
    this.renderShockwaves(ctx);
    this.renderParticles(ctx);
    this.renderFloatingTexts(ctx);

    ctx.restore();

    // Screen-wide brief impact flash
    if (this.flashAlpha > 0.01) {
      ctx.fillStyle = this.flashColor;
      ctx.globalAlpha = this.flashAlpha;
      ctx.fillRect(0, 0, ARENA_W, ARENA_H);
      ctx.globalAlpha = 1;
    }

    ctx.restore();
  }

  private renderArenaGrid(ctx: CanvasRenderingContext2D): void {
    const gridStep = 45;
    const pulseAlpha = 0.055 + this.gridPulse * 0.075;
    ctx.save();
    ctx.strokeStyle = this.boss
      ? `rgba(255, 46, 147, ${pulseAlpha})`
      : `rgba(0, 240, 255, ${pulseAlpha})`;
    ctx.lineWidth = 1;

    ctx.beginPath();
    for (let x = WALL_PAD; x <= ARENA_W - WALL_PAD; x += gridStep) {
      ctx.moveTo(x, WALL_PAD);
      ctx.lineTo(x, ARENA_H);
    }
    const scrollY = (this.bgTime * 18) % gridStep;
    for (let y = WALL_PAD + scrollY; y <= ARENA_H; y += gridStep) {
      ctx.moveTo(WALL_PAD, y);
      ctx.lineTo(ARENA_W - WALL_PAD, y);
    }
    ctx.stroke();

    // Subtle drifting star specks
    for (const s of this.stars) {
      ctx.fillStyle = `rgba(226, 232, 240, ${s.alpha})`;
      ctx.fillRect(s.x, s.y, s.size, s.size);
    }
    ctx.restore();
  }

  private renderArenaWalls(ctx: CanvasRenderingContext2D, accent: string): void {
    ctx.save();
    // Outer frame bevel
    ctx.fillStyle = '#0d1324';
    ctx.fillRect(0, 0, ARENA_W, WALL_PAD);
    ctx.fillRect(0, 0, WALL_PAD, ARENA_H);
    ctx.fillRect(ARENA_W - WALL_PAD, 0, WALL_PAD, ARENA_H);

    // Crisp luminous inner rail
    ctx.strokeStyle = accent;
    ctx.globalAlpha = 0.65;
    ctx.lineWidth = 2;
    ctx.shadowColor = accent;
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.moveTo(WALL_PAD, ARENA_H);
    ctx.lineTo(WALL_PAD, WALL_PAD);
    ctx.lineTo(ARENA_W - WALL_PAD, WALL_PAD);
    ctx.lineTo(ARENA_W - WALL_PAD, ARENA_H);
    ctx.stroke();

    // Subtle bottom danger line
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(255, 46, 147, 0.25)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(WALL_PAD, ARENA_H - 1);
    ctx.lineTo(ARENA_W - WALL_PAD, ARENA_H - 1);
    ctx.stroke();
    ctx.restore();
  }

  private renderShieldRail(ctx: CanvasRenderingContext2D): void {
    const y = ARENA_H - 18;
    const pulse = 0.72 + Math.sin(this.shieldPulse) * 0.28;
    ctx.save();
    ctx.strokeStyle = '#00F0FF';
    ctx.lineWidth = 4;
    ctx.globalAlpha = pulse;
    ctx.shadowColor = '#00F0FF';
    ctx.shadowBlur = 16;
    ctx.beginPath();
    ctx.moveTo(WALL_PAD + 4, y);
    ctx.lineTo(ARENA_W - WALL_PAD - 4, y);
    ctx.stroke();

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(WALL_PAD + 4, y);
    ctx.lineTo(ARENA_W - WALL_PAD - 4, y);
    ctx.stroke();
    ctx.restore();
  }

  private renderBricks(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    for (const b of this.bricks) {
      const r = 4;
      const isSteel = b.kind === 'steel';
      const isExplosive = b.kind === 'explosive';
      const flash = b.hitFlash > 0.05;

      // Soft neon bloom
      ctx.shadowColor = flash ? '#ffffff' : b.glow;
      ctx.shadowBlur = isSteel ? 4 : isExplosive ? 14 : 9;

      ctx.beginPath();
      ctx.roundRect(b.x, b.y, b.w, b.h, r);

      if (flash) {
        ctx.fillStyle = '#FFFFFF';
      } else if (isSteel) {
        ctx.fillStyle = '#334155';
      } else {
        const g = ctx.createLinearGradient(b.x, b.y, b.x, b.y + b.h);
        g.addColorStop(0, b.color);
        g.addColorStop(1, '#111827');
        ctx.fillStyle = g;
      }
      ctx.fill();

      // Inner crisp border
      ctx.shadowBlur = 0;
      ctx.lineWidth = isSteel ? 1.5 : 1.25;
      ctx.strokeStyle = flash ? '#ffffff' : isSteel ? '#94A3B8' : b.color;
      ctx.stroke();

      // Top facet highlight
      if (!flash) {
        ctx.fillStyle = 'rgba(255,255,255,0.22)';
        ctx.fillRect(b.x + 4, b.y + 2, b.w - 8, 3);
      }

      // Visual affordances for brick type (non-hue-only)
      if (!flash) {
        if (isExplosive) {
          const cx = b.x + b.w / 2;
          const cy = b.y + b.h / 2;
          const pulse = 0.65 + Math.sin(this.bgTime * 9 + b.id) * 0.35;
          ctx.fillStyle = `rgba(255, 255, 255, ${pulse})`;
          ctx.beginPath();
          ctx.moveTo(cx, cy - 6);
          ctx.lineTo(cx + 6, cy);
          ctx.lineTo(cx, cy + 6);
          ctx.lineTo(cx - 6, cy);
          ctx.closePath();
          ctx.fill();
        } else if (isSteel) {
          ctx.strokeStyle = 'rgba(203, 213, 225, 0.5)';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(b.x + 6, b.y + 6);
          ctx.lineTo(b.x + b.w - 6, b.y + b.h - 6);
          ctx.moveTo(b.x + b.w - 6, b.y + 6);
          ctx.lineTo(b.x + 6, b.y + b.h - 6);
          ctx.stroke();
        } else if (b.maxHp > 1) {
          // Small HP pips centered on reinforced / armored bricks
          const pipCount = Math.min(4, b.hp);
          const pipW = 5;
          const gap = 3;
          const startX = b.x + (b.w - (pipCount * pipW + (pipCount - 1) * gap)) / 2;
          ctx.fillStyle = 'rgba(255,255,255,0.85)';
          for (let i = 0; i < pipCount; i++) {
            ctx.fillRect(startX + i * (pipW + gap), b.y + b.h / 2 - 1.5, pipW, 3);
          }
        }
      }
    }
    ctx.restore();
  }

  private renderBossTelegraphs(ctx: CanvasRenderingContext2D, boss: BossEntity): void {
    ctx.save();
    for (const beam of boss.telegraphBeams) {
      if (!beam.firing) {
        const progress = Math.min(1, beam.timer / beam.duration);
        const blink = progress > 0.65 ? Math.sin(progress * 42) > 0 : true;
        // Warning lane
        ctx.fillStyle = beam.color;
        ctx.globalAlpha = 0.08 + progress * 0.14;
        ctx.fillRect(beam.x - beam.w / 2, boss.y + boss.h / 2, beam.w, ARENA_H);

        // Dashed sightline
        ctx.strokeStyle = blink ? '#FFFFFF' : beam.color;
        ctx.globalAlpha = 0.35 + progress * 0.65;
        ctx.lineWidth = 1.5 + progress * 2;
        ctx.setLineDash([10, 8]);
        ctx.beginPath();
        ctx.moveTo(beam.x, boss.y + boss.h / 2);
        ctx.lineTo(beam.x, ARENA_H);
        ctx.stroke();
        ctx.setLineDash([]);

        // Bottom target reticle bracket
        ctx.strokeStyle = beam.color;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(beam.x - beam.w * 0.55, ARENA_H - 12);
        ctx.lineTo(beam.x, ARENA_H - 22 - progress * 10);
        ctx.lineTo(beam.x + beam.w * 0.55, ARENA_H - 12);
        ctx.stroke();
      } else {
        const fade = 1 - beam.timer / beam.fireDuration;
        ctx.shadowColor = beam.color;
        ctx.shadowBlur = 24;
        ctx.fillStyle = beam.color;
        ctx.globalAlpha = 0.88 * Math.max(0.25, fade);
        ctx.fillRect(beam.x - beam.w / 2, boss.y + boss.h / 2, beam.w, ARENA_H);

        ctx.fillStyle = '#FFFFFF';
        ctx.globalAlpha = 0.95 * Math.max(0.25, fade);
        ctx.fillRect(beam.x - beam.w * 0.22, boss.y + boss.h / 2, beam.w * 0.44, ARENA_H);
      }
    }
    ctx.restore();
  }

  private renderBoss(ctx: CanvasRenderingContext2D, boss: BossEntity): void {
    ctx.save();
    const hw = boss.w / 2;
    const hh = boss.h / 2;
    const flash = boss.hitFlash > 0.08;

    // Charging radial volley aura
    if (boss.chargingVolley > 0) {
      const pulse = 1 + Math.sin(this.bgTime * 28) * 0.14;
      ctx.strokeStyle = boss.color;
      ctx.lineWidth = 3;
      ctx.shadowColor = boss.color;
      ctx.shadowBlur = 20;
      ctx.beginPath();
      ctx.arc(boss.x, boss.y + hh + 6, 26 * pulse, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Main geometric chassis
    ctx.shadowColor = flash ? '#ffffff' : boss.color;
    ctx.shadowBlur = flash ? 28 : 20;

    ctx.beginPath();
    const cut = 22;
    ctx.moveTo(boss.x - hw + cut, boss.y - hh);
    ctx.lineTo(boss.x + hw - cut, boss.y - hh);
    ctx.lineTo(boss.x + hw, boss.y);
    ctx.lineTo(boss.x + hw - cut * 0.8, boss.y + hh);
    ctx.lineTo(boss.x - hw + cut * 0.8, boss.y + hh);
    ctx.lineTo(boss.x - hw, boss.y);
    ctx.closePath();

    const grad = ctx.createLinearGradient(boss.x, boss.y - hh, boss.x, boss.y + hh);
    if (flash) {
      grad.addColorStop(0, '#FFFFFF');
      grad.addColorStop(1, '#FDE047');
    } else {
      grad.addColorStop(0, '#1e293b');
      grad.addColorStop(0.55, '#0f172a');
      grad.addColorStop(1, boss.color);
    }
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.lineWidth = 3;
    ctx.strokeStyle = flash ? '#FFFFFF' : boss.color;
    ctx.stroke();

    // Inner glowing reactor core eye
    ctx.shadowColor = boss.accent;
    ctx.shadowBlur = 16;
    ctx.fillStyle = flash ? '#FFFFFF' : boss.accent;
    ctx.beginPath();
    const eyeR = 16 + Math.sin(this.bgTime * 7) * 2.5;
    ctx.moveTo(boss.x, boss.y - eyeR);
    ctx.lineTo(boss.x + eyeR * 1.4, boss.y);
    ctx.lineTo(boss.x, boss.y + eyeR);
    ctx.lineTo(boss.x - eyeR * 1.4, boss.y);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#05070e';
    ctx.beginPath();
    ctx.arc(boss.x, boss.y, 6, 0, Math.PI * 2);
    ctx.fill();

    // Side turret pods
    ctx.shadowBlur = 10;
    ctx.fillStyle = boss.color;
    for (const sx of [-1, 1]) {
      ctx.fillRect(boss.x + sx * (hw - 26) - 6, boss.y + hh - 6, 12, 12);
    }

    // Orbiting deflector shield orbs
    for (const orb of boss.orbs) {
      if (orb.hp <= 0) continue;
      const ox = boss.x + Math.cos(orb.angle) * orb.dist;
      const oy = boss.y + Math.sin(orb.angle) * (orb.dist * 0.56);
      ctx.shadowColor = orb.hitFlash > 0 ? '#FFFFFF' : boss.accent;
      ctx.shadowBlur = 14;
      ctx.fillStyle = orb.hitFlash > 0 ? '#FFFFFF' : '#0f172a';
      ctx.strokeStyle = orb.hitFlash > 0 ? '#FFFFFF' : boss.accent;
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.arc(ox, oy, orb.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Tiny inner core
      ctx.fillStyle = boss.accent;
      ctx.beginPath();
      ctx.arc(ox, oy, 5 + orb.hp * 1.2, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  private renderAimGuide(ctx: CanvasRenderingContext2D): void {
    if (this.phase !== 'PLAYING') return;
    const attached = this.balls.find((b) => b.attached);
    if (!attached) return;

    const aimRatio = (attached.x - ARENA_W / 2) / (ARENA_W / 2);
    const angle = -Math.PI / 2 + Math.max(-0.52, Math.min(0.52, aimRatio * 0.42));
    const len = 105;

    ctx.save();
    ctx.strokeStyle = 'rgba(0, 240, 255, 0.48)';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 8]);
    ctx.beginPath();
    ctx.moveTo(attached.x, attached.y);
    ctx.lineTo(attached.x + Math.cos(angle) * len, attached.y + Math.sin(angle) * len);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  private renderPaddle(ctx: CanvasRenderingContext2D): void {
    const p = this.paddle;
    const scaleX = 1 + p.squash * 0.14;
    const scaleY = 1 - p.squash * 0.24;
    const drawW = p.w * scaleX;
    const drawH = p.h * scaleY;
    const x = p.x - drawW / 2;
    const y = p.y - drawH / 2 + p.squash * 3;
    const stunned = p.stunTimer > 0;
    const accent = stunned ? '#FF2E93' : this.laserTimer > 0 ? '#FFB800' : this.wideTimer > 0 ? '#39FF14' : '#00F0FF';

    ctx.save();
    ctx.shadowColor = p.hitFlash > 0.2 ? '#FFFFFF' : accent;
    ctx.shadowBlur = 16;

    // Main paddle hull
    ctx.beginPath();
    ctx.roundRect(x, y, drawW, drawH, 8);
    const grad = ctx.createLinearGradient(x, y, x, y + drawH);
    grad.addColorStop(0, p.hitFlash > 0.35 ? '#FFFFFF' : accent);
    grad.addColorStop(0.55, '#0f172a');
    grad.addColorStop(1, accent);
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.lineWidth = 1.6;
    ctx.strokeStyle = '#E2E8F0';
    ctx.stroke();

    // Central core strip
    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath();
    ctx.roundRect(p.x - drawW * 0.2, y + 3, drawW * 0.4, 4, 2);
    ctx.fill();

    // Mounted dual laser cannons when LASER active
    if (this.laserTimer > 0) {
      const offset = drawW * 0.39;
      ctx.fillStyle = '#FFB800';
      ctx.shadowColor = '#FFB800';
      ctx.shadowBlur = 10;
      for (const sx of [-1, 1]) {
        const cx = p.x + sx * offset;
        ctx.fillRect(cx - 4, y - 9, 8, 12);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(cx - 1.5, y - 11, 3, 5);
        ctx.fillStyle = '#FFB800';
      }
    }

    ctx.restore();
  }

  private renderBalls(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    for (const ball of this.balls) {
      const coreColor = ball.pierce ? '#C084FC' : '#00F0FF';

      // Ribbon afterimage trail
      if (ball.trail.length > 1) {
        for (let i = ball.trail.length - 1; i >= 0; i--) {
          const pt = ball.trail[i];
          const t = 1 - i / ball.trail.length;
          ctx.fillStyle = coreColor;
          ctx.globalAlpha = t * 0.34;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, ball.r * (0.35 + t * 0.58), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }

      // Outer glow halo
      ctx.shadowColor = coreColor;
      ctx.shadowBlur = ball.pierce ? 22 : 16;
      ctx.fillStyle = coreColor;
      ctx.beginPath();
      ctx.arc(ball.x, ball.y, ball.r, 0, Math.PI * 2);
      ctx.fill();

      // Hot white center
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(ball.x, ball.y, ball.r * 0.62, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private renderLasers(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.shadowColor = '#FFB800';
    ctx.shadowBlur = 12;
    for (const l of this.lasers) {
      ctx.fillStyle = '#FFB800';
      ctx.fillRect(l.x - l.w / 2, l.y, l.w, l.h);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(l.x - 1.2, l.y + 1, 2.4, l.h - 2);
    }
    ctx.restore();
  }

  private renderEnemyProjectiles(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    for (const proj of this.enemyProjectiles) {
      ctx.shadowColor = proj.color;
      ctx.shadowBlur = 14;
      ctx.fillStyle = proj.color;
      if (proj.kind === 'beam_shard') {
        const ang = Math.atan2(proj.vy, proj.vx);
        ctx.save();
        ctx.translate(proj.x, proj.y);
        ctx.rotate(ang);
        ctx.beginPath();
        ctx.moveTo(proj.r * 1.4, 0);
        ctx.lineTo(-proj.r, -proj.r * 0.7);
        ctx.lineTo(-proj.r * 0.5, 0);
        ctx.lineTo(-proj.r, proj.r * 0.7);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      } else {
        ctx.beginPath();
        ctx.arc(proj.x, proj.y, proj.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(proj.x, proj.y, proj.r * 0.45, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  private renderPowerUps(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 12px "JetBrains Mono", monospace';
    for (const cap of this.powerUps) {
      const meta = POWERUP_META[cap.type];
      const glow = 10 + Math.sin(cap.pulse) * 5;
      ctx.shadowColor = meta.color;
      ctx.shadowBlur = glow;
      ctx.fillStyle = '#0B1120';
      ctx.strokeStyle = meta.color;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.roundRect(cap.x - cap.w / 2, cap.y - cap.h / 2, cap.w, cap.h, 12);
      ctx.fill();
      ctx.stroke();

      ctx.shadowBlur = 0;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(meta.glyph, cap.x, cap.y + 0.5);
    }
    ctx.restore();
  }

  private renderShockwaves(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    for (const sw of this.shockwaves) {
      const alpha = Math.max(0, sw.life / sw.maxLife);
      ctx.strokeStyle = sw.color;
      ctx.globalAlpha = alpha * 0.85;
      ctx.lineWidth = sw.lineWidth * alpha;
      ctx.beginPath();
      ctx.arc(sw.x, sw.y, sw.r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  private renderParticles(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    for (const p of this.particles) {
      if (!p.active) continue;
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      if (p.kind === 'shard') {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.65);
        ctx.restore();
      } else {
        ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      }
    }
    ctx.restore();
  }

  private renderFloatingTexts(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const ft of this.floatingTexts) {
      const alpha = Math.max(0, Math.min(1, (ft.life / ft.maxLife) * 1.4));
      ctx.globalAlpha = alpha;
      ctx.font = `800 ${Math.round(15 * ft.scale)}px "Outfit", sans-serif`;
      ctx.shadowColor = ft.color;
      ctx.shadowBlur = 10;
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
    }
    ctx.restore();
  }
}
