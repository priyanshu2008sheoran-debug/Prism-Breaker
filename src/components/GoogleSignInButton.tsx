import { Loader2 } from 'lucide-react';

interface GoogleSignInButtonProps {
  onClick: () => void;
  loading?: boolean;
  label?: string;
  compact?: boolean;
  className?: string;
}

export function GoogleSignInButton({
  onClick,
  loading = false,
  label = 'Sign in with Google',
  compact = false,
  className = '',
}: GoogleSignInButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={loading}
      className={`inline-flex items-center justify-center gap-2.5 rounded-lg border border-slate-700/90 bg-[#0a0f1f]/95 text-slate-100 font-semibold hover:border-cyan-400/80 hover:bg-[#101830] active:scale-[0.99] transition-all whitespace-nowrap shrink-0 disabled:opacity-60 disabled:cursor-wait focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
        compact ? 'min-h-[42px] px-3.5 py-2 text-xs sm:text-sm' : 'min-h-[44px] px-5 py-2.5 text-sm'
      } ${className}`}
    >
      {loading ? (
        <Loader2 className="w-4 h-4 animate-spin text-cyan-300" aria-hidden="true" />
      ) : (
        <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" aria-hidden="true">
          <path
            fill="#EA4335"
            d="M12 10.2v3.9h5.5c-.2 1.3-1.5 3.8-5.5 3.8-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.9 1.5l2.6-2.5C16.8 3.3 14.6 2.4 12 2.4 6.7 2.4 2.4 6.7 2.4 12S6.7 21.6 12 21.6c5.5 0 9.2-3.9 9.2-9.4 0-.6-.1-1.1-.2-1.6H12z"
          />
          <path
            fill="#34A853"
            d="M3.5 7.4l3.2 2.3C7.5 7.6 9.6 6 12 6c1.9 0 3.1.8 3.9 1.5l2.6-2.5C16.8 3.3 14.6 2.4 12 2.4c-3.7 0-6.9 2.1-8.5 5z"
          />
          <path
            fill="#FBBC05"
            d="M12 21.6c2.6 0 4.8-.9 6.4-2.3l-3-2.4c-.8.6-1.9 1-3.4 1-2.6 0-4.8-1.7-5.6-4.1l-3.2 2.5c1.6 3.2 4.9 5.3 8.8 5.3z"
          />
          <path
            fill="#4285F4"
            d="M21.2 12.2c0-.6-.1-1.1-.2-1.6H12v3.9h5.5c-.3 1.2-1 2.2-2.1 2.9l3 2.4c1.8-1.6 2.8-4.1 2.8-7.6z"
          />
        </svg>
      )}
      <span>{loading ? 'Signing in...' : label}</span>
    </button>
  );
}
