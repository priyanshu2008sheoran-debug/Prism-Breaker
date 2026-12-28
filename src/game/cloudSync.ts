import type { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { sanitizeInitials } from './leaderboard';
import type { LeaderboardEntry } from './types';

export interface CloudProfile {
  ownerId: string;
  displayName: string;
  email: string;
  photoURL?: string;
  bestScore: number;
  highestStage: number;
  totalBossesDefeated: number;
}

function clampInt(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, Math.floor(value)));
}

function sanitizeDisplayName(user: User): string {
  const raw = (user.displayName || user.email?.split('@')[0] || 'Player').trim();
  return raw.slice(0, 60) || 'Player';
}

function sanitizeEmail(user: User): string {
  return (user.email || '').trim().slice(0, 120);
}

function sanitizePhotoUrl(user: User): string | undefined {
  const url = (user.photoURL || '').trim();
  if (!url) return undefined;
  return url.slice(0, 500);
}

function makeScoreDocId(): string {
  const rand = Math.random().toString(36).replace(/[^a-z0-9]/g, '').slice(0, 8);
  return `run_${Date.now()}_${rand}`;
}

export async function syncUserProfile(user: User): Promise<CloudProfile | null> {
  if (!user.emailVerified) return null;
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);

  const displayName = sanitizeDisplayName(user);
  const email = sanitizeEmail(user);
  const photoURL = sanitizePhotoUrl(user);

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const payload: Record<string, unknown> = {
        ownerId: user.uid,
        displayName,
        email,
        bestScore: 0,
        highestStage: 1,
        totalBossesDefeated: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (photoURL) payload.photoURL = photoURL;
      await setDoc(ref, payload);
      return {
        ownerId: user.uid,
        displayName,
        email,
        photoURL,
        bestScore: 0,
        highestStage: 1,
        totalBossesDefeated: 0,
      };
    }

    const existing = snap.data();
    const needsSync =
      existing.displayName !== displayName ||
      existing.email !== email ||
      (photoURL || undefined) !== (existing.photoURL || undefined);

    if (needsSync) {
      const updatePayload: Record<string, unknown> = {
        displayName,
        email,
        updatedAt: serverTimestamp(),
      };
      if (photoURL) {
        updatePayload.photoURL = photoURL;
      }
      await updateDoc(ref, updatePayload);
    }

    return {
      ownerId: user.uid,
      displayName,
      email,
      photoURL: photoURL || (typeof existing.photoURL === 'string' ? existing.photoURL : undefined),
      bestScore: typeof existing.bestScore === 'number' ? existing.bestScore : 0,
      highestStage: typeof existing.highestStage === 'number' ? existing.highestStage : 1,
      totalBossesDefeated:
        typeof existing.totalBossesDefeated === 'number' ? existing.totalBossesDefeated : 0,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchCloudScores(uid: string): Promise<LeaderboardEntry[]> {
  const path = `users/${uid}/scores`;
  try {
    const q = query(
      collection(db, 'users', uid, 'scores'),
      where('ownerId', '==', uid),
      limit(50)
    );
    const snap = await getDocs(q);
    const list: LeaderboardEntry[] = [];
    snap.forEach((docSnap) => {
      const data = docSnap.data();
      const createdAt = data.createdAt;
      const timestamp =
        createdAt instanceof Timestamp ? createdAt.toMillis() : Date.now();
      list.push({
        id: docSnap.id,
        initials: typeof data.initials === 'string' ? data.initials : 'ACE',
        score: typeof data.score === 'number' ? data.score : 0,
        stage: typeof data.stage === 'number' ? data.stage : 1,
        maxCombo: typeof data.maxCombo === 'number' ? data.maxCombo : 0,
        bossesDefeated: typeof data.bossesDefeated === 'number' ? data.bossesDefeated : 0,
        timestamp,
      });
    });
    return list
      .sort((a, b) => b.score - a.score || b.stage - a.stage)
      .slice(0, 10);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveCloudScore(
  user: User,
  params: {
    initials: string;
    score: number;
    stage: number;
    maxCombo: number;
    bossesDefeated: number;
  }
): Promise<LeaderboardEntry | null> {
  if (!user.emailVerified) return null;

  const cleanInitials = sanitizeInitials(params.initials);
  const score = clampInt(params.score, 0, 999999999);
  const stage = clampInt(params.stage, 1, 9999);
  const maxCombo = clampInt(params.maxCombo, 0, 99999);
  const bossesDefeated = clampInt(params.bossesDefeated, 0, 9999);

  // Guarantee parent profile doc exists before writing subcollection score
  const profile = await syncUserProfile(user);
  if (!profile) return null;

  const scoreId = makeScoreDocId();
  const scorePath = `users/${user.uid}/scores/${scoreId}`;

  try {
    await setDoc(doc(db, 'users', user.uid, 'scores', scoreId), {
      ownerId: user.uid,
      initials: cleanInitials,
      score,
      stage,
      maxCombo,
      bossesDefeated,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, scorePath);
  }

  const nextBest = Math.max(profile.bestScore, score);
  const nextStage = Math.max(profile.highestStage, stage);
  const nextBosses = clampInt(profile.totalBossesDefeated + bossesDefeated, 0, 9999);

  if (
    nextBest !== profile.bestScore ||
    nextStage !== profile.highestStage ||
    nextBosses !== profile.totalBossesDefeated
  ) {
    const profilePath = `users/${user.uid}`;
    try {
      await updateDoc(doc(db, 'users', user.uid), {
        bestScore: nextBest,
        highestStage: nextStage,
        totalBossesDefeated: nextBosses,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, profilePath);
    }
  }

  return {
    id: scoreId,
    initials: cleanInitials,
    score,
    stage,
    maxCombo,
    bossesDefeated,
    timestamp: Date.now(),
  };
}

export async function clearCloudScores(uid: string): Promise<void> {
  const path = `users/${uid}/scores`;
  try {
    const q = query(
      collection(db, 'users', uid, 'scores'),
      where('ownerId', '==', uid),
      limit(50)
    );
    const snap = await getDocs(q);
    if (snap.empty) return;
    const batch = writeBatch(db);
    snap.forEach((docSnap) => {
      batch.delete(docSnap.ref);
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
