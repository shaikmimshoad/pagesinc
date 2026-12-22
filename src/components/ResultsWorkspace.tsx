import { useEffect, useMemo, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import {
  Check,
  Copy,
  Download,
  FileText,
  Image as ImageIcon,
  LayoutGrid,
  List,
  ScanLine,
  Search,
  Square,
  Volume2,
} from 'lucide-react';
import {
  DetectionFilters,
  DocumentAnalysis,
  ListViewMode,
  PageFilterTab,
  WorkspaceSection,
} from '../types/pdf';
import {
  buildCaptionsCopyText,
  buildCsvReport,
  buildJsonReport,
  buildVerdictText,
  evaluatePage,
  formatBytes,
  formatDuration,
  formatPercent,
  summarizeFilteredReasons,
  triggerDownload,
} from '../lib/formatters';
import { PageInspector } from './PageInspector';
import { ImageGallery } from './ImageGallery';

interface ResultsWorkspaceProps {
  analysis: DocumentAnalysis;
  pdfDoc: PDFDocumentProxy;
  activeSection: WorkspaceSection;
  onSelectSection: (section: WorkspaceSection) => void;
}

const DEFAULT_FILTERS: DetectionFilters = {
  minDimensionPx: 24,
  includeMasks: false,
  includeSolidMasks: false,
  excludeRepeated: false,
  excludeBackgrounds: true,
  excludeTextOverlays: true,
  excludeThinDividers: true,
};

export function ResultsWorkspace({
  analysis,
  pdfDoc,
  activeSection,
  onSelectSection,
}: ResultsWorkspaceProps) {
  const [filters, setFilters] = useState<DetectionFilters>(DEFAULT_FILTERS);
  const [tab, setTab] = useState<PageFilterTab>('all');
  const [viewMode, setViewMode] = useState<ListViewMode>('grid');
  const [pageQuery, setPageQuery] = useState('');
  const [selectedPage, setSelectedPage] = useState<number>(1);
  const [focusedImageId, setFocusedImageId] = useState<string | null>(null);
  const [showBounds, setShowBounds] = useState(true);
  const [copied, setCopied] = useState(false);
  const [copiedCaptions, setCopiedCaptions] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);

  const canSpeak =
    typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';

  // Evaluate every page dynamically against current filter settings
  const summaries = useMemo(
    () => analysis.pages.map((page) => evaluatePage(page, filters)),
    [analysis.pages, filters]
  );

  const filteredBreakdown = useMemo(
    () => summarizeFilteredReasons(summaries),
    [summaries]
  );

  const verdict = useMemo(
    () => buildVerdictText(analysis, summaries),
    [analysis, summaries]
  );

  const totalMatchedImages = useMemo(
    () => summaries.reduce((sum, s) => sum + s.matchedImages.length, 0),
    [summaries]
  );

  const totalCaptionsFound = useMemo(
    () =>
      summaries.reduce(
        (sum, s) => sum + s.matchedImages.filter((i) => Boolean(i.captionText)).length,
        0
      ),
    [summaries]
  );

  const pagesWithImagesCount = verdict.pagesWithImages.length;
  const pagesWithoutImagesCount = analysis.pageCount - pagesWithImagesCount;

  // Pick the first page with images on initial document load
  useEffect(() => {
    const firstWithImage = analysis.pages.find((p) =>
      evaluatePage(p, DEFAULT_FILTERS).hasImages
    );
    setSelectedPage(firstWithImage ? firstWithImage.pageNumber : 1);
    setFocusedImageId(null);
    setTab('all');
    setPageQuery('');
  }, [analysis]);

  useEffect(() => {
    return () => {
      if (canSpeak) {
        window.speechSynthesis.cancel();
      }
    };
  }, [canSpeak, verdict.speakText]);

  const visibleSummaries = useMemo(() => {
    const q = pageQuery.trim();
    return summaries.filter((s) => {
      if (tab === 'with_images' && !s.hasImages) return false;
      if (tab === 'without_images' && s.hasImages) return false;
      if (q) {
        return String(s.page.pageNumber).includes(q);
      }
      return true;
    });
  }, [summaries, tab, pageQuery]);

  const activeSummary =
    summaries.find((s) => s.page.pageNumber === selectedPage) ?? summaries[0];

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(verdict.copyText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = verdict.copyText;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleCopyCaptions = async () => {
    const text = buildCaptionsCopyText(analysis, summaries);
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    setCopiedCaptions(true);
    setTimeout(() => setCopiedCaptions(false), 2000);
  };

  const handleToggleSpeak = () => {
    if (!canSpeak) return;
    if (isSpeaking) {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(verdict.speakText);
    utterance.rate = 0.98;
    utterance.onend = () => setIsSpeaking(false);
    utterance.onerror = () => setIsSpeaking(false);
    setIsSpeaking(true);
    window.speechSynthesis.speak(utterance);
  };

  const handleExportCsv = () => {
    const baseName = analysis.fileName.replace(/\.pdf$/i, '');
    const csv = buildCsvReport(analysis, summaries);
    triggerDownload(csv, `${baseName}-image-report.csv`, 'text/csv;charset=utf-8');
  };

  const handleExportJson = () => {
    const baseName = analysis.fileName.replace(/\.pdf$/i, '');
    const json = buildJsonReport(analysis, summaries, filters);
    triggerDownload(json, `${baseName}-image-report.json`, 'application/json');
  };

  const handleSelectPage = (pageNumber: number) => {
    setSelectedPage(pageNumber);
    setFocusedImageId(null);
  };

  const handleInspectFromGallery = (pageNumber: number, imageId: string) => {
    setSelectedPage(pageNumber);
    setFocusedImageId(imageId);
    setShowBounds(true);
    onSelectSection('overview');
  };

  const baseHasAnyRawImages = analysis.pages.some((p) => p.images.length > 0);

  const ignoredParts: string[] = [];
  if (filteredBreakdown.backgrounds > 0) {
    ignoredParts.push(
      `${filteredBreakdown.backgrounds} slide ${
        filteredBreakdown.backgrounds === 1 ? 'background' : 'backgrounds'
      }`
    );
  }
  if (filteredBreakdown.textOverlays > 0) {
    ignoredParts.push(
      `${filteredBreakdown.textOverlays} text ${
        filteredBreakdown.textOverlays === 1 ? 'shadow/overlay' : 'shadows/overlays'
      }`
    );
  }
  if (filteredBreakdown.thinDividers > 0) {
    ignoredParts.push(
      `${filteredBreakdown.thinDividers} thin ${
        filteredBreakdown.thinDividers === 1 ? 'divider' : 'dividers'
      }`
    );
  }
  if (filteredBreakdown.other > 0) {
    ignoredParts.push(`${filteredBreakdown.other} small/masked`);
  }

  return (
    <div className="mx-auto max-w-[1400px] px-6 py-8 space-y-6">
      {/* Verdict Banner */}
      <section className="rounded-xl border border-[#E2E6EC] bg-white p-6">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-5">
          <div className="space-y-2 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#64748B]">
              <span className="font-medium text-[#334155] truncate max-w-[36ch]">
                {analysis.fileName}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{formatBytes(analysis.fileSizeBytes)}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                Scanned in {formatDuration(analysis.durationMs)}
              </span>
            </div>

            <h1
              className="font-display text-2xl sm:text-[1.75rem] font-bold leading-tight tracking-tight text-[#0F172A] max-w-4xl"
              style={{ textWrap: 'balance' }}
            >
              {verdict.headline}
            </h1>

            {ignoredParts.length > 0 && (
              <p className="text-xs text-[#64748B]">
                Automatically ignored {ignoredParts.join(', ')}. Adjust filters below to include or
                review them.
              </p>
            )}
          </div>

          {/* Primary summary actions */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3.5 py-2 text-xs font-semibold text-[#0F172A] transition-colors hover:bg-[#F8FAFC] whitespace-nowrap cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-[#15803D]" aria-hidden="true" />
                  <span className="text-[#15803D]">Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5 text-[#475569]" aria-hidden="true" />
                  <span>Copy page list</span>
                </>
              )}
            </button>

            {totalCaptionsFound > 0 && (
              <button
                type="button"
                onClick={handleCopyCaptions}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3.5 py-2 text-xs font-semibold text-[#0F172A] transition-colors hover:bg-[#F8FAFC] whitespace-nowrap cursor-pointer"
              >
                {copiedCaptions ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[#15803D]" aria-hidden="true" />
                    <span className="text-[#15803D]">Copied captions</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5 text-[#15803D]" aria-hidden="true" />
                    <span>Copy captions ({totalCaptionsFound})</span>
                  </>
                )}
              </button>
            )}

            {canSpeak && (
              <button
                type="button"
                onClick={handleToggleSpeak}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  isSpeaking
                    ? 'border-[#1D4ED8] bg-[#EFF6FF] text-[#1D4ED8]'
                    : 'border-[#CBD5E1] bg-white text-[#0F172A] hover:bg-[#F8FAFC]'
                }`}
              >
                {isSpeaking ? (
                  <>
                    <Square className="h-3 w-3 fill-current" aria-hidden="true" />
                    <span>Stop</span>
                  </>
                ) : (
                  <>
                    <Volume2 className="h-3.5 w-3.5 text-[#475569]" aria-hidden="true" />
                    <span>Read aloud</span>
                  </>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3.5 py-2 text-xs font-semibold text-[#0F172A] transition-colors hover:bg-[#F8FAFC] whitespace-nowrap cursor-pointer"
            >
              <Download className="h-3.5 w-3.5 text-[#475569]" aria-hidden="true" />
              <span>CSV</span>
            </button>

            <button
              type="button"
              onClick={handleExportJson}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3.5 py-2 text-xs font-semibold text-[#0F172A] transition-colors hover:bg-[#F8FAFC] whitespace-nowrap cursor-pointer"
            >
              <Download className="h-3.5 w-3.5 text-[#475569]" aria-hidden="true" />
              <span>JSON</span>
            </button>
          </div>
        </div>

        {/* 4-column unboxed tabular summary strip */}
        <div className="mt-6 grid grid-cols-2 lg:grid-cols-4 gap-y-4 border-t border-[#E2E6EC] pt-5 lg:divide-x lg:divide-[#E2E6EC]">
          <div className="lg:pr-6">
            <p className="text-xs font-medium text-[#64748B]">Total pages</p>
            <p className="mt-1 font-mono text-2xl font-medium text-[#0F172A] tabular-nums">
              {analysis.pageCount}
            </p>
          </div>
          <div className="lg:px-6">
            <p className="text-xs font-medium text-[#64748B]">Pages with images</p>
            <p className="mt-1 font-mono text-2xl font-medium text-[#15803D] tabular-nums">
              {pagesWithImagesCount}
            </p>
          </div>
          <div className="lg:px-6">
            <p className="text-xs font-medium text-[#64748B]">Text or vector only</p>
            <p className="mt-1 font-mono text-2xl font-medium text-[#475569] tabular-nums">
              {pagesWithoutImagesCount}
            </p>
          </div>
          <div className="lg:pl-6">
            <p className="text-xs font-medium text-[#64748B]">Content images</p>
            <p className="mt-1 font-mono text-2xl font-medium text-[#1D4ED8] tabular-nums">
              {totalMatchedImages}
            </p>
          </div>
        </div>

        {/* Scannable visual page map strip */}
        <div className="mt-6 border-t border-[#E2E6EC] pt-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <p className="text-xs font-semibold text-[#334155]">
              Page Map — Click any page to inspect
            </p>
            <div className="flex items-center gap-4 text-xs text-[#64748B]">
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[#15803D]" aria-hidden="true" />
                Has images
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[#E2E8F0]" aria-hidden="true" />
                No images
              </span>
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {summaries.map((s) => {
              const isSelected = s.page.pageNumber === selectedPage && activeSection === 'overview';
              return (
                <button
                  key={s.page.pageNumber}
                  type="button"
                  onClick={() => {
                    handleSelectPage(s.page.pageNumber);
                    if (activeSection !== 'overview') onSelectSection('overview');
                  }}
                  title={`Page ${s.page.pageNumber}: ${
                    s.hasImages
                      ? `${s.matchedImages.length} ${
                          s.matchedImages.length === 1 ? 'image' : 'images'
                        }`
                      : 'No images'
                  }`}
                  className={`min-w-[36px] h-9 px-2 rounded-md font-mono text-xs font-medium tabular-nums transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] focus-visible:ring-offset-1 ${
                    s.hasImages
                      ? isSelected
                        ? 'bg-[#15803D] text-white ring-2 ring-[#1D4ED8] ring-offset-1'
                        : 'bg-[#DCFCE7] text-[#14532D] hover:bg-[#BBF7D0]'
                      : isSelected
                      ? 'bg-[#0F172A] text-white ring-2 ring-[#1D4ED8] ring-offset-1'
                      : 'bg-[#F1F5F9] text-[#64748B] hover:bg-[#E2E8F0] hover:text-[#0F172A]'
                  }`}
                >
                  {s.page.pageNumber}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Detection Controls & Filter Toolbar */}
      <div className="space-y-3 border-b border-[#E2E6EC] pb-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="inline-flex md:hidden items-center gap-1 rounded-lg bg-[#E9EDF2] p-1">
              <button
                type="button"
                onClick={() => onSelectSection('overview')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap cursor-pointer ${
                  activeSection === 'overview'
                    ? 'bg-white text-[#0F172A] shadow-sm'
                    : 'text-[#475569]'
                }`}
              >
                Pages
              </button>
              <button
                type="button"
                onClick={() => onSelectSection('gallery')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap cursor-pointer ${
                  activeSection === 'gallery'
                    ? 'bg-white text-[#0F172A] shadow-sm'
                    : 'text-[#475569]'
                }`}
              >
                Images ({totalMatchedImages})
              </button>
            </div>

            {activeSection === 'overview' && (
              <div className="inline-flex items-center gap-1 rounded-lg bg-[#E9EDF2] p-1">
                <button
                  type="button"
                  onClick={() => setTab('all')}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer tabular-nums ${
                    tab === 'all'
                      ? 'bg-white text-[#0F172A] shadow-sm'
                      : 'text-[#475569] hover:text-[#0F172A]'
                  }`}
                >
                  All Pages ({analysis.pageCount})
                </button>
                <button
                  type="button"
                  onClick={() => setTab('with_images')}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer tabular-nums ${
                    tab === 'with_images'
                      ? 'bg-white text-[#0F172A] shadow-sm'
                      : 'text-[#475569] hover:text-[#0F172A]'
                  }`}
                >
                  With Images ({pagesWithImagesCount})
                </button>
                <button
                  type="button"
                  onClick={() => setTab('without_images')}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer tabular-nums ${
                    tab === 'without_images'
                      ? 'bg-white text-[#0F172A] shadow-sm'
                      : 'text-[#475569] hover:text-[#0F172A]'
                  }`}
                >
                  No Images ({pagesWithoutImagesCount})
                </button>
              </div>
            )}
          </div>

          {activeSection === 'overview' && (
            <div className="flex items-center gap-2.5 shrink-0">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#94A3B8]"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  inputMode="numeric"
                  value={pageQuery}
                  onChange={(e) => setPageQuery(e.target.value)}
                  placeholder="Jump to page #"
                  aria-label="Filter pages by number"
                  className="w-36 rounded-lg border border-[#CBD5E1] bg-white py-1.5 pl-8 pr-2.5 text-xs text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/15 tabular-nums"
                />
              </div>

              <div className="inline-flex rounded-lg border border-[#CBD5E1] bg-white p-0.5">
                <button
                  type="button"
                  onClick={() => setViewMode('grid')}
                  aria-label="Thumbnail grid view"
                  className={`rounded-md p-1.5 cursor-pointer ${
                    viewMode === 'grid'
                      ? 'bg-[#F1F5F9] text-[#0F172A]'
                      : 'text-[#64748B] hover:text-[#0F172A]'
                  }`}
                >
                  <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('table')}
                  aria-label="Table list view"
                  className={`rounded-md p-1.5 cursor-pointer ${
                    viewMode === 'table'
                      ? 'bg-[#F1F5F9] text-[#0F172A]'
                      : 'text-[#64748B] hover:text-[#0F172A]'
                  }`}
                >
                  <List className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Smart cleanup filters row */}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[#334155]">
          <label className="inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap select-none">
            <input
              type="checkbox"
              checked={filters.excludeBackgrounds}
              onChange={(e) =>
                setFilters((f) => ({ ...f, excludeBackgrounds: e.target.checked }))
              }
              className="h-3.5 w-3.5 rounded border-[#CBD5E1] text-[#1D4ED8] focus:ring-[#1D4ED8]"
            />
            <span>Ignore slide backgrounds</span>
          </label>

          <label className="inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap select-none">
            <input
              type="checkbox"
              checked={filters.excludeTextOverlays}
              onChange={(e) =>
                setFilters((f) => ({ ...f, excludeTextOverlays: e.target.checked }))
              }
              className="h-3.5 w-3.5 rounded border-[#CBD5E1] text-[#1D4ED8] focus:ring-[#1D4ED8]"
            />
            <span>Ignore text shadows & overlays</span>
          </label>

          <label className="inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap select-none">
            <input
              type="checkbox"
              checked={filters.excludeThinDividers}
              onChange={(e) =>
                setFilters((f) => ({ ...f, excludeThinDividers: e.target.checked }))
              }
              className="h-3.5 w-3.5 rounded border-[#CBD5E1] text-[#1D4ED8] focus:ring-[#1D4ED8]"
            />
            <span>Ignore thin dividers</span>
          </label>

          <label className="inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap select-none">
            <input
              type="checkbox"
              checked={filters.excludeRepeated}
              onChange={(e) =>
                setFilters((f) => ({ ...f, excludeRepeated: e.target.checked }))
              }
              className="h-3.5 w-3.5 rounded border-[#CBD5E1] text-[#1D4ED8] focus:ring-[#1D4ED8]"
            />
            <span>Hide repeated logos</span>
          </label>

          <label className="inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap select-none">
            <input
              type="checkbox"
              checked={filters.includeMasks}
              onChange={(e) =>
                setFilters((f) => ({ ...f, includeMasks: e.target.checked }))
              }
              className="h-3.5 w-3.5 rounded border-[#CBD5E1] text-[#1D4ED8] focus:ring-[#1D4ED8]"
            />
            <span>Include stencil masks</span>
          </label>

          <label className="inline-flex items-center gap-2 whitespace-nowrap">
            <span className="text-[#64748B]">Min size:</span>
            <select
              value={filters.minDimensionPx}
              onChange={(e) =>
                setFilters((f) => ({ ...f, minDimensionPx: Number(e.target.value) }))
              }
              className="rounded-md border border-[#CBD5E1] bg-white px-2 py-1 text-xs font-medium text-[#0F172A] cursor-pointer focus:border-[#1D4ED8] focus:outline-none"
            >
              <option value={0}>Any size</option>
              <option value={24}>≥ 24 px</option>
              <option value={64}>≥ 64 px</option>
              <option value={150}>≥ 150 px</option>
              <option value={300}>≥ 300 px</option>
            </select>
          </label>
        </div>
      </div>

      {/* Main Content Area */}
      {activeSection === 'gallery' ? (
        <ImageGallery
          summaries={summaries}
          onInspectImage={handleInspectFromGallery}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Page Grid or Table */}
          <div className="lg:col-span-7 xl:col-span-7">
            {visibleSummaries.length === 0 ? (
              <div className="rounded-xl border border-[#E2E6EC] bg-white px-6 py-16 text-center">
                <p className="text-base font-medium text-[#0F172A]">
                  No pages match this filter
                </p>
                <p className="mt-1 text-sm text-[#64748B]">
                  {baseHasAnyRawImages && tab === 'with_images'
                    ? 'Try turning off one of the ignore filters or lowering minimum size.'
                    : 'Switch tabs or clear the page search to view all pages.'}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setTab('all');
                    setPageQuery('');
                    setFilters(DEFAULT_FILTERS);
                  }}
                  className="mt-4 rounded-lg border border-[#CBD5E1] bg-white px-4 py-2 text-xs font-semibold text-[#0F172A] hover:bg-[#F8FAFC] cursor-pointer"
                >
                  Reset filters
                </button>
              </div>
            ) : viewMode === 'grid' ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                {visibleSummaries.map((s) => {
                  const isSelected = s.page.pageNumber === selectedPage;
                  return (
                    <button
                      key={s.page.pageNumber}
                      type="button"
                      onClick={() => handleSelectPage(s.page.pageNumber)}
                      className={`group flex flex-col rounded-xl border bg-white p-3 text-left transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] ${
                        isSelected
                          ? 'border-[#1D4ED8] ring-1 ring-[#1D4ED8]'
                          : 'border-[#E2E6EC] hover:border-[#94A3B8]'
                      }`}
                    >
                      <div
                        className="relative w-full overflow-hidden rounded border border-[#E2E6EC] bg-[#F8FAFC]"
                        style={{ aspectRatio: `${s.page.aspectRatio}` }}
                      >
                        {s.page.thumbnailUrl ? (
                          <img
                            src={s.page.thumbnailUrl}
                            alt={`Preview of page ${s.page.pageNumber}`}
                            className="h-full w-full object-contain bg-white"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-xs text-[#94A3B8]">
                            No preview
                          </div>
                        )}

                        {showBounds &&
                          s.matchedImages.map((img) => (
                            <div key={img.id} aria-hidden="true">
                              <div
                                style={{
                                  left: `${img.bbox.x * 100}%`,
                                  top: `${img.bbox.y * 100}%`,
                                  width: `${Math.max(0.02, img.bbox.width) * 100}%`,
                                  height: `${Math.max(0.02, img.bbox.height) * 100}%`,
                                }}
                                className="pointer-events-none absolute border border-[#1D4ED8] bg-[#1D4ED8]/15"
                              />
                              {img.captionBbox && (
                                <div
                                  style={{
                                    left: `${Math.max(0, img.captionBbox.x - 0.004) * 100}%`,
                                    top: `${Math.max(0, img.captionBbox.y - 0.003) * 100}%`,
                                    width: `${Math.min(1, img.captionBbox.width + 0.008) * 100}%`,
                                    height: `${Math.min(1, img.captionBbox.height + 0.006) * 100}%`,
                                  }}
                                  className="pointer-events-none absolute border border-[#15803D] bg-[#15803D]/15"
                                />
                              )}
                            </div>
                          ))}
                      </div>

                      <div className="mt-3 flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-medium text-[#0F172A] tabular-nums">
                          Page {s.page.pageNumber}
                        </span>
                        {s.isLikelyScan ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#B45309] whitespace-nowrap">
                            <ScanLine className="h-3 w-3" aria-hidden="true" />
                            <span>Scan</span>
                          </span>
                        ) : s.hasImages ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#15803D] whitespace-nowrap tabular-nums">
                            <ImageIcon className="h-3 w-3" aria-hidden="true" />
                            <span>
                              {s.matchedImages.length}{' '}
                              {s.matchedImages.length === 1 ? 'image' : 'images'}
                            </span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] text-[#64748B] whitespace-nowrap">
                            <FileText className="h-3 w-3" aria-hidden="true" />
                            <span>No image</span>
                          </span>
                        )}
                      </div>

                      {s.hasImages &&
                        s.matchedImages.some((img) => Boolean(img.captionText)) && (
                          <p
                            className="mt-1.5 text-[11px] text-[#15803D] truncate w-full"
                            title={s.matchedImages
                              .map((img) => img.captionText)
                              .filter(Boolean)
                              .join(' | ')}
                          >
                            {s.matchedImages
                              .map((img) => img.captionText)
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                        )}
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="overflow-hidden rounded-xl border border-[#E2E6EC] bg-white">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-[#E2E6EC] bg-[#FAFBFD] text-xs font-medium text-[#64748B]">
                        <th className="py-2.5 pl-4 pr-3">Page</th>
                        <th className="py-2.5 px-3">Result</th>
                        <th className="py-2.5 px-3">Text under images</th>
                        <th className="py-2.5 px-3 text-right">Images</th>
                        <th className="py-2.5 pl-3 pr-4 text-right">Coverage</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E6EC]">
                      {visibleSummaries.map((s) => {
                        const isSelected = s.page.pageNumber === selectedPage;
                        const maxCoverage = s.matchedImages.reduce(
                          (m, img) => Math.max(m, img.coverage),
                          0
                        );
                        const captionsText = s.matchedImages
                          .map((img) => img.captionText)
                          .filter((t): t is string => Boolean(t))
                          .join(' | ');
                        return (
                          <tr
                            key={s.page.pageNumber}
                            onClick={() => handleSelectPage(s.page.pageNumber)}
                            className={`h-11 transition-colors cursor-pointer ${
                              isSelected ? 'bg-[#EFF6FF]' : 'hover:bg-[#F8FAFC]'
                            }`}
                          >
                            <td className="py-2.5 pl-4 pr-3 font-mono text-xs font-medium text-[#0F172A] tabular-nums whitespace-nowrap">
                              Page {s.page.pageNumber}
                            </td>
                            <td className="py-2.5 px-3 text-xs whitespace-nowrap">
                              {s.isLikelyScan ? (
                                <span className="font-medium text-[#B45309]">Likely scan</span>
                              ) : s.hasImages ? (
                                <span className="font-medium text-[#15803D]">Has images</span>
                              ) : (
                                <span className="text-[#64748B]">Text / vector only</span>
                              )}
                            </td>
                            <td
                              className="py-2.5 px-3 text-xs text-[#334155] max-w-[260px] truncate"
                              title={captionsText || undefined}
                            >
                              {captionsText || <span className="text-[#94A3B8]">—</span>}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono text-xs text-[#0F172A] tabular-nums">
                              {s.matchedImages.length}
                            </td>
                            <td className="py-2.5 pl-3 pr-4 text-right font-mono text-xs text-[#475569] tabular-nums">
                              {s.hasImages ? formatPercent(maxCoverage) : '—'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>

          {/* Right: Sticky High-Resolution Page Inspector */}
          <div className="lg:col-span-5 xl:col-span-5 lg:sticky lg:top-20">
            {activeSummary && (
              <PageInspector
                pdfDoc={pdfDoc}
                summary={activeSummary}
                totalPages={analysis.pageCount}
                showBounds={showBounds}
                onToggleBounds={() => setShowBounds((v) => !v)}
                onNavigatePage={handleSelectPage}
                focusedImageId={focusedImageId}
                onFocusImage={setFocusedImageId}
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
