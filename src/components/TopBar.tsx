import { Upload } from 'lucide-react';
import { WorkspaceSection } from '../types/pdf';

interface TopBarProps {
  hasDocument: boolean;
  activeSection: WorkspaceSection;
  onSelectSection: (section: WorkspaceSection) => void;
  onUploadClick: () => void;
  onResetClick: () => void;
  onScrollToHowItWorks: () => void;
  onTrySample: () => void;
  isBusy: boolean;
}

export function TopBar({
  hasDocument,
  activeSection,
  onSelectSection,
  onUploadClick,
  onResetClick,
  onScrollToHowItWorks,
  onTrySample,
  isBusy,
}: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-[#E2E6EC] bg-white/95 backdrop-blur-sm">
      <div className="mx-auto flex h-16 max-w-[1400px] items-center justify-between gap-8 px-6">
        {/* Zone 1: Single text element wordmark */}
        <button
          type="button"
          onClick={onResetClick}
          className="font-display text-xl font-bold tracking-tight text-[#0F172A] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] focus-visible:ring-offset-2 rounded"
        >
          PageLens
        </button>

        {/* Zone 2: Clean single-line text navigation links */}
        <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#475569]">
          {hasDocument ? (
            <>
              <button
                type="button"
                onClick={() => onSelectSection('overview')}
                className={`whitespace-nowrap shrink-0 py-1 transition-colors cursor-pointer border-b-2 ${
                  activeSection === 'overview'
                    ? 'border-[#1D4ED8] text-[#0F172A]'
                    : 'border-transparent hover:text-[#0F172A]'
                }`}
              >
                Page Inspector
              </button>
              <button
                type="button"
                onClick={() => onSelectSection('gallery')}
                className={`whitespace-nowrap shrink-0 py-1 transition-colors cursor-pointer border-b-2 ${
                  activeSection === 'gallery'
                    ? 'border-[#1D4ED8] text-[#0F172A]'
                    : 'border-transparent hover:text-[#0F172A]'
                }`}
              >
                Image Index
              </button>
              <button
                type="button"
                onClick={onResetClick}
                className="whitespace-nowrap shrink-0 py-1 transition-colors cursor-pointer border-b-2 border-transparent hover:text-[#0F172A]"
              >
                Start Over
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={onUploadClick}
                className="whitespace-nowrap shrink-0 py-1 transition-colors cursor-pointer hover:text-[#0F172A]"
              >
                Inspector
              </button>
              <button
                type="button"
                onClick={onScrollToHowItWorks}
                className="whitespace-nowrap shrink-0 py-1 transition-colors cursor-pointer hover:text-[#0F172A]"
              >
                How It Works
              </button>
              <button
                type="button"
                onClick={onTrySample}
                disabled={isBusy}
                className="whitespace-nowrap shrink-0 py-1 transition-colors cursor-pointer hover:text-[#0F172A] disabled:opacity-50"
              >
                Sample PDF
              </button>
            </>
          )}
        </nav>

        {/* Zone 3: Single primary action */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onUploadClick}
            disabled={isBusy}
            className="inline-flex items-center gap-2 rounded-lg bg-[#1D4ED8] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#1E40AF] active:bg-[#1E3A8A] disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] focus-visible:ring-offset-2"
          >
            <Upload className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{hasDocument ? 'Open Another PDF' : 'Upload PDF'}</span>
          </button>
        </div>
      </div>
    </header>
  );
}
