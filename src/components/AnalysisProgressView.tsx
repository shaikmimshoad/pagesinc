import { FileSearch, X } from 'lucide-react';
import { AnalysisProgress } from '../types/pdf';

interface AnalysisProgressViewProps {
  progress: AnalysisProgress;
  onCancel: () => void;
}

export function AnalysisProgressView({ progress, onCancel }: AnalysisProgressViewProps) {
  const pct =
    progress.totalPages > 0
      ? Math.round((progress.currentPage / progress.totalPages) * 100)
      : 0;

  return (
    <div className="mx-auto max-w-[640px] px-6 py-24">
      <div className="rounded-xl border border-[#E2E6EC] bg-white p-8">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-[#EFF6FF] text-[#1D4ED8]">
              <FileSearch className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-lg font-semibold text-[#0F172A]">
                {progress.phase === 'loading' ? 'Opening PDF document' : 'Scanning pages for images'}
              </h2>
              <p className="text-sm text-[#64748B] truncate">{progress.fileName}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onCancel}
            className="inline-flex items-center gap-1 rounded-md border border-[#E2E6EC] px-3 py-1.5 text-xs font-medium text-[#475569] hover:text-[#0F172A] hover:bg-[#F8FAFC] cursor-pointer whitespace-nowrap shrink-0"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Cancel</span>
          </button>
        </div>

        <div className="mt-7 space-y-2.5">
          <div className="h-2 w-full overflow-hidden rounded-full bg-[#E2E6EC]">
            <div
              className="h-full rounded-full bg-[#1D4ED8] transition-all duration-150"
              style={{ width: progress.phase === 'loading' ? '12%' : `${Math.max(4, pct)}%` }}
            />
          </div>
          <div className="flex items-center justify-between font-mono text-xs text-[#64748B] tabular-nums">
            <span>
              {progress.phase === 'loading'
                ? 'Reading document structure...'
                : `Page ${progress.currentPage} of ${progress.totalPages}`}
            </span>
            <span>{progress.phase === 'loading' ? '' : `${pct}%`}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
