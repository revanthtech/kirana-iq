import { RefreshCw, AlertCircle } from 'lucide-react';

export function LoadingState({ label = 'Loading...' }) {
  return (
    <div className="flex items-center justify-center gap-2 py-6 text-xs text-slate-500">
      <RefreshCw className="h-4 w-4 animate-spin text-slate-400" />
      <span>{label}</span>
    </div>
  );
}

export function ErrorBanner({ message, onRetry }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
      <div className="flex items-center gap-2 min-w-0">
        <AlertCircle className="h-4 w-4 flex-shrink-0" />
        <span className="truncate">{message}</span>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="px-2.5 py-1 rounded-md border border-rose-200 bg-white text-rose-700 font-medium hover:bg-rose-100 transition-colors cursor-pointer"
        >
          Retry
        </button>
      )}
    </div>
  );
}
