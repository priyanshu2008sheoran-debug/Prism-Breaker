import type { LeaderboardEntry } from './types';

const STORAGE_KEY = 'prism_breaker_leaderboard_v1';
const MAX_ENTRIES = 10;

export function loadLeaderboard(): LeaderboardEntry[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is LeaderboardEntry =>
          item &&
          typeof item.id === 'string' &&
          typeof item.initials === 'string' &&
          typeof item.score === 'number' &&
          typeof item.stage === 'number'
      )
      .sort((a, b) => b.score - a.score)
      .slice(0, MAX_ENTRIES);
  } catch {
    return [];
  }
}

export function getBestScore(): number {
  const entries = loadLeaderboard();
  return entries.length > 0 ? entries[0].score : 0;
}

export function qualifiesForLeaderboard(score: number): boolean {
  if (score <= 0) return false;
  const entries = loadLeaderboard();
  if (entries.length < MAX_ENTRIES) return true;
  return score > entries[entries.length - 1].score;
}

export function sanitizeInitials(raw: string): string {
  const cleaned = raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3);
  return cleaned || 'ACE';
}

export function saveLeaderboardEntry(params: {
  initials: string;
  score: number;
  stage: number;
  maxCombo: number;
  bossesDefeated: number;
}): LeaderboardEntry[] {
  const entries = loadLeaderboard();
  const entry: LeaderboardEntry = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    initials: sanitizeInitials(params.initials),
    score: Math.max(0, Math.floor(params.score)),
    stage: Math.max(1, Math.floor(params.stage)),
    maxCombo: Math.max(0, Math.floor(params.maxCombo)),
    bossesDefeated: Math.max(0, Math.floor(params.bossesDefeated)),
    timestamp: Date.now(),
  };
  const updated = [...entries, entry]
    .sort((a, b) => b.score - a.score || b.stage - a.stage)
    .slice(0, MAX_ENTRIES);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
  } catch {
    // ignore storage errors
  }
  return updated;
}

export function clearLeaderboard(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}
