import { useMemo, useState } from 'react';
import { ArrowUpRight, Check, Copy, Download, Image as ImageIcon, Search } from 'lucide-react';
import { DetectedImageWithCaption, FilteredPageSummary } from '../types/pdf';
import { formatPercent, triggerDataUrlDownload } from '../lib/formatters';

interface ImageGalleryProps {
  summaries: FilteredPageSummary[];
  onInspectImage: (pageNumber: number, imageId: string) => void;
}

type SortOption = 'page_asc' | 'resolution_desc' | 'coverage_desc';

export function ImageGallery({ summaries, onInspectImage }: ImageGalleryProps) {
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('page_asc');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const allImages = useMemo(() => {
    const items: DetectedImageWithCaption[] = [];
    for (const s of summaries) {
      for (const img of s.matchedImages) {
        items.push(img);
      }
    }
    return items;
  }, [summaries]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = q
      ? allImages.filter(
          (img) =>
            `page ${img.pageNumber}`.includes(q) ||
            String(img.pageNumber) === q ||
            img.name.toLowerCase().includes(q) ||
            img.colorMode.toLowerCase().includes(q) ||
            (img.captionText?.toLowerCase().includes(q) ?? false)
        )
      : allImages;

    return [...list].sort((a, b) => {
      if (sortBy === 'resolution_desc') return b.width * b.height - a.width * a.height;
      if (sortBy === 'coverage_desc') return b.coverage - a.coverage;
      return a.pageNumber - b.pageNumber || a.id.localeCompare(b.id);
    });
  }, [allImages, search, sortBy]);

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

  return (
    <section className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#E2E6EC] pb-4">
        <div>
          <h2 className="font-display text-xl font-semibold text-[#0F172A]">
            Extracted Image Index
          </h2>
          <p className="mt-0.5 text-sm text-[#64748B] tabular-nums">
            Showing {filtered.length} of {allImages.length} detected{' '}
            {allImages.length === 1 ? 'image' : 'images'} matching your current filters
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8]"
              aria-hidden="true"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search page or caption"
              className="w-56 rounded-lg border border-[#E2E6EC] bg-white py-2 pl-9 pr-3 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/15"
            />
          </div>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortOption)}
            aria-label="Sort images"
            className="rounded-lg border border-[#E2E6EC] bg-white px-3 py-2 text-sm text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/15 cursor-pointer"
          >
            <option value="page_asc">Sort by page number</option>
            <option value="resolution_desc">Sort by pixel size</option>
            <option value="coverage_desc">Sort by page coverage</option>
          </select>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-[#E2E6EC] bg-white px-6 py-14 text-center">
          <p className="text-base font-medium text-[#0F172A]">No images match your current view</p>
          <p className="mt-1 text-sm text-[#64748B]">
            Try lowering the minimum pixel size filter or clearing the search box.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
          {filtered.map((img) => (
            <div
              key={img.id}
              className="group flex flex-col rounded-xl border border-[#E2E6EC] bg-white overflow-hidden transition-colors hover:border-[#94A3B8]"
            >
              <button
                type="button"
                onClick={() => onInspectImage(img.pageNumber, img.id)}
                className="relative flex h-44 w-full items-center justify-center bg-[#F1F4F8] p-4 border-b border-[#E2E6EC] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#1D4ED8]"
              >
                {img.previewUrl ? (
                  <img
                    src={img.previewUrl}
                    alt={img.captionText || `Image on page ${img.pageNumber}`}
                    className="max-h-full max-w-full object-contain rounded-sm"
                  />
                ) : (
                  <ImageIcon className="h-8 w-8 text-[#94A3B8]" aria-hidden="true" />
                )}
              </button>

              <div className="flex flex-1 flex-col justify-between p-4">
                <div className="space-y-1.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-display text-sm font-semibold text-[#0F172A] tabular-nums">
                      Page {img.pageNumber}
                    </span>
                    <span className="font-mono text-xs text-[#475569] tabular-nums">
                      {formatPercent(img.coverage)}
                    </span>
                  </div>
                  <p className="font-mono text-xs text-[#64748B] tabular-nums">
                    {img.width > 0 && img.height > 0
                      ? `${img.width} × ${img.height} px`
                      : `${Math.round(img.renderedWidthPt)} × ${Math.round(img.renderedHeightPt)} pt`}
                    <span className="mx-1.5 text-[#CBD5E1]">·</span>
                    {img.colorMode}
                  </p>
                  {img.captionText ? (
                    <div className="flex items-start justify-between gap-1.5 pt-1">
                      <p className="text-xs leading-snug text-[#15803D] line-clamp-2" title={img.captionText}>
                        {img.captionText}
                      </p>
                      <button
                        type="button"
                        onClick={() => handleCopyCaption(img)}
                        title="Copy caption"
                        aria-label={`Copy caption for image on page ${img.pageNumber}`}
                        className="shrink-0 rounded p-0.5 text-[#15803D] hover:bg-[#DCFCE7] cursor-pointer"
                      >
                        {copiedId === img.id ? (
                          <Check className="h-3 w-3" aria-hidden="true" />
                        ) : (
                          <Copy className="h-3 w-3" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  ) : (
                    <p className="pt-1 text-xs text-[#94A3B8]">No text below image</p>
                  )}
                </div>

                <div className="mt-4 flex items-center justify-between gap-2 border-t border-[#E2E6EC] pt-3">
                  <button
                    type="button"
                    onClick={() => onInspectImage(img.pageNumber, img.id)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#1D4ED8] hover:text-[#1E40AF] cursor-pointer whitespace-nowrap"
                  >
                    <span>Show on page</span>
                    <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>

                  {img.previewUrl && (
                    <button
                      type="button"
                      onClick={() =>
                        triggerDataUrlDownload(
                          img.previewUrl!,
                          `page-${img.pageNumber}-${img.name.replace(/[^a-zA-Z0-9_-]/g, '_')}.png`
                        )
                      }
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#475569] hover:text-[#0F172A] cursor-pointer whitespace-nowrap"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>PNG</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
