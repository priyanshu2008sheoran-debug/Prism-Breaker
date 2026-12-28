import { useState } from 'react';
import { Trophy, X, Trash2, Cloud, HardDrive } from 'lucide-react';
import type { LeaderboardEntry } from '../game/types';
import { GoogleSignInButton } from './GoogleSignInButton';

type LeaderboardTab = 'local' | 'cloud';

interface LeaderboardModalProps {
  localEntries: LeaderboardEntry[];
  cloudEntries: LeaderboardEntry[];
  isSignedIn: boolean;
  cloudLoading: boolean;
  authLoading: boolean;
  highlightId?: string | null;
  onSignIn: () => void;
  onClose: () => void;
  onClearLocal: () => void;
  onClearCloud: () => void;
}

export function LeaderboardModal({
  localEntries,
  cloudEntries,
  isSignedIn,
  cloudLoading,
  authLoading,
  highlightId,
  onSignIn,
  onClose,
  onClearLocal,
  onClearCloud,
}: LeaderboardModalProps) {
  const [tab, setTab] = useState<LeaderboardTab>(isSignedIn ? 'cloud' : 'local');
  const [confirmClear, setConfirmClear] = useState(false);

  const activeEntries = tab === 'cloud' ? cloudEntries : localEntries;

  const handleTabChange = (next: LeaderboardTab) => {
    setTab(next);
    setConfirmClear(false);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 px-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="leaderboard-title"
    >
      <div className="w-full max-w-lg rounded-xl border border-slate-700/80 bg-[#0a0f1f] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <Trophy className="w-5 h-5 text-amber-400" aria-hidden="true" />
            <h2
              id="leaderboard-title"
              className="text-lg font-bold tracking-wide text-slate-100"
            >
              High Scores
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close leaderboard"
            className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Segmented tab control */}
        <div className="px-6 pt-4">
          <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#05070e] border border-slate-800">
            <button
              type="button"
              onClick={() => handleTabChange('local')}
              className={`flex items-center justify-center gap-2 py-2 px-3 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                tab === 'local'
                  ? 'bg-slate-800 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <HardDrive className="w-3.5 h-3.5" aria-hidden="true" />
              This Device
            </button>
            <button
              type="button"
              onClick={() => handleTabChange('cloud')}
              className={`flex items-center justify-center gap-2 py-2 px-3 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                tab === 'cloud'
                  ? 'bg-slate-800 text-cyan-200'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Cloud className="w-3.5 h-3.5" aria-hidden="true" />
              Cloud Account
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="px-6 py-5 max-h-[55vh] overflow-y-auto">
          {tab === 'cloud' && !isSignedIn ? (
            <div className="py-10 text-center flex flex-col items-center gap-4">
              <div>
                <p className="text-base font-medium text-slate-200">
                  Sync your best runs across devices
                </p>
                <p className="mt-1 text-sm text-slate-400">
                  Sign in with Google to save and view your personal cloud scores.
                </p>
              </div>
              <GoogleSignInButton onClick={onSignIn} loading={authLoading} />
            </div>
          ) : tab === 'cloud' && cloudLoading ? (
            <div className="py-12 text-center text-sm text-slate-400">
              Loading cloud scores...
            </div>
          ) : activeEntries.length === 0 ? (
            <div className="py-12 text-center">
              <p className="text-base font-medium text-slate-300">
                {tab === 'cloud' ? 'No cloud scores yet.' : 'No local scores recorded yet.'}
              </p>
              <p className="mt-1.5 text-sm text-slate-400">
                Finish a run to save your first score.
              </p>
            </div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800 text-xs font-medium text-slate-400">
                  <th className="pb-2.5 w-12">Rank</th>
                  <th className="pb-2.5">Player</th>
                  <th className="pb-2.5 text-right">Stage</th>
                  <th className="pb-2.5 text-right">Combo</th>
                  <th className="pb-2.5 text-right">Score</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70 font-mono text-sm tabular-nums">
                {activeEntries.map((entry, idx) => {
                  const isHighlight = entry.id === highlightId;
                  const rankColor =
                    idx === 0
                      ? 'text-amber-300'
                      : idx === 1
                      ? 'text-cyan-300'
                      : idx === 2
                      ? 'text-fuchsia-300'
                      : 'text-slate-400';
                  return (
                    <tr
                      key={entry.id}
                      className={
                        isHighlight
                          ? 'bg-cyan-500/12 text-white'
                          : 'text-slate-200 hover:bg-slate-800/40'
                      }
                    >
                      <td className={`py-2.5 font-bold ${rankColor}`}>
                        #{idx + 1}
                      </td>
                      <td className="py-2.5 font-bold tracking-widest">
                        {entry.initials}
                      </td>
                      <td className="py-2.5 text-right text-slate-300">
                        {entry.stage}
                      </td>
                      <td className="py-2.5 text-right text-slate-300">
                        {entry.maxCombo}x
                      </td>
                      <td className="py-2.5 text-right font-bold text-cyan-200">
                        {entry.score.toLocaleString()}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-t border-slate-800 bg-[#070b16]">
          {activeEntries.length > 0 && (tab === 'local' || isSignedIn) ? (
            confirmClear ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (tab === 'cloud') onClearCloud();
                    else onClearLocal();
                    setConfirmClear(false);
                  }}
                  className="px-3 py-2 text-xs font-semibold rounded-lg bg-rose-600 text-white hover:bg-rose-500 transition-colors whitespace-nowrap"
                >
                  Confirm Clear
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="px-3 py-2 text-xs font-medium rounded-lg text-slate-300 hover:bg-slate-800 transition-colors whitespace-nowrap"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg text-slate-400 hover:text-rose-300 hover:bg-slate-800/70 transition-colors whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                {tab === 'cloud' ? 'Clear Cloud' : 'Clear Local'}
              </button>
            )
          ) : (
            <span className="text-xs text-slate-500">
              {tab === 'cloud' ? 'Private to your Google account' : 'Saved locally on this device'}
            </span>
          )}
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2.5 text-sm font-semibold rounded-lg bg-cyan-400 text-slate-950 hover:bg-cyan-300 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
