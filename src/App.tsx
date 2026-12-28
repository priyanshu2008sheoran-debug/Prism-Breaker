import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { Volume2, VolumeX, Pause, Play, Trophy, RotateCcw, LogOut } from 'lucide-react';
import { auth, googleProvider } from './firebase';
import {
  clearCloudScores,
  fetchCloudScores,
  saveCloudScore,
  syncUserProfile,
} from './game/cloudSync';
import { PrismBreakerEngine } from './game/engine';
import {
  clearLeaderboard,
  getBestScore,
  loadLeaderboard,
  sanitizeInitials,
  saveLeaderboardEntry,
} from './game/leaderboard';
import type { HudSnapshot, LeaderboardEntry } from './game/types';
import { TitleLockup } from './components/TitleLockup';
import { LeaderboardModal } from './components/LeaderboardModal';
import { GoogleSignInButton } from './components/GoogleSignInButton';

const INITIAL_HUD: HudSnapshot = {
  phase: 'TITLE',
  score: 0,
  bestScore: 0,
  stage: 1,
  stageName: 'Prism Gate',
  lives: 3,
  combo: 0,
  multiplier: 1,
  maxCombo: 0,
  bossesDefeated: 0,
  bricksRemaining: 0,
  isBossStage: false,
  ballCount: 0,
  ballAttached: false,
  shieldActive: false,
  muted: false,
  powerUps: [],
  boss: null,
  lastStageBonus: 0,
  lastClearWasBoss: false,
  newHighScore: false,
};

function defaultInitialsForUser(user: User | null): string {
  if (!user) return 'ACE';
  const source = user.displayName || user.email?.split('@')[0] || 'ACE';
  return sanitizeInitials(source);
}

function getAuthErrorMessage(error: unknown): string {
  const code = (error as { code?: string })?.code || '';
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return '';
  }
  if (code === 'auth/popup-blocked') {
    return 'Popup blocked by browser. Please allow popups and try again.';
  }
  if (code === 'auth/unauthorized-domain') {
    return 'This domain is not authorized for Google Sign-In in Firebase yet.';
  }
  return 'Could not sign in with Google. Please try again.';
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<PrismBreakerEngine | null>(null);
  const initialsInputRef = useRef<HTMLInputElement | null>(null);

  const [hud, setHud] = useState<HudSnapshot>(() => ({
    ...INITIAL_HUD,
    bestScore: getBestScore(),
  }));
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>(() => loadLeaderboard());
  const [cloudLeaderboard, setCloudLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [cloudLoading, setCloudLoading] = useState(false);

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');
  const [avatarFailed, setAvatarFailed] = useState(false);

  const [showLeaderboard, setShowLeaderboard] = useState(false);
  const [initials, setInitials] = useState('ACE');
  const [savedEntryId, setSavedEntryId] = useState<string | null>(null);
  const [scoreSubmitted, setScoreSubmitted] = useState(false);
  const [savingScore, setSavingScore] = useState(false);

  // Mount isolated 60fps canvas simulation
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const engine = new PrismBreakerEngine(canvas, (snapshot) => {
      setHud(snapshot);
    });
    engineRef.current = engine;
    return () => {
      engine.destroy();
      engineRef.current = null;
    };
  }, []);

  // Auth readiness listener + profile/score sync
  const loadCloudData = useCallback(async (signedInUser: User) => {
    setCloudLoading(true);
    try {
      await syncUserProfile(signedInUser);
      const scores = await fetchCloudScores(signedInUser.uid);
      setCloudLeaderboard(scores);
    } catch (error) {
      console.error('Failed to sync player profile/scores:', error);
    } finally {
      setCloudLoading(false);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      setAvatarFailed(false);
      if (nextUser) {
        setInitials(defaultInitialsForUser(nextUser));
        void loadCloudData(nextUser);
      } else {
        setCloudLeaderboard([]);
      }
    });
    return unsubscribe;
  }, [loadCloudData]);

  // Reset score submission state when leaving GAME_OVER
  useEffect(() => {
    if (hud.phase !== 'GAME_OVER') {
      setScoreSubmitted(false);
      setSavedEntryId(null);
      setSavingScore(false);
    } else if ((hud.newHighScore || Boolean(user)) && hud.score > 0 && !scoreSubmitted) {
      const id = window.setTimeout(() => initialsInputRef.current?.focus(), 60);
      return () => window.clearTimeout(id);
    }
  }, [hud.phase, hud.newHighScore, hud.score, scoreSubmitted, user]);

  // Title screen keyboard start shortcut (Enter / Space) & Escape to close leaderboard
  useEffect(() => {
    if (showLeaderboard) {
      const onEsc = (e: KeyboardEvent) => {
        if (e.code === 'Escape') {
          e.preventDefault();
          setShowLeaderboard(false);
        }
      };
      window.addEventListener('keydown', onEsc);
      return () => window.removeEventListener('keydown', onEsc);
    }
    if (hud.phase !== 'TITLE') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        engineRef.current?.startNewGame(1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [hud.phase, showLeaderboard]);

  const handleGoogleSignIn = async () => {
    setAuthError('');
    setAuthLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      const msg = getAuthErrorMessage(error);
      if (msg) setAuthError(msg);
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    setAuthError('');
    try {
      await signOut(auth);
    } catch (error) {
      console.error('Sign out failed:', error);
    }
  };

  const handleStart = (startStage = 1) => {
    setShowLeaderboard(false);
    engineRef.current?.startNewGame(startStage);
  };

  const handleOpenLeaderboard = () => {
    setLeaderboard(loadLeaderboard());
    if (user) {
      void fetchCloudScores(user.uid)
        .then((scores) => setCloudLeaderboard(scores))
        .catch((err) => console.error('Cloud leaderboard refresh failed:', err));
    }
    setShowLeaderboard(true);
  };

  const handleSaveScore = async (e: React.FormEvent) => {
    e.preventDefault();
    if (scoreSubmitted || savingScore || hud.score <= 0) return;
    setSavingScore(true);
    const clean = sanitizeInitials(initials);

    // Always save locally
    const updatedLocal = saveLeaderboardEntry({
      initials: clean,
      score: hud.score,
      stage: hud.stage,
      maxCombo: hud.maxCombo,
      bossesDefeated: hud.bossesDefeated,
    });
    const newestLocal = updatedLocal.find(
      (entry) => entry.score === hud.score && entry.initials === clean
    );
    setLeaderboard(updatedLocal);
    setSavedEntryId(newestLocal?.id ?? null);

    // Also sync to Firestore when signed in
    if (user) {
      try {
        const cloudEntry = await saveCloudScore(user, {
          initials: clean,
          score: hud.score,
          stage: hud.stage,
          maxCombo: hud.maxCombo,
          bossesDefeated: hud.bossesDefeated,
        });
        if (cloudEntry) {
          setSavedEntryId(cloudEntry.id);
          const refreshed = await fetchCloudScores(user.uid);
          setCloudLeaderboard(refreshed);
        }
      } catch (error) {
        console.error('Failed to save cloud score:', error);
      }
    }

    setScoreSubmitted(true);
    setSavingScore(false);
    engineRef.current?.refreshBestScore();
  };

  const handleClearLocalLeaderboard = () => {
    clearLeaderboard();
    setLeaderboard([]);
    setSavedEntryId(null);
    engineRef.current?.refreshBestScore();
  };

  const handleClearCloudLeaderboard = async () => {
    if (!user) return;
    try {
      await clearCloudScores(user.uid);
      setCloudLeaderboard([]);
      setSavedEntryId(null);
    } catch (error) {
      console.error('Failed to clear cloud scores:', error);
    }
  };

  const canSaveScore = (hud.newHighScore || Boolean(user)) && hud.score > 0;
  const isPlayingOrOverlay = hud.phase !== 'TITLE';
  const displayName = user?.displayName || user?.email?.split('@')[0] || 'Player';
  const cloudBest = cloudLeaderboard.length > 0 ? cloudLeaderboard[0].score : 0;
  const displayedBest = Math.max(hud.bestScore, cloudBest);

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#05070e] text-slate-100">
      {/* Isolated Full-Viewport Game Canvas */}
      <canvas
        ref={canvasRef}
        className="block w-full h-full cursor-crosshair"
        aria-label="Prism Breaker game arena"
      />

      {/* Subtle atmospheric scanline texture (pointer-events-none, no backdrop-filter) */}
      <div className="scanline-overlay pointer-events-none absolute inset-0 opacity-60" />

      {/* Top Perimeter HUD — shown during active gameplay, paused, or stage clear */}
      {isPlayingOrOverlay && (
        <header className="pointer-events-none fixed inset-x-0 top-0 z-20 flex h-14 items-center justify-between gap-4 px-4 sm:px-6">
          {/* Left: Score & Combo */}
          <div className="flex items-baseline gap-4 min-w-0">
            <div className="flex flex-col leading-none">
              <span className="text-[11px] font-medium text-slate-400">Score</span>
              <span className="font-mono text-lg sm:text-xl font-bold text-white tabular-nums">
                {hud.score.toLocaleString()}
              </span>
            </div>
            <div className="hidden sm:flex flex-col leading-none">
              <span className="text-[11px] font-medium text-slate-400">Best</span>
              <span className="font-mono text-sm font-bold text-cyan-300 tabular-nums">
                {Math.max(displayedBest, hud.score).toLocaleString()}
              </span>
            </div>
            {hud.combo > 1 && (
              <div className="flex flex-col leading-none">
                <span className="text-[11px] font-medium text-amber-300">Combo</span>
                <span className="font-mono text-sm font-bold text-amber-300 tabular-nums">
                  {hud.combo} ({hud.multiplier}x)
                </span>
              </div>
            )}
          </div>

          {/* Center: Stage / Boss HP */}
          <div className="flex flex-col items-center justify-center min-w-0 flex-1 max-w-sm">
            {hud.boss ? (
              <div className="w-full max-w-[260px] flex flex-col items-center gap-1">
                <div className="flex w-full items-baseline justify-between gap-2 text-xs font-semibold">
                  <span className="truncate text-fuchsia-300">{hud.boss.name}</span>
                  <span className="font-mono text-slate-200 tabular-nums shrink-0">
                    {hud.boss.hp}/{hud.boss.maxHp}
                  </span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-900 border border-slate-700/90">
                  <div
                    className="h-full transition-transform duration-100 origin-left"
                    style={{
                      transform: `scaleX(${Math.max(0, hud.boss.hp / hud.boss.maxHp)})`,
                      backgroundColor: hud.boss.color,
                    }}
                  />
                </div>
              </div>
            ) : (
              <div className="flex items-baseline gap-2 text-sm whitespace-nowrap">
                <span className="font-mono font-bold text-cyan-300 tabular-nums">
                  Stage {hud.stage}
                </span>
                <span className="hidden md:inline text-slate-500" aria-hidden="true">·</span>
                <span className="hidden md:inline text-slate-300 font-medium">
                  {hud.stageName}
                </span>
              </div>
            )}
          </div>

          {/* Right: Lives & Utility Controls */}
          <div className="flex items-center gap-3 shrink-0">
            <div className="flex items-center gap-1.5" aria-label={`${hud.lives} lives remaining`}>
              {Array.from({ length: Math.max(3, hud.lives) }, (_, idx) => (
                <span
                  key={idx}
                  className={
                    idx < hud.lives
                      ? 'h-2.5 w-2.5 rotate-45 bg-cyan-300 shadow-[0_0_8px_rgba(0,240,255,0.8)]'
                      : 'h-2.5 w-2.5 rotate-45 border border-slate-600 bg-transparent'
                  }
                />
              ))}
            </div>

            <div className="pointer-events-auto flex items-center gap-1">
              <button
                type="button"
                onClick={() => engineRef.current?.toggleMute()}
                aria-label={hud.muted ? 'Unmute audio' : 'Mute audio'}
                className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-300 hover:bg-slate-800/90 hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
              >
                {hud.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.togglePause()}
                aria-label={hud.phase === 'PAUSED' ? 'Resume game' : 'Pause game'}
                className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-300 hover:bg-slate-800/90 hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
              >
                {hud.phase === 'PAUSED' ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
              </button>
            </div>
          </div>
        </header>
      )}

      {/* Active Power-Up Timers — compact left-perimeter stack, zero playfield occlusion */}
      {hud.phase === 'PLAYING' && (hud.powerUps.length > 0 || hud.shieldActive) && (
        <div className="pointer-events-none fixed left-4 top-16 z-20 flex flex-col gap-2">
          {hud.powerUps.map((pu) => (
            <div key={pu.type} className="w-28 flex flex-col gap-1">
              <div className="flex items-center justify-between text-[11px] font-semibold">
                <span style={{ color: pu.color }}>{pu.label}</span>
                <span className="font-mono text-slate-300 tabular-nums">
                  {Math.ceil(pu.remaining)}s
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-900/90">
                <div
                  className="h-full origin-left"
                  style={{
                    transform: `scaleX(${Math.max(0, pu.remaining / pu.duration)})`,
                    backgroundColor: pu.color,
                  }}
                />
              </div>
            </div>
          ))}
          {hud.shieldActive && (
            <div className="text-[11px] font-semibold text-cyan-300">
              Shield Active
            </div>
          )}
        </div>
      )}

      {/* Subtle launch prompt when ball rests on paddle */}
      {hud.phase === 'PLAYING' && hud.ballAttached && (
        <div className="pointer-events-none fixed inset-x-0 bottom-4 z-20 flex justify-center">
          <span className="text-xs font-medium tracking-wide text-slate-300">
            Click or press Space to launch
          </span>
        </div>
      )}

      {/* TITLE SCREEN OVERLAY over Live Autonomous Attract Canvas */}
      {hud.phase === 'TITLE' && (
        <div className="fixed inset-0 z-30 flex flex-col items-center justify-center px-6 arcade-vignette">
          {/* Top-right compact account & audio controls */}
          <div className="fixed top-4 right-4 z-40 flex items-center gap-2">
            {authReady && (
              user ? (
                <div className="flex items-center gap-2 rounded-lg border border-slate-700/80 bg-[#070b16]/90 pl-2 pr-1.5 py-1">
                  {user.photoURL && !avatarFailed ? (
                    <img
                      src={user.photoURL}
                      alt={displayName}
                      referrerPolicy="no-referrer"
                      onError={() => setAvatarFailed(true)}
                      className="h-7 w-7 rounded-full object-cover"
                    />
                  ) : (
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-cyan-500/20 text-xs font-bold text-cyan-200">
                      {displayName.charAt(0).toUpperCase()}
                    </span>
                  )}
                  <span className="hidden sm:inline max-w-[140px] truncate text-xs font-semibold text-slate-200">
                    {displayName}
                  </span>
                  <button
                    type="button"
                    onClick={handleSignOut}
                    aria-label="Sign out"
                    title="Sign out"
                    className="flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-slate-800 hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <GoogleSignInButton
                  compact
                  label="Sign in"
                  loading={authLoading}
                  onClick={handleGoogleSignIn}
                />
              )
            )}
            <button
              type="button"
              onClick={() => engineRef.current?.toggleMute()}
              aria-label={hud.muted ? 'Unmute audio' : 'Mute audio'}
              className="flex h-[42px] w-[42px] items-center justify-center rounded-lg border border-slate-700/70 bg-[#070b16]/85 text-slate-200 hover:border-cyan-400 hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              {hud.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
          </div>

          <div className="flex flex-col items-center gap-8 max-w-xl w-full text-center">
            <TitleLockup />

            {/* Primary CTA + Secondary actions */}
            <div className="flex flex-col items-center gap-3 w-full">
              <button
                type="button"
                onClick={() => handleStart(1)}
                className="min-h-[50px] px-12 py-3 rounded-lg bg-cyan-400 text-slate-950 text-base font-bold tracking-wide hover:bg-cyan-300 active:scale-[0.98] transition-all shadow-[0_0_28px_rgba(0,240,255,0.4)] whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                Start Game
              </button>

              <div className="flex flex-wrap items-center justify-center gap-3 mt-1">
                <button
                  type="button"
                  onClick={() => handleStart(5)}
                  className="min-h-[42px] px-5 py-2 rounded-lg border border-fuchsia-500/60 bg-[#0a0f1f]/90 text-fuchsia-200 text-sm font-semibold hover:bg-fuchsia-500/20 hover:border-fuchsia-400 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-fuchsia-400"
                >
                  Boss Stage 5
                </button>
                <button
                  type="button"
                  onClick={handleOpenLeaderboard}
                  className="min-h-[42px] flex items-center gap-2 px-5 py-2 rounded-lg border border-slate-700 bg-[#0a0f1f]/90 text-slate-200 text-sm font-semibold hover:border-amber-400/70 hover:text-white transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                >
                  <Trophy className="w-4 h-4 text-amber-400" aria-hidden="true" />
                  Leaderboard
                </button>
              </div>
            </div>

            {authError && (
              <p className="text-xs font-medium text-rose-300" role="alert">
                {authError}
              </p>
            )}

            {/* Best score unboxed metadata line */}
            {displayedBest > 0 && (
              <div className="flex items-center gap-2 text-xs text-slate-300 font-mono tabular-nums">
                <span>Best Score</span>
                <span aria-hidden="true">·</span>
                <span className="text-cyan-300 font-bold">
                  {displayedBest.toLocaleString()}
                </span>
              </div>
            )}

            {/* Single flat control-hint line */}
            <p className="text-xs sm:text-sm text-slate-400 tracking-wide">
              Mouse / ← → Move · Space Launch &amp; Laser · P / Esc Pause
            </p>
          </div>
        </div>
      )}

      {/* STAGE CLEAR BRIEF OVERLAY */}
      {hud.phase === 'STAGE_CLEAR' && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/55 px-4">
          <div className="w-full max-w-sm rounded-xl border border-cyan-400/50 bg-[#090e1d] px-8 py-7 text-center shadow-2xl">
            <p className="text-xs font-semibold tracking-wider text-cyan-300">
              {hud.lastClearWasBoss ? 'Boss Defeated' : `Stage ${hud.stage} Clear`}
            </p>
            <h2 className="mt-1.5 text-2xl font-extrabold text-white">
              {hud.stageName}
            </h2>
            <p className="mt-4 font-mono text-2xl font-bold text-amber-300 tabular-nums">
              +{hud.lastStageBonus.toLocaleString()}
            </p>
            {hud.lastClearWasBoss && (
              <p className="mt-1 text-xs font-medium text-lime-300">+1 Extra Life Earned</p>
            )}
            <button
              type="button"
              onClick={() => engineRef.current?.advanceNextStage()}
              className="mt-6 w-full min-h-[44px] rounded-lg bg-cyan-400 text-slate-950 font-bold text-sm hover:bg-cyan-300 transition-colors"
            >
              Next Stage
            </button>
          </div>
        </div>
      )}

      {/* PAUSED MODAL */}
      {hud.phase === 'PAUSED' && !showLeaderboard && (
        <div
          className="fixed inset-0 z-30 flex items-center justify-center bg-black/70 px-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pause-title"
        >
          <div className="w-full max-w-xs rounded-xl border border-slate-700 bg-[#0a0f1f] px-7 py-7 text-center shadow-2xl">
            <h2 id="pause-title" className="text-2xl font-bold text-white">
              Paused
            </h2>
            <p className="mt-1 text-xs font-mono text-slate-400 tabular-nums">
              Stage {hud.stage} · {hud.score.toLocaleString()} pts
            </p>
            <div className="mt-6 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => engineRef.current?.togglePause()}
                className="min-h-[44px] w-full rounded-lg bg-cyan-400 text-slate-950 font-bold text-sm hover:bg-cyan-300 transition-colors"
              >
                Resume
              </button>
              <button
                type="button"
                onClick={() => handleStart(1)}
                className="min-h-[44px] w-full rounded-lg border border-slate-700 text-slate-200 font-semibold text-sm hover:bg-slate-800 transition-colors"
              >
                Restart
              </button>
              <button
                type="button"
                onClick={handleOpenLeaderboard}
                className="min-h-[44px] w-full rounded-lg border border-slate-700 text-slate-200 font-semibold text-sm hover:bg-slate-800 transition-colors"
              >
                Leaderboard
              </button>
              {authReady && (
                user ? (
                  <button
                    type="button"
                    onClick={handleSignOut}
                    className="min-h-[42px] w-full rounded-lg border border-slate-800 text-slate-300 font-medium text-xs hover:bg-slate-800/70 transition-colors"
                  >
                    Sign out ({displayName})
                  </button>
                ) : (
                  <GoogleSignInButton
                    compact
                    onClick={handleGoogleSignIn}
                    loading={authLoading}
                    className="w-full"
                  />
                )
              )}
              <button
                type="button"
                onClick={() => engineRef.current?.returnToTitle()}
                className="min-h-[42px] w-full rounded-lg text-slate-400 font-medium text-sm hover:text-white hover:bg-slate-800/60 transition-colors"
              >
                Title Screen
              </button>
            </div>
          </div>
        </div>
      )}

      {/* GAME OVER MODAL */}
      {hud.phase === 'GAME_OVER' && !showLeaderboard && (
        <div
          className="fixed inset-0 z-30 flex items-center justify-center bg-black/78 px-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="gameover-title"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-700 bg-[#0a0f1f] px-7 py-7 shadow-2xl">
            <div className="text-center">
              <p className="text-xs font-semibold tracking-wider text-fuchsia-400">
                {hud.newHighScore && !scoreSubmitted ? 'New Local Record' : 'Run Complete'}
              </p>
              <h2 id="gameover-title" className="mt-1 text-3xl font-extrabold text-white">
                Game Over
              </h2>
            </div>

            {/* Clean stats strip */}
            <div className="mt-6 grid grid-cols-2 sm:grid-cols-4 gap-3 text-center border-y border-slate-800 py-4">
              <div>
                <div className="text-[11px] text-slate-400">Score</div>
                <div className="font-mono text-base font-bold text-cyan-300 tabular-nums">
                  {hud.score.toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-400">Stage</div>
                <div className="font-mono text-base font-bold text-white tabular-nums">
                  {hud.stage}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-400">Max Combo</div>
                <div className="font-mono text-base font-bold text-amber-300 tabular-nums">
                  {hud.maxCombo}x
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-400">Bosses</div>
                <div className="font-mono text-base font-bold text-fuchsia-300 tabular-nums">
                  {hud.bossesDefeated}
                </div>
              </div>
            </div>

            {/* Inline high-score initials form */}
            {canSaveScore && !scoreSubmitted && (
              <form onSubmit={handleSaveScore} className="mt-5 flex items-center gap-2.5">
                <label htmlFor="initials-input" className="sr-only">
                  Player Initials
                </label>
                <input
                  ref={initialsInputRef}
                  id="initials-input"
                  type="text"
                  maxLength={3}
                  value={initials}
                  onChange={(e) =>
                    setInitials(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3))
                  }
                  placeholder="ACE"
                  className="w-24 h-11 rounded-lg border border-cyan-400/70 bg-[#05070e] px-3 text-center font-mono text-lg font-bold tracking-[0.25em] text-white uppercase focus:outline-none focus:ring-2 focus:ring-cyan-400"
                />
                <button
                  type="submit"
                  disabled={savingScore}
                  className="flex-1 min-h-[44px] rounded-lg bg-amber-400 text-slate-950 font-bold text-sm hover:bg-amber-300 transition-colors whitespace-nowrap disabled:opacity-60"
                >
                  {savingScore ? 'Saving...' : user ? 'Save & Sync Score' : 'Save Score'}
                </button>
              </form>
            )}

            {scoreSubmitted && (
              <p className="mt-4 text-center text-xs font-medium text-lime-300">
                {user
                  ? 'Score saved locally and synced to your Google account.'
                  : 'Score saved to local leaderboard.'}
              </p>
            )}

            {authReady && !user && (
              <div className="mt-4 flex justify-center">
                <GoogleSignInButton
                  compact
                  label="Sign in to sync scores"
                  loading={authLoading}
                  onClick={handleGoogleSignIn}
                  className="w-full"
                />
              </div>
            )}

            {authError && (
              <p className="mt-2.5 text-center text-xs font-medium text-rose-300" role="alert">
                {authError}
              </p>
            )}

            {/* Primary replay controls */}
            <div className="mt-6 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => handleStart(1)}
                className="min-h-[46px] flex items-center justify-center gap-2 w-full rounded-lg bg-cyan-400 text-slate-950 font-bold text-sm hover:bg-cyan-300 transition-colors"
              >
                <RotateCcw className="w-4 h-4" aria-hidden="true" />
                Play Again
              </button>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={handleOpenLeaderboard}
                  className="min-h-[42px] rounded-lg border border-slate-700 text-slate-200 font-semibold text-sm hover:bg-slate-800 transition-colors"
                >
                  Leaderboard
                </button>
                <button
                  type="button"
                  onClick={() => engineRef.current?.returnToTitle()}
                  className="min-h-[42px] rounded-lg border border-slate-700 text-slate-300 font-semibold text-sm hover:bg-slate-800 transition-colors"
                >
                  Title Screen
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* LEADERBOARD MODAL */}
      {showLeaderboard && (
        <LeaderboardModal
          localEntries={leaderboard}
          cloudEntries={cloudLeaderboard}
          isSignedIn={Boolean(user)}
          cloudLoading={cloudLoading}
          authLoading={authLoading}
          highlightId={savedEntryId}
          onSignIn={handleGoogleSignIn}
          onClose={() => setShowLeaderboard(false)}
          onClearLocal={handleClearLocalLeaderboard}
          onClearCloud={handleClearCloudLeaderboard}
        />
      )}
    </div>
  );
}
