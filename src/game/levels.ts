import type { BossArchetype, BossEntity, Brick, BrickKind, PowerUpType } from './types';

export const ARENA_W = 900;
export const ARENA_H = 680;
export const WALL_PAD = 18;

const COLS = 13;
const BRICK_GAP = 6;
const BRICK_W = Math.floor((ARENA_W - WALL_PAD * 2 - 24 - BRICK_GAP * (COLS - 1)) / COLS);
const BRICK_H = 24;
const GRID_LEFT = Math.floor((ARENA_W - (COLS * BRICK_W + (COLS - 1) * BRICK_GAP)) / 2);
const GRID_TOP = 88;

let nextBrickId = 1;

const PALETTE: Record<string, { color: string; glow: string }> = {
  cyan: { color: '#00F0FF', glow: 'rgba(0, 240, 255, 0.55)' },
  magenta: { color: '#FF2E93', glow: 'rgba(255, 46, 147, 0.55)' },
  amber: { color: '#FFB800', glow: 'rgba(255, 184, 0, 0.55)' },
  lime: { color: '#39FF14', glow: 'rgba(57, 255, 20, 0.5)' },
  violet: { color: '#B06BFF', glow: 'rgba(176, 107, 255, 0.55)' },
  rose: { color: '#FF5A79', glow: 'rgba(255, 90, 121, 0.55)' },
  steel: { color: '#64748B', glow: 'rgba(148, 163, 184, 0.35)' },
};

function makeBrick(
  col: number,
  row: number,
  kind: BrickKind,
  swatch: keyof typeof PALETTE,
  extraHp = 0,
  dropHint?: PowerUpType
): Brick {
  const pal = PALETTE[swatch];
  let hp = 1;
  let points = 100;
  if (kind === 'reinforced') {
    hp = 2 + extraHp;
    points = 200;
  } else if (kind === 'armored') {
    hp = 3 + extraHp;
    points = 350;
  } else if (kind === 'explosive') {
    hp = 1;
    points = 250;
  } else if (kind === 'steel') {
    hp = 999;
    points = 0;
  } else if (kind === 'shield') {
    hp = 2;
    points = 180;
  } else {
    hp = 1 + extraHp;
  }

  return {
    id: nextBrickId++,
    x: GRID_LEFT + col * (BRICK_W + BRICK_GAP),
    y: GRID_TOP + row * (BRICK_H + BRICK_GAP),
    w: BRICK_W,
    h: BRICK_H,
    hp,
    maxHp: hp,
    kind,
    color: pal.color,
    glow: pal.glow,
    points,
    hitFlash: 0,
    dropHint,
  };
}

export interface StageDefinition {
  name: string;
  isBoss: boolean;
  bricks: Brick[];
  boss: BossEntity | null;
  ballBaseSpeed: number;
}

export function isBossStageNumber(stage: number): boolean {
  return stage > 0 && stage % 5 === 0;
}

export function createBossForStage(stage: number): BossEntity {
  const tier = Math.floor(stage / 5); // 1 for stage 5, 2 for stage 10, 3 for stage 15...
  const cycleIndex = (tier - 1) % 3;
  const archetypes: BossArchetype[] = ['AEGIS_SENTINEL', 'PRISM_HYDRA', 'HYPER_CORE'];
  const archetype = archetypes[cycleIndex];

  const baseHp = 26 + (tier - 1) * 18;
  const w = archetype === 'PRISM_HYDRA' ? 210 : archetype === 'HYPER_CORE' ? 190 : 178;
  const h = archetype === 'HYPER_CORE' ? 92 : 78;

  const meta =
    archetype === 'AEGIS_SENTINEL'
      ? {
          name: tier > 3 ? `Aegis Sentinel ${tier}` : 'Aegis Sentinel',
          subtitle: 'Twin Beam Sweeper',
          color: '#FF2E93',
          accent: '#00F0FF',
          orbCount: 2,
          orbDist: 122,
        }
      : archetype === 'PRISM_HYDRA'
      ? {
          name: tier > 3 ? `Prism Hydra ${tier}` : 'Prism Hydra',
          subtitle: 'Radial Volley Core',
          color: '#B06BFF',
          accent: '#FFB800',
          orbCount: 3,
          orbDist: 138,
        }
      : {
          name: tier > 3 ? `Hyper Core ${tier}` : 'Hyper Core',
          subtitle: 'Overdrive Reactor',
          color: '#FFB800',
          accent: '#FF2E93',
          orbCount: 4,
          orbDist: 132,
        };

  return {
    archetype,
    name: meta.name,
    subtitle: meta.subtitle,
    x: ARENA_W / 2,
    y: 158,
    baseY: 158,
    w,
    h,
    hp: baseHp,
    maxHp: baseHp,
    phase: 1,
    vx: 118 + Math.min(90, (tier - 1) * 20),
    moveTime: 0,
    attackTimer: 2.0,
    attackIndex: 0,
    hitFlash: 0,
    dying: false,
    dyingTimer: 0,
    invulnTimer: 0,
    telegraphBeams: [],
    orbs: Array.from({ length: meta.orbCount }, (_, i) => ({
      angle: (i * Math.PI * 2) / meta.orbCount,
      dist: meta.orbDist,
      r: 17,
      hp: 3,
      maxHp: 3,
      respawnTimer: 0,
      hitFlash: 0,
    })),
    color: meta.color,
    accent: meta.accent,
    chargingVolley: 0,
    volleyTargetX: ARENA_W / 2,
    minionTimer: 8.5,
  };
}

export function createAttractBricks(): Brick[] {
  const bricks: Brick[] = [];
  const rows: (keyof typeof PALETTE)[] = ['magenta', 'violet', 'cyan', 'amber', 'lime'];
  for (let r = 0; r < 5; r++) {
    for (let c = 1; c < COLS - 1; c++) {
      if ((r === 0 || r === 4) && (c === 1 || c === COLS - 2)) continue;
      if (r === 2 && c === 6) {
        bricks.push(makeBrick(c, r, 'explosive', 'amber'));
      } else {
        bricks.push(makeBrick(c, r, r < 2 ? 'reinforced' : 'normal', rows[r]));
      }
    }
  }
  return bricks;
}

export function buildStage(stage: number): StageDefinition {
  const tier = Math.floor((stage - 1) / 5);
  const ballBaseSpeed = Math.min(620, 410 + (stage - 1) * 18);

  // Every 5th stage is a Boss Encounter
  if (isBossStageNumber(stage)) {
    const boss = createBossForStage(stage);
    const guardBricks: Brick[] = [];
    // Front low-altitude crystalline bunker bricks for juicy combo openings and power-up drops
    const drops: PowerUpType[] = ['MULTI', 'LASER', 'WIDE', 'SHIELD'];
    let dropIdx = 0;
    const guardCols = [1, 2, 4, 8, 10, 11];
    for (const c of guardCols) {
      guardBricks.push(
        makeBrick(c, 5, 'shield', c === 4 || c === 8 ? 'amber' : 'cyan', 0, drops[dropIdx++ % drops.length])
      );
    }
    guardBricks.push(makeBrick(6, 6, 'explosive', 'amber', 0, 'MULTI'));
    return {
      name: boss.name,
      isBoss: true,
      bricks: guardBricks,
      boss,
      ballBaseSpeed: Math.min(610, ballBaseSpeed + 10),
    };
  }

  const pattern = (stage - 1) % 5; // 0..3 for normal stages (4 is boss)
  const extraHp = Math.min(1, Math.floor(tier / 2));
  const bricks: Brick[] = [];

  if (pattern === 0) {
    // Stage 1, 6, 11...: Prism Gate (fast inviting chevron with early multi-ball & laser)
    const rowColors: (keyof typeof PALETTE)[] = ['magenta', 'violet', 'cyan', 'lime', 'amber'];
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < COLS; c++) {
        const dist = Math.abs(c - 6);
        if (r === 0 && dist > 4) continue;
        if (r === 4 && (dist < 2 || dist > 5)) continue;
        if (r === 2 && (c === 3 || c === 9)) {
          bricks.push(makeBrick(c, r, 'explosive', 'amber', 0, c === 3 ? 'MULTI' : 'LASER'));
        } else if (r === 1 && c === 6) {
          bricks.push(makeBrick(c, r, 'reinforced', 'magenta', extraHp, 'MULTI'));
        } else if (r === 0) {
          bricks.push(makeBrick(c, r, 'reinforced', rowColors[r], extraHp));
        } else {
          bricks.push(makeBrick(c, r, 'normal', rowColors[r], extraHp));
        }
      }
    }
    return {
      name: tier === 0 ? 'Prism Gate' : `Prism Gate ${tier + 1}`,
      isBoss: false,
      bricks,
      boss: null,
      ballBaseSpeed,
    };
  }

  if (pattern === 1) {
    // Stage 2, 7, 12...: Twin Pillars with explosive cores
    for (let r = 0; r < 6; r++) {
      for (let c = 0; c < COLS; c++) {
        if (c === 0 || c === 6 || c === 12) continue;
        if (r === 2 && (c === 3 || c === 9)) {
          bricks.push(makeBrick(c, r, 'explosive', 'amber', 0, c === 3 ? 'MULTI' : 'LASER'));
          continue;
        }
        if (r === 5 && (c === 2 || c === 10)) {
          bricks.push(makeBrick(c, r, 'normal', 'lime', 0, 'WIDE'));
          continue;
        }
        if (c <= 4 || c >= 8) {
          const isOuter = c === 1 || c === 5 || c === 7 || c === 11;
          bricks.push(
            makeBrick(
              c,
              r,
              isOuter ? 'reinforced' : 'normal',
              isOuter ? 'violet' : r % 2 === 0 ? 'cyan' : 'magenta',
              extraHp
            )
          );
        }
      }
    }
    return {
      name: tier === 0 ? 'Twin Pillars' : `Twin Pillars ${tier + 1}`,
      isBoss: false,
      bricks,
      boss: null,
      ballBaseSpeed,
    };
  }

  if (pattern === 2) {
    // Stage 3, 8, 13...: Diamond Vault
    const centerC = 6;
    const centerR = 3;
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < COLS; c++) {
        const manhattan = Math.abs(c - centerC) + Math.abs(r - centerR) * 1.6;
        if (manhattan <= 6.2) {
          if (r === centerR && c === centerC) {
            bricks.push(makeBrick(c, r, 'explosive', 'amber', 0, 'MULTI'));
          } else if (r === 5 && (c === 5 || c === 7)) {
            bricks.push(makeBrick(c, r, 'reinforced', 'amber', extraHp, c === 5 ? 'LASER' : 'SHIELD'));
          } else if (manhattan > 4.6) {
            bricks.push(makeBrick(c, r, 'armored', 'magenta', extraHp));
          } else if (manhattan > 2.6) {
            bricks.push(makeBrick(c, r, 'reinforced', 'cyan', extraHp));
          } else {
            bricks.push(makeBrick(c, r, 'normal', 'lime', extraHp));
          }
        }
      }
    }
    return {
      name: tier === 0 ? 'Diamond Vault' : `Diamond Vault ${tier + 1}`,
      isBoss: false,
      bricks,
      boss: null,
      ballBaseSpeed,
    };
  }

  // Stage 4, 9, 14...: Cascade Grid (with indestructible steel deflectors & chain relays)
  for (let r = 0; r < 7; r++) {
    for (let c = 0; c < COLS; c++) {
      if (r === 3 && (c === 2 || c === 10)) {
        bricks.push(makeBrick(c, r, 'steel', 'steel'));
        continue;
      }
      if (r === 1 && (c === 3 || c === 6 || c === 9)) {
        bricks.push(makeBrick(c, r, 'explosive', 'amber', 0, c === 6 ? 'MULTI' : 'LASER'));
        continue;
      }
      if (r === 6 && c % 2 === 1) continue;
      if (r === 0 && c % 2 === 0) {
        bricks.push(makeBrick(c, r, 'armored', 'rose', extraHp));
      } else if ((r + c) % 3 === 0) {
        bricks.push(makeBrick(c, r, 'reinforced', 'violet', extraHp));
      } else {
        const swatch: keyof typeof PALETTE =
          r < 2 ? 'magenta' : r < 4 ? 'cyan' : 'lime';
        bricks.push(
          makeBrick(c, r, 'normal', swatch, extraHp, r === 5 && c === 6 ? 'PIERCE' : undefined)
        );
      }
    }
  }
  return {
    name: tier === 0 ? 'Cascade Grid' : `Cascade Grid ${tier + 1}`,
    isBoss: false,
    bricks,
    boss: null,
    ballBaseSpeed,
  };
}
