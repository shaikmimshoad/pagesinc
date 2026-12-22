import {
  DetectedImage,
  DetectedImageWithCaption,
  DetectionFilters,
  DocumentAnalysis,
  FilteredOutItem,
  FilteredPageSummary,
  FilterReason,
  NormalizedRect,
  PageAnalysis,
  TextSegment,
} from '../types/pdf';

/**
 * Formats an array of sorted page numbers into compact ranges, e.g.
 * [1, 2, 3, 5, 7, 8] -> "1–3, 5, and 7–8"
 */
export function formatPageRanges(pageNumbers: number[], useOxfordAnd = true): string {
  if (pageNumbers.length === 0) return '';
  const sorted = Array.from(new Set(pageNumbers)).sort((a, b) => a - b);
  const ranges: string[] = [];
  let start = sorted[0];
  let end = sorted[0];

  for (let i = 1; i < sorted.length; i++) {
    const num = sorted[i];
    if (num === end + 1) {
      end = num;
    } else {
      ranges.push(start === end ? `${start}` : `${start}–${end}`);
      start = num;
      end = num;
    }
  }
  ranges.push(start === end ? `${start}` : `${start}–${end}`);

  if (ranges.length === 1) return ranges[0];
  if (ranges.length === 2) return useOxfordAnd ? `${ranges[0]} and ${ranges[1]}` : `${ranges[0]}, ${ranges[1]}`;
  if (!useOxfordAnd) return ranges.join(', ');
  return `${ranges.slice(0, -1).join(', ')}, and ${ranges[ranges.length - 1]}`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

export function formatPercent(fraction: number): string {
  const pct = fraction * 100;
  if (pct < 1 && pct > 0) return '< 1%';
  return `${Math.round(pct)}%`;
}

export function formatDuration(ms: number): string {
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(1)} s`;
}

/**
 * Extracts text positioned strictly underneath a given content image,
 * stopping before lower images, side columns, or page footers.
 */
function extractCaptionUnderImage(
  img: DetectedImage,
  otherImages: DetectedImage[],
  segments: TextSegment[]
): { captionText: string | null; captionBbox: NormalizedRect | null; captionLines: string[] } {
  if (segments.length === 0 || img.isFullPageScan) {
    return { captionText: null, captionBbox: null, captionLines: [] };
  }

  const imgLeft = img.bbox.x;
  const imgRight = img.bbox.x + img.bbox.width;
  const imgBottom = img.bbox.y + img.bbox.height;
  const imgWidth = img.bbox.width;
  const imgCenterX = (imgLeft + imgRight) / 2;

  // Find the nearest active image directly underneath this image so we don't steal its label
  let nextImageTop = 1.0;
  for (const other of otherImages) {
    if (other.id === img.id) continue;
    if (other.bbox.y < imgBottom - 0.01) continue;
    const hOverlap =
      Math.min(imgRight, other.bbox.x + other.bbox.width) - Math.max(imgLeft, other.bbox.x);
    if (hOverlap > 0.03) {
      nextImageTop = Math.min(nextImageTop, other.bbox.y);
    }
  }

  // Filter candidate segments strictly below the image and horizontally aligned under it
  const padX = Math.min(0.05, Math.max(0.015, imgWidth * 0.14));
  const maxOverhang = Math.max(0.06, imgWidth * 0.28);
  const firstLineMaxGap = 0.085;

  const candidates = segments
    .filter((seg) => {
      // Must be strictly below image bottom (tiny tolerance for ascenders)
      if (seg.rect.y < imgBottom - 0.012) return false;
      if (seg.rect.y >= nextImageTop - 0.005) return false;
      if (seg.rect.y - imgBottom > firstLineMaxGap + 0.14) return false;

      const segLeft = seg.rect.x;
      const segRight = seg.rect.x + seg.rect.width;
      const segWidth = Math.max(0.001, seg.rect.width);
      const segCenterX = (segLeft + segRight) / 2;

      // Ignore obvious lone page numbers sitting near the bottom edge
      if (seg.rect.y >= 0.89 && /^\d{1,4}$/.test(seg.text)) return false;

      // Compute horizontal containment under the image
      const overlap =
        Math.min(imgRight + padX, segRight) - Math.max(imgLeft - padX, segLeft);
      const containedRatio = overlap / segWidth;

      const leftOverhang = Math.max(0, imgLeft - segLeft);
      const rightOverhang = Math.max(0, segRight - imgRight);
      const centerUnder = segCenterX >= imgLeft - 0.015 && segCenterX <= imgRight + 0.015;

      if (containedRatio < 0.52) return false;
      if (!centerUnder && containedRatio < 0.72) return false;
      if (leftOverhang > maxOverhang || rightOverhang > maxOverhang) return false;

      // Guard against a footer band far below the image (e.g. centered author name)
      if (
        seg.rect.y >= 0.91 &&
        seg.rect.y - imgBottom > 0.035 &&
        Math.abs(segCenterX - imgCenterX) > 0.05
      ) {
        return false;
      }

      return true;
    })
    .sort((a, b) => a.rect.y - b.rect.y || a.rect.x - b.rect.x);

  if (candidates.length === 0) {
    return { captionText: null, captionBbox: null, captionLines: [] };
  }

  // First candidate must start close underneath the image
  const first = candidates[0];
  if (first.rect.y - imgBottom > firstLineMaxGap) {
    return { captionText: null, captionBbox: null, captionLines: [] };
  }

  // Also avoid grabbing unrelated footer text when it sits way down at the page margin
  const isLikelyCaptionPrefix = /^(fig(ure)?|table|diagram|chart|image|photo|plate)\b/i.test(
    first.text
  );
  if (first.rect.y >= 0.91 && !isLikelyCaptionPrefix && first.rect.y - imgBottom > 0.03) {
    return { captionText: null, captionBbox: null, captionLines: [] };
  }

  // Accumulate up to 4 contiguous caption lines sharing similar font size & tight spacing
  const selected: TextSegment[] = [first];
  let prevBottom = first.rect.y + first.rect.height;
  const baseFontH = first.fontHeightNorm;

  for (let i = 1; i < candidates.length && selected.length < 4; i++) {
    const seg = candidates[i];
    const verticalGap = seg.rect.y - prevBottom;
    // Allow same-line sibling fragments only if tight gap, stop on vertical paragraph breaks
    if (verticalGap > Math.max(0.03, baseFontH * 1.15)) break;
    // Stop on significant font-size change (e.g. transitioning from caption into footer or heading)
    const sizeRatio = baseFontH > 0 ? seg.fontHeightNorm / baseFontH : 1;
    if (sizeRatio < 0.65 || sizeRatio > 1.45) break;
    // Stop if hitting bottom-edge footer line after a gap
    if (seg.rect.y >= 0.91 && verticalGap > 0.015 && !isLikelyCaptionPrefix) break;

    selected.push(seg);
    prevBottom = Math.max(prevBottom, seg.rect.y + seg.rect.height);
  }

  // Merge exact bounding box across selected lines
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const captionLines = selected.map((s) => s.text);

  for (const s of selected) {
    minX = Math.min(minX, s.rect.x);
    minY = Math.min(minY, s.rect.y);
    maxX = Math.max(maxX, s.rect.x + s.rect.width);
    maxY = Math.max(maxY, s.rect.y + s.rect.height);
  }

  const captionText = captionLines.join(' ').replace(/\s+/g, ' ').trim();
  return {
    captionText: captionText || null,
    captionBbox: captionText
      ? { x: minX, y: minY, width: Math.max(0, maxX - minX), height: Math.max(0, maxY - minY) }
      : null,
    captionLines,
  };
}

function getFilterReason(
  img: DetectedImage,
  filters: DetectionFilters
): { reason: FilterReason; label: string } | null {
  if (img.isSolidMask && !filters.includeSolidMasks) {
    return { reason: 'solid_mask', label: 'Solid color mask' };
  }
  if (filters.excludeBackgrounds && img.isSlideBackground) {
    return {
      reason: 'background',
      label: `Slide background (${Math.round(img.coverage * 100)}% area behind text)`,
    };
  }
  if (filters.excludeTextOverlays && img.isTextOverlay) {
    const detail =
      img.overlappingTextChars >= 1
        ? `overlaps ~${Math.round(img.overlappingTextChars)} text chars (${Math.round(
            img.horizontalTextSpanRatio * 100
          )}% width)`
        : img.horizontalTextSpanRatio > 0.2
        ? `spanned by heading text (${Math.round(img.horizontalTextSpanRatio * 100)}% width)`
        : 'soft shadow / low detail';
    return { reason: 'text_overlay', label: `Text shadow / overlay (${detail})` };
  }
  if (filters.excludeThinDividers && img.isThinDivider) {
    const minPt = Math.round(Math.min(img.renderedWidthPt, img.renderedHeightPt));
    return { reason: 'thin_divider', label: `Thin divider or rule (${minPt} pt thick)` };
  }
  if (img.isMask && !img.isSolidMask && !filters.includeMasks) {
    return { reason: 'mask', label: '1-bit stencil mask' };
  }
  if (filters.excludeRepeated && img.globalOccurrences > 1) {
    return { reason: 'repeated', label: `Repeated across ${img.globalOccurrences} pages` };
  }
  if (filters.minDimensionPx > 0) {
    const effectiveWidth = img.width > 0 ? img.width : Math.round(img.renderedWidthPt);
    const effectiveHeight = img.height > 0 ? img.height : Math.round(img.renderedHeightPt);
    const maxDim = Math.max(effectiveWidth, effectiveHeight);
    if (maxDim < filters.minDimensionPx) {
      return {
        reason: 'too_small',
        label: `Smaller than ${filters.minDimensionPx} px (${effectiveWidth}×${effectiveHeight})`,
      };
    }
  }
  return null;
}

export function evaluatePage(page: PageAnalysis, filters: DetectionFilters): FilteredPageSummary {
  const rawMatched: DetectedImage[] = [];
  const filteredOut: FilteredOutItem[] = [];

  for (const img of page.images) {
    const hit = getFilterReason(img, filters);
    if (hit) {
      filteredOut.push({ image: img, reason: hit.reason, label: hit.label });
    } else {
      rawMatched.push(img);
    }
  }

  // Attach strict under-image caption text for each active content image
  const matchedImages: DetectedImageWithCaption[] = rawMatched.map((img) => {
    const cap = extractCaptionUnderImage(img, rawMatched, page.textSegments);
    return {
      ...img,
      captionText: cap.captionText,
      captionBbox: cap.captionBbox,
      captionLines: cap.captionLines,
    };
  });

  const hasImages = matchedImages.length > 0;
  const isLikelyScan =
    hasImages &&
    matchedImages.some((img) => img.isFullPageScan) &&
    page.textCharCount < 120;

  let classification: FilteredPageSummary['classification'] = 'text';
  if (isLikelyScan) {
    classification = 'scan';
  } else if (hasImages) {
    classification = 'images';
  } else if (page.textCharCount === 0) {
    classification = 'blank';
  }

  return {
    page,
    matchedImages,
    filteredOut,
    hiddenImageCount: filteredOut.length,
    hasImages,
    isLikelyScan,
    classification,
  };
}

export function summarizeFilteredReasons(summaries: FilteredPageSummary[]): {
  total: number;
  backgrounds: number;
  textOverlays: number;
  thinDividers: number;
  other: number;
} {
  let backgrounds = 0;
  let textOverlays = 0;
  let thinDividers = 0;
  let other = 0;

  for (const s of summaries) {
    for (const f of s.filteredOut) {
      if (f.reason === 'background') backgrounds += 1;
      else if (f.reason === 'text_overlay') textOverlays += 1;
      else if (f.reason === 'thin_divider') thinDividers += 1;
      else other += 1;
    }
  }

  return {
    total: backgrounds + textOverlays + thinDividers + other,
    backgrounds,
    textOverlays,
    thinDividers,
    other,
  };
}

export function buildVerdictText(
  doc: DocumentAnalysis,
  summaries: FilteredPageSummary[]
): { headline: string; copyText: string; speakText: string; pagesWithImages: number[] } {
  const pagesWithImages = summaries
    .filter((s) => s.hasImages)
    .map((s) => s.page.pageNumber);

  if (pagesWithImages.length === 0) {
    return {
      headline: `No content images found in this ${doc.pageCount}-page PDF.`,
      copyText: `${doc.fileName} — No content images detected across all ${doc.pageCount} pages.`,
      speakText: `No content images were detected in ${doc.fileName}. All ${doc.pageCount} pages appear to contain only text, backgrounds, or vector graphics.`,
      pagesWithImages,
    };
  }

  if (pagesWithImages.length === doc.pageCount) {
    return {
      headline: `Images detected on all ${doc.pageCount} pages (Pages 1–${doc.pageCount}).`,
      copyText: `${doc.fileName} — Images detected on all ${doc.pageCount} pages (1–${doc.pageCount}).`,
      speakText: `Images were detected on every page of ${doc.fileName}, all ${doc.pageCount} pages.`,
      pagesWithImages,
    };
  }

  const rangeStr = formatPageRanges(pagesWithImages);
  const label = pagesWithImages.length === 1 ? 'Page' : 'Pages';
  return {
    headline: `Images detected on ${pagesWithImages.length} of ${doc.pageCount} pages: ${label} ${rangeStr}.`,
    copyText: `${doc.fileName} — Images found on ${pagesWithImages.length} of ${doc.pageCount} pages: ${label} ${rangeStr}.`,
    speakText: `Images were detected on ${pagesWithImages.length} out of ${doc.pageCount} pages in ${doc.fileName}. ${label} ${rangeStr}.`,
    pagesWithImages,
  };
}

export function buildCaptionsCopyText(
  doc: DocumentAnalysis,
  summaries: FilteredPageSummary[]
): string {
  const lines: string[] = [];
  for (const s of summaries) {
    const withCaptions = s.matchedImages.filter((img) => img.captionText);
    if (withCaptions.length === 0) continue;
    lines.push(`Page ${s.page.pageNumber}:`);
    withCaptions.forEach((img, idx) => {
      lines.push(`  ${idx + 1}. ${img.captionText}`);
    });
  }
  if (lines.length === 0) {
    return `${doc.fileName} — No text detected directly underneath any images.`;
  }
  return `${doc.fileName} — Text under images:\n${lines.join('\n')}`;
}

function escapeCsvCell(val: string): string {
  return `"${val.replace(/"/g, '""')}"`;
}

export function buildCsvReport(
  doc: DocumentAnalysis,
  summaries: FilteredPageSummary[]
): string {
  const header = [
    'Page Number',
    'Has Images',
    'Image Count',
    'Text Under Images',
    'Page Type',
    'Largest Image (px)',
    'Max Coverage (%)',
    'Text Characters',
    'Filtered Out Count',
  ];

  const rows = summaries.map((s) => {
    const largest = s.matchedImages.reduce(
      (best, img) => (img.width * img.height > best.area ? { area: img.width * img.height, label: `${img.width}x${img.height}` } : best),
      { area: 0, label: '' }
    );
    const maxCoverage = s.matchedImages.reduce((m, img) => Math.max(m, img.coverage), 0);
    const typeLabel =
      s.classification === 'scan'
        ? 'Likely Scan'
        : s.classification === 'images'
        ? s.page.textCharCount > 0
          ? 'Text & Images'
          : 'Images Only'
        : s.classification === 'blank'
        ? 'Blank / Vector'
        : 'Text Only';

    const captionsJoined = s.matchedImages
      .map((img) => img.captionText)
      .filter((t): t is string => Boolean(t))
      .join(' | ');

    return [
      s.page.pageNumber,
      s.hasImages ? 'Yes' : 'No',
      s.matchedImages.length,
      escapeCsvCell(captionsJoined || '-'),
      escapeCsvCell(typeLabel),
      largest.label || '-',
      s.hasImages ? Math.round(maxCoverage * 100) : 0,
      s.page.textCharCount,
      s.hiddenImageCount,
    ].join(',');
  });

  return [
    `# File: ${doc.fileName} | Total Pages: ${doc.pageCount} | Analyzed: ${doc.analyzedAt}`,
    header.join(','),
    ...rows,
  ].join('\n');
}

export function buildJsonReport(
  doc: DocumentAnalysis,
  summaries: FilteredPageSummary[],
  filters: DetectionFilters
): string {
  const pagesWithImages = summaries.filter((s) => s.hasImages).map((s) => s.page.pageNumber);
  const payload = {
    fileName: doc.fileName,
    fileSizeBytes: doc.fileSizeBytes,
    pageCount: doc.pageCount,
    analyzedAt: doc.analyzedAt,
    filters,
    summary: {
      pagesWithImagesCount: pagesWithImages.length,
      pagesWithImages,
      pagesWithoutImagesCount: doc.pageCount - pagesWithImages.length,
      totalMatchedImages: summaries.reduce((acc, s) => acc + s.matchedImages.length, 0),
      totalCaptionsFound: summaries.reduce(
        (acc, s) => acc + s.matchedImages.filter((i) => Boolean(i.captionText)).length,
        0
      ),
    },
    pages: summaries.map((s) => ({
      pageNumber: s.page.pageNumber,
      hasImages: s.hasImages,
      classification: s.classification,
      imageCount: s.matchedImages.length,
      textCharCount: s.page.textCharCount,
      images: s.matchedImages.map((img) => ({
        name: img.name,
        kind: img.kind,
        widthPx: img.width,
        heightPx: img.height,
        renderedWidthPt: Math.round(img.renderedWidthPt),
        renderedHeightPt: Math.round(img.renderedHeightPt),
        coveragePercent: Math.round(img.coverage * 100),
        colorMode: img.colorMode,
        bbox: img.bbox,
        captionText: img.captionText,
        captionLines: img.captionLines,
        globalOccurrences: img.globalOccurrences,
      })),
      filteredOut: s.filteredOut.map((f) => ({
        name: f.image.name,
        reason: f.reason,
        label: f.label,
        coveragePercent: Math.round(f.image.coverage * 100),
        overlappingTextChars: f.image.overlappingTextChars,
      })),
    })),
  };
  return JSON.stringify(payload, null, 2);
}

export function triggerDownload(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function triggerDataUrlDownload(dataUrl: string, filename: string): void {
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
