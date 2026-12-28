export type GamePhase =
  | 'TITLE'
  | 'PLAYING'
  | 'PAUSED'
  | 'STAGE_CLEAR'
  | 'GAME_OVER';

export type BrickKind = 'normal' | 'reinforced' | 'armored' | 'explosive' | 'steel' | 'shield';

export type PowerUpType = 'MULTI' | 'LASER' | 'WIDE' | 'SHIELD' | 'PIERCE';

export interface Brick {
  id: number;
  x: number;
  y: number;
  w: number;
  h: number;
  hp: number;
  maxHp: number;
  kind: BrickKind;
  color: string;
  glow: string;
  points: number;
  hitFlash: number;
  dropHint?: PowerUpType;
  vx?: number;
  minX?: number;
  maxX?: number;
}

export interface BallTrailPoint {
  x: number;
  y: number;
}

export interface Ball {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  speed: number;
  attached: boolean;
  attachOffset: number;
  pierce: boolean;
  trail: BallTrailPoint[];
  hitCooldown: number;
  stuckTimer: number;
}

export interface Paddle {
  x: number;
  y: number;
  w: number;
  baseW: number;
  targetW: number;
  h: number;
  vx: number;
  lastX: number;
  squash: number;
  hitFlash: number;
  laserCooldown: number;
  stunTimer: number;
}

export interface LaserBolt {
  x: number;
  y: number;
  vy: number;
  w: number;
  h: number;
  color: string;
}

export interface EnemyProjectile {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  color: string;
  kind: 'orb' | 'beam_shard';
}

export interface PowerUpCapsule {
  x: number;
  y: number;
  vy: number;
  w: number;
  h: number;
  type: PowerUpType;
  pulse: number;
}

export interface Particle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  kind: 'spark' | 'shard' | 'ember';
  rot: number;
  vrot: number;
}

export interface Shockwave {
  x: number;
  y: number;
  r: number;
  maxR: number;
  life: number;
  maxLife: number;
  color: string;
  lineWidth: number;
}

export interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
  scale: number;
}

export type BossArchetype = 'AEGIS_SENTINEL' | 'PRISM_HYDRA' | 'HYPER_CORE';

export interface TelegraphBeam {
  x: number;
  w: number;
  timer: number;
  duration: number;
  firing: boolean;
  fireDuration: number;
  color: string;
}

export interface BossShieldOrb {
  angle: number;
  dist: number;
  r: number;
  hp: number;
  maxHp: number;
  respawnTimer: number;
  hitFlash: number;
}

export interface BossEntity {
  archetype: BossArchetype;
  name: string;
  subtitle: string;
  x: number;
  y: number;
  baseY: number;
  w: number;
  h: number;
  hp: number;
  maxHp: number;
  phase: 1 | 2 | 3;
  vx: number;
  moveTime: number;
  attackTimer: number;
  attackIndex: number;
  hitFlash: number;
  dying: boolean;
  dyingTimer: number;
  invulnTimer: number;
  telegraphBeams: TelegraphBeam[];
  orbs: BossShieldOrb[];
  color: string;
  accent: string;
  chargingVolley: number;
  volleyTargetX: number;
  minionTimer: number;
}

export interface LeaderboardEntry {
  id: string;
  initials: string;
  score: number;
  stage: number;
  maxCombo: number;
  bossesDefeated: number;
  timestamp: number;
}

export interface ActivePowerUpHud {
  type: PowerUpType;
  label: string;
  remaining: number;
  duration: number;
  color: string;
}

export interface BossHud {
  name: string;
  hp: number;
  maxHp: number;
  phase: number;
  color: string;
}

export interface HudSnapshot {
  phase: GamePhase;
  score: number;
  bestScore: number;
  stage: number;
  stageName: string;
  lives: number;
  combo: number;
  multiplier: number;
  maxCombo: number;
  bossesDefeated: number;
  bricksRemaining: number;
  isBossStage: boolean;
  ballCount: number;
  ballAttached: boolean;
  shieldActive: boolean;
  muted: boolean;
  powerUps: ActivePowerUpHud[];
  boss: BossHud | null;
  lastStageBonus: number;
  lastClearWasBoss: boolean;
  newHighScore: boolean;
}

export const POWERUP_META: Record<
  PowerUpType,
  { label: string; glyph: string; color: string; duration: number }
> = {
  MULTI: { label: 'Multi-Ball', glyph: '×3', color: '#FF2E93', duration: 0 },
  LASER: { label: 'Laser', glyph: 'II', color: '#FFB800', duration: 12 },
  WIDE: { label: 'Wide', glyph: '↔', color: '#39FF14', duration: 14 },
  SHIELD: { label: 'Shield', glyph: '—', color: '#00F0FF', duration: 0 },
  PIERCE: { label: 'Pierce', glyph: '◆', color: '#A855F7', duration: 8 },
};
