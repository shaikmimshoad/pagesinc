import { FileUp, Image as ImageIcon, FileText, ArrowRight } from 'lucide-react';
import { useState } from 'react';

interface UploadHeroProps {
  onSelectFile: (file: File) => void;
  onUploadClick: () => void;
  onTrySample: () => void;
  isBusy: boolean;
  errorMessage: string | null;
}

const PREVIEW_PAGES = [
  { page: 1, hasImage: false, label: 'Cover' },
  { page: 2, hasImage: true, count: 1, label: 'Chart' },
  { page: 3, hasImage: false, label: 'Notes' },
  { page: 4, hasImage: true, count: 2, label: 'Photos' },
  { page: 5, hasImage: false, label: 'Table' },
  { page: 6, hasImage: true, count: 1, label: 'Scan' },
];

export function UploadHero({
  onSelectFile,
  onUploadClick,
  onTrySample,
  isBusy,
  errorMessage,
}: UploadHeroProps) {
  const [isDragging, setIsDragging] = useState(false);

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isDragging) setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) onSelectFile(file);
  };

  return (
    <div className="mx-auto max-w-[1400px] px-6 py-12 lg:py-16">
      {/* Main 2-column split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
        {/* Left: Primary message & upload zone */}
        <div className="lg:col-span-7 flex flex-col justify-between">
          <div className="space-y-4 mb-8">
            <h1
              className="font-display text-[clamp(2.25rem,3.8vw,3.4rem)] font-bold leading-[1.08] tracking-tight text-[#0F172A] max-w-xl"
              style={{ textWrap: 'balance' }}
            >
              Find every page with images in any PDF.
            </h1>
            <p className="text-base leading-relaxed text-[#475569] max-w-[54ch]">
              Upload a document to get an exact list of which pages contain embedded photos,
              charts, or scans — inspected privately in your browser without uploading files to a
              server.
            </p>
          </div>

          <div
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            role="button"
            tabIndex={0}
            aria-label="Drop a PDF file here or press Enter to browse"
            onClick={onUploadClick}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onUploadClick();
              }
            }}
            className={`group relative rounded-xl border border-dashed p-8 lg:p-10 transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] focus-visible:ring-offset-2 ${
              isDragging
                ? 'border-[#1D4ED8] bg-[#EFF6FF]'
                : 'border-[#CBD5E1] bg-white hover:border-[#1D4ED8] hover:bg-[#F8FAFF]'
            }`}
          >
            <div className="flex flex-col sm:flex-row sm:items-center gap-6">
              <div
                className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-xl transition-colors ${
                  isDragging
                    ? 'bg-[#1D4ED8] text-white'
                    : 'bg-[#F1F5F9] text-[#1D4ED8] group-hover:bg-[#1D4ED8] group-hover:text-white'
                }`}
              >
                <FileUp className="h-6 w-6" aria-hidden="true" />
              </div>

              <div className="min-w-0 flex-1 space-y-1.5">
                <p className="text-base font-semibold text-[#0F172A]">
                  {isDragging ? 'Release to inspect this PDF' : 'Drop your PDF file here'}
                </p>
                <p className="text-sm text-[#64748B]">
                  Or click anywhere in this area to choose a file from your computer
                </p>
              </div>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onUploadClick();
                }}
                disabled={isBusy}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#1D4ED8] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#1E40AF] whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
              >
                <span>Select PDF</span>
              </button>
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-[#E2E6EC] pt-5 text-xs text-[#64748B]">
              <div className="flex items-center gap-2">
                <span>Runs locally in browser</span>
                <span aria-hidden="true">·</span>
                <span>Password-protected PDFs supported</span>
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onTrySample();
                }}
                disabled={isBusy}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1D4ED8] hover:text-[#1E40AF] whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                <span>Try a 6-page sample PDF</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="mt-4 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#B91C1C]"
            >
              {errorMessage}
            </div>
          )}
        </div>

        {/* Right: Clean architectural preview of the output report */}
        <div className="lg:col-span-5 flex flex-col">
          <div className="flex h-full flex-col justify-between rounded-xl border border-[#E2E6EC] bg-white p-6 lg:p-7">
            <div className="space-y-4">
              <div className="flex items-baseline justify-between gap-4 border-b border-[#E2E6EC] pb-4">
                <div>
                  <p className="text-xs font-medium text-[#64748B]">Example Detection Output</p>
                  <p className="mt-1 font-display text-lg font-semibold text-[#0F172A]">
                    Images on pages 2, 4, and 6
                  </p>
                </div>
                <span className="font-mono text-xs text-[#475569] tabular-nums whitespace-nowrap">
                  3 / 6 pages
                </span>
              </div>

              <div className="grid grid-cols-3 gap-3 pt-1">
                {PREVIEW_PAGES.map((item) => (
                  <div
                    key={item.page}
                    className={`rounded-lg border p-3 transition-colors ${
                      item.hasImage
                        ? 'border-[#BFDBFE] bg-[#F8FAFF]'
                        : 'border-[#E2E6EC] bg-[#FAFBFD]'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-[#64748B]">
                      <span>P.{item.page}</span>
                      {item.hasImage ? (
                        <ImageIcon className="h-3.5 w-3.5 text-[#1D4ED8]" aria-hidden="true" />
                      ) : (
                        <FileText className="h-3.5 w-3.5 text-[#94A3B8]" aria-hidden="true" />
                      )}
                    </div>
                    <div className="mt-2.5 flex h-16 flex-col justify-between rounded border border-[#E2E6EC] bg-white p-2">
                      {item.hasImage ? (
                        <>
                          <div className="h-1.5 w-3/4 rounded-sm bg-[#E2E8F0]" />
                          <div
                            className={`w-full rounded-sm border border-[#1D4ED8]/40 bg-[#DBEAFE]/70 ${
                              item.label === 'Scan' ? 'h-9' : 'h-6'
                            }`}
                          />
                        </>
                      ) : (
                        <div className="space-y-1.5 pt-1">
                          <div className="h-1.5 w-full rounded-sm bg-[#E2E8F0]" />
                          <div className="h-1.5 w-5/6 rounded-sm bg-[#E2E8F0]" />
                          <div className="h-1.5 w-2/3 rounded-sm bg-[#E2E8F0]" />
                          <div className="h-1.5 w-4/5 rounded-sm bg-[#E2E8F0]" />
                        </div>
                      )}
                    </div>
                    <p
                      className={`mt-2 text-[11px] font-medium ${
                        item.hasImage ? 'text-[#1D4ED8]' : 'text-[#64748B]'
                      }`}
                    >
                      {item.hasImage ? `${item.count} ${item.count === 1 ? 'image' : 'images'}` : 'Text only'}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-6 flex items-center justify-between border-t border-[#E2E6EC] pt-4 text-xs text-[#64748B]">
              <span>Every image is outlined directly on the page preview</span>
              <span className="font-mono text-[#0F172A] tabular-nums">CSV · JSON · PNG</span>
            </div>
          </div>
        </div>
      </div>

      {/* How it works — clean 3-column horizontal strip */}
      <section id="how-it-works" className="mt-16 border-t border-[#E2E6EC] pt-12">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8 lg:gap-12">
          <div className="space-y-2">
            <p className="font-mono text-xs text-[#1D4ED8] tabular-nums">01</p>
            <h2 className="font-display text-lg font-semibold text-[#0F172A]">
              Inspects PDF page layers
            </h2>
            <p className="text-sm leading-relaxed text-[#475569]">
              Reads each page’s drawing instructions directly to catch embedded photos, inline
              images, full-page scans, and optional 1-bit stencil masks.
            </p>
          </div>
          <div className="space-y-2">
            <p className="font-mono text-xs text-[#1D4ED8] tabular-nums">02</p>
            <h2 className="font-display text-lg font-semibold text-[#0F172A]">
              Reports exact page numbers
            </h2>
            <p className="text-sm leading-relaxed text-[#475569]">
              Lists every page with images as clean numeric ranges you can copy in one click, hear
              read aloud, or export to CSV and JSON.
            </p>
          </div>
          <div className="space-y-2">
            <p className="font-mono text-xs text-[#1D4ED8] tabular-nums">03</p>
            <h2 className="font-display text-lg font-semibold text-[#0F172A]">
              Filters out tiny icons
            </h2>
            <p className="text-sm leading-relaxed text-[#475569]">
              Adjust the minimum pixel threshold or ignore repeated logos to focus strictly on the
              images that matter inside multi-page documents.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
