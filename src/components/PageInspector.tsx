import { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Copy,
  Download,
  Eye,
  EyeOff,
  Image as ImageIcon,
  ScanLine,
} from 'lucide-react';
import { DetectedImageWithCaption, FilteredPageSummary } from '../types/pdf';
import { formatPercent, triggerDataUrlDownload } from '../lib/formatters';
import { renderHighResPage } from '../lib/pdfAnalyzer';

interface PageInspectorProps {
  pdfDoc: PDFDocumentProxy;
  summary: FilteredPageSummary;
  totalPages: number;
  showBounds: boolean;
  onToggleBounds: () => void;
  onNavigatePage: (pageNumber: number) => void;
  focusedImageId: string | null;
  onFocusImage: (id: string | null) => void;
}

export function PageInspector({
  pdfDoc,
  summary,
  totalPages,
  showBounds,
  onToggleBounds,
  onNavigatePage,
  focusedImageId,
  onFocusImage,
}: PageInspectorProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [rendering, setRendering] = useState(false);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [showFiltered, setShowFiltered] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const activeId = hoveredId ?? focusedImageId;
  const { page, matchedImages, filteredOut, hiddenImageCount, isLikelyScan } = summary;

  useEffect(() => {
    let cancelled = false;
    const canvas = canvasRef.current;
    if (!canvas) return;

    setRendering(true);
    setRenderError(null);

    renderHighResPage(pdfDoc, page.pageNumber, canvas, 760)
      .catch((err) => {
        if (!cancelled) {
          setRenderError(err instanceof Error ? err.message : 'Unable to render page preview.');
        }
      })
      .finally(() => {
        if (!cancelled) setRendering(false);
      });

    return () => {
      cancelled = true;
    };
  }, [pdfDoc, page.pageNumber]);

  const handleDownloadImage = (img: DetectedImageWithCaption) => {
    if (!img.previewUrl) return;
    const safeName = `page-${img.pageNumber}-${img.name.replace(/[^a-zA-Z0-9_-]/g, '_')}.png`;
    triggerDataUrlDownload(img.previewUrl, safeName);
  };

  const handleCopyCaption = async (img: DetectedImageWithCaption) => {
    if (!img.captionText) return;
    try {
      await navigator.clipboard.writeText(img.captionText);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = img.captionText;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    setCopiedId(img.id);
    setTimeout(() => setCopiedId((prev) => (prev === img.id ? null : prev)), 1800);
  };

  const classificationLabel =
    summary.classification === 'scan'
      ? 'Likely scanned page'
      : summary.classification === 'images'
      ? page.textCharCount > 0
        ? 'Text and images'
        : 'Images only'
      : summary.classification === 'blank'
      ? 'Blank or vector graphics'
      : 'Text only';

  return (
    <aside className="rounded-xl border border-[#E2E6EC] bg-white overflow-hidden">
      {/* Header bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E6EC] px-5 py-3.5">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h3 className="font-display text-base font-semibold text-[#0F172A] tabular-nums">
              Page {page.pageNumber}
            </h3>
            <span className="text-[#CBD5E1]" aria-hidden="true">
              ·
            </span>
            <span
              className={`text-xs font-medium ${
                summary.hasImages ? 'text-[#15803D]' : 'text-[#64748B]'
              }`}
            >
              {classificationLabel}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-[#64748B] font-mono tabular-nums">
            {Math.round(page.widthPt)} × {Math.round(page.heightPt)} pt
            <span className="mx-1.5 text-[#CBD5E1]">·</span>
            {matchedImages.length} {matchedImages.length === 1 ? 'image' : 'images'} shown
            {hiddenImageCount > 0 && ` (${hiddenImageCount} ignored)`}
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onToggleBounds}
            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              showBounds
                ? 'border-[#1D4ED8] bg-[#EFF6FF] text-[#1D4ED8]'
                : 'border-[#E2E6EC] bg-white text-[#475569] hover:text-[#0F172A]'
            }`}
            title="Toggle image and caption bounding box highlights"
          >
            {showBounds ? (
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>Bounds</span>
          </button>

          <div className="flex items-center border border-[#E2E6EC] rounded-md overflow-hidden">
            <button
              type="button"
              onClick={() => onNavigatePage(Math.max(1, page.pageNumber - 1))}
              disabled={page.pageNumber <= 1}
              aria-label="Previous page"
              className="p-1.5 text-[#475569] hover:bg-[#F1F5F9] hover:text-[#0F172A] disabled:opacity-35 cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => onNavigatePage(Math.min(totalPages, page.pageNumber + 1))}
              disabled={page.pageNumber >= totalPages}
              aria-label="Next page"
              className="border-l border-[#E2E6EC] p-1.5 text-[#475569] hover:bg-[#F1F5F9] hover:text-[#0F172A] disabled:opacity-35 cursor-pointer"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      {/* Rendered page canvas with image (blue) and under-image caption (green) bounding boxes */}
      <div className="bg-[#F1F4F8] p-5 flex flex-col items-center gap-2.5 border-b border-[#E2E6EC]">
        <div
          className="relative w-full max-w-[460px] bg-white border border-[#D4DAE3] shadow-sm overflow-hidden"
          style={{ aspectRatio: `${page.aspectRatio}` }}
        >
          <canvas
            ref={canvasRef}
            className={`block h-full w-full transition-opacity duration-150 ${
              rendering ? 'opacity-65' : 'opacity-100'
            }`}
          />

          {renderError && (
            <div className="absolute inset-0 flex items-center justify-center bg-white/90 p-4 text-center text-xs text-[#B91C1C]">
              {renderError}
            </div>
          )}

          {/* Optional dashed preview of ignored non-content layers when expanded */}
          {showBounds &&
            showFiltered &&
            filteredOut.map((item) => {
              const isHighlighted = activeId === item.image.id;
              return (
                <div
                  key={item.image.id}
                  aria-hidden="true"
                  style={{
                    left: `${item.image.bbox.x * 100}%`,
                    top: `${item.image.bbox.y * 100}%`,
                    width: `${Math.max(0.015, item.image.bbox.width) * 100}%`,
                    height: `${Math.max(0.015, item.image.bbox.height) * 100}%`,
                  }}
                  className={`pointer-events-none absolute border border-dashed transition-colors ${
                    isHighlighted
                      ? 'border-[#B45309] bg-[#FEF3C7]/45 z-20'
                      : 'border-[#94A3B8] bg-[#94A3B8]/10 z-0'
                  }`}
                />
              );
            })}

          {/* Under-image caption boxes (green) */}
          {showBounds &&
            matchedImages.map((img, idx) => {
              if (!img.captionBbox) return null;
              const isHighlighted = activeId === img.id;
              return (
                <button
                  key={`${img.id}-cap`}
                  type="button"
                  onMouseEnter={() => setHoveredId(img.id)}
                  onMouseLeave={() => setHoveredId(null)}
                  onClick={() => onFocusImage(focusedImageId === img.id ? null : img.id)}
                  aria-label={`Text under image ${idx + 1}: ${img.captionText ?? ''}`}
                  style={{
                    left: `${Math.max(0, img.captionBbox.x - 0.004) * 100}%`,
                    top: `${Math.max(0, img.captionBbox.y - 0.003) * 100}%`,
                    width: `${Math.min(1, img.captionBbox.width + 0.008) * 100}%`,
                    height: `${Math.min(1, img.captionBbox.height + 0.006) * 100}%`,
                  }}
                  className={`absolute border-2 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#15803D] ${
                    isHighlighted
                      ? 'border-[#15803D] bg-[#15803D]/20 z-20'
                      : 'border-[#15803D]/80 bg-[#15803D]/10 hover:bg-[#15803D]/20 z-10'
                  }`}
                />
              );
            })}

          {/* Matched content image bounding boxes (blue) */}
          {showBounds &&
            matchedImages.map((img, idx) => {
              const isHighlighted = activeId === img.id;
              return (
                <button
                  key={img.id}
                  type="button"
                  onMouseEnter={() => setHoveredId(img.id)}
                  onMouseLeave={() => setHoveredId(null)}
                  onClick={() => onFocusImage(focusedImageId === img.id ? null : img.id)}
                  aria-label={`Image ${idx + 1}: ${img.width} by ${img.height} pixels`}
                  style={{
                    left: `${img.bbox.x * 100}%`,
                    top: `${img.bbox.y * 100}%`,
                    width: `${Math.max(0.015, img.bbox.width) * 100}%`,
                    height: `${Math.max(0.015, img.bbox.height) * 100}%`,
                  }}
                  className={`absolute border-2 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] ${
                    isHighlighted
                      ? 'border-[#1D4ED8] bg-[#1D4ED8]/20 z-20'
                      : 'border-[#1D4ED8]/85 bg-[#1D4ED8]/10 hover:bg-[#1D4ED8]/20 z-10'
                  }`}
                >
                  <span className="absolute left-0 top-0 bg-[#1D4ED8] px-1.5 py-0.5 font-mono text-[10px] font-medium leading-none text-white tabular-nums">
                    {idx + 1}
                  </span>
                </button>
              );
            })}
        </div>

        {showBounds && matchedImages.length > 0 && (
          <div className="flex items-center gap-4 text-[11px] text-[#475569]">
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 border-2 border-[#1D4ED8] bg-[#1D4ED8]/15" aria-hidden="true" />
              Image
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 border-2 border-[#15803D] bg-[#15803D]/15" aria-hidden="true" />
              Text under image
            </span>
          </div>
        )}
      </div>

      {/* Detected image list for this page */}
      <div className="px-5 py-4 space-y-4">
        <div>
          <div className="flex items-center justify-between gap-2 mb-3">
            <h4 className="text-sm font-semibold text-[#0F172A]">
              Detected Images on Page {page.pageNumber}
            </h4>
            {isLikelyScan && (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-[#B45309]">
                <ScanLine className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Full-page scan</span>
              </span>
            )}
          </div>

          {matchedImages.length === 0 ? (
            <div className="rounded-lg bg-[#F8FAFC] px-4 py-5 text-center border border-[#E2E6EC]">
              <p className="text-sm font-medium text-[#334155]">
                No content images on this page
              </p>
              <p className="mt-1 text-xs text-[#64748B]">
                {hiddenImageCount > 0
                  ? `${hiddenImageCount} background, shadow, or decorative ${
                      hiddenImageCount === 1 ? 'layer was' : 'layers were'
                    } automatically ignored.`
                  : 'This page contains only text or vector shapes.'}
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-[#E2E6EC] border-t border-[#E2E6EC]">
              {matchedImages.map((img, idx) => {
                const isHighlighted = activeId === img.id;
                return (
                  <li
                    key={img.id}
                    onMouseEnter={() => setHoveredId(img.id)}
                    onMouseLeave={() => setHoveredId(null)}
                    onClick={() => onFocusImage(focusedImageId === img.id ? null : img.id)}
                    className={`py-3 px-2 -mx-2 rounded-lg transition-colors cursor-pointer space-y-2.5 ${
                      isHighlighted ? 'bg-[#EFF6FF]' : 'hover:bg-[#F8FAFC]'
                    }`}
                  >
                    <div className="flex items-center gap-3.5">
                      <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded border border-[#E2E6EC] bg-[#F8FAFC] flex items-center justify-center">
                        {img.previewUrl ? (
                          <img
                            src={img.previewUrl}
                            alt={`Extracted image ${idx + 1} on page ${page.pageNumber}`}
                            className="h-full w-full object-contain"
                          />
                        ) : (
                          <ImageIcon className="h-5 w-5 text-[#94A3B8]" aria-hidden="true" />
                        )}
                        <span className="absolute left-0 top-0 bg-[#0F172A]/85 px-1 py-0.5 font-mono text-[9px] font-medium leading-none text-white tabular-nums">
                          {idx + 1}
                        </span>
                      </div>

                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-[#0F172A] truncate">
                          {img.isFullPageScan
                            ? 'Full-page image / scan'
                            : img.isMask
                            ? 'Stencil mask'
                            : img.kind === 'inline'
                            ? 'Inline embedded image'
                            : 'Embedded raster image'}
                        </p>
                        <p className="mt-0.5 font-mono text-[11px] text-[#475569] tabular-nums">
                          {img.width > 0 && img.height > 0
                            ? `${img.width} × ${img.height} px`
                            : `${Math.round(img.renderedWidthPt)} × ${Math.round(img.renderedHeightPt)} pt`}
                          <span className="mx-1.5 text-[#CBD5E1]">·</span>
                          {formatPercent(img.coverage)} of page
                        </p>
                        <p className="mt-0.5 text-[11px] text-[#64748B]">
                          {img.colorMode}
                          {img.globalOccurrences > 1 && (
                            <>
                              <span className="mx-1.5 text-[#CBD5E1]">·</span>
                              <span>Repeated on {img.globalOccurrences} pages</span>
                            </>
                          )}
                        </p>
                      </div>

                      {img.previewUrl && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDownloadImage(img);
                          }}
                          title="Download image as PNG"
                          aria-label={`Download image ${idx + 1} from page ${page.pageNumber}`}
                          className="shrink-0 rounded-md border border-[#E2E6EC] bg-white p-2 text-[#475569] transition-colors hover:border-[#1D4ED8] hover:text-[#1D4ED8] cursor-pointer"
                        >
                          <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>

                    {/* Extracted text strictly under this image */}
                    {img.captionText ? (
                      <div className="flex items-start justify-between gap-2 rounded-md border border-[#BBF7D0] bg-[#F0FDF4] px-3 py-2">
                        <div className="min-w-0">
                          <p className="text-[11px] font-medium text-[#15803D]">
                            Text under image
                          </p>
                          <p className="mt-0.5 text-xs leading-snug text-[#0F172A]">
                            {img.captionText}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleCopyCaption(img);
                          }}
                          title="Copy text under image"
                          aria-label={`Copy text under image ${idx + 1}`}
                          className="shrink-0 rounded p-1 text-[#15803D] hover:bg-[#DCFCE7] cursor-pointer"
                        >
                          {copiedId === img.id ? (
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                        </button>
                      </div>
                    ) : (
                      <p className="text-[11px] text-[#64748B]">
                        No text detected directly under this image.
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Collapsible ignored non-content layers list for transparency */}
        {filteredOut.length > 0 && (
          <div className="border-t border-[#E2E6EC] pt-3">
            <button
              type="button"
              onClick={() => setShowFiltered((v) => !v)}
              className="flex w-full items-center justify-between gap-2 text-left text-xs font-medium text-[#64748B] hover:text-[#0F172A] cursor-pointer py-1"
            >
              <span>Ignored non-content layers ({filteredOut.length})</span>
              {showFiltered ? (
                <ChevronUp className="h-4 w-4 shrink-0" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" />
              )}
            </button>

            {showFiltered && (
              <ul className="mt-2 space-y-1.5">
                {filteredOut.map((item) => (
                  <li
                    key={item.image.id}
                    onMouseEnter={() => setHoveredId(item.image.id)}
                    onMouseLeave={() => setHoveredId(null)}
                    className="flex items-center justify-between gap-3 rounded-md bg-[#F8FAFC] px-3 py-2 text-[11px] text-[#475569] hover:bg-[#FEF3C7]/60 transition-colors"
                  >
                    <span className="truncate">{item.label}</span>
                    <span className="font-mono text-[10px] text-[#64748B] tabular-nums whitespace-nowrap shrink-0">
                      {formatPercent(item.image.coverage)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
