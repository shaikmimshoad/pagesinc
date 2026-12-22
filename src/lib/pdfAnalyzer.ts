import * as pdfjsLib from 'pdfjs-dist';
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import {
  AnalysisProgress,
  DetectedImage,
  DocumentAnalysis,
  ImageKind,
  NormalizedRect,
  PageAnalysis,
  TextSegment,
} from '../types/pdf';

// Point PDF.js at the bundled ESM worker served by Vite.
pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url
).toString();

const IDENTITY_MATRIX = [1, 0, 0, 1, 0, 0];

interface TextBox {
  rect: NormalizedRect;
  charCount: number;
  text: string;
}

/**
 * Groups raw PDF text items into isolated horizontal segments so side-by-side columns
 * (e.g. body text on the left, image caption on the right) are never merged together.
 */
function groupTextBoxesIntoSegments(boxes: TextBox[]): TextSegment[] {
  if (boxes.length === 0) return [];

  // Sort roughly top-to-bottom
  const sorted = [...boxes].sort((a, b) => {
    const cyA = a.rect.y + a.rect.height / 2;
    const cyB = b.rect.y + b.rect.height / 2;
    return cyA - cyB || a.rect.x - b.rect.x;
  });

  // First group into visual rows by vertical overlap / center closeness
  const rows: TextBox[][] = [];
  for (const box of sorted) {
    const cy = box.rect.y + box.rect.height / 2;
    let targetRow: TextBox[] | null = null;
    for (let i = rows.length - 1; i >= Math.max(0, rows.length - 6); i--) {
      const row = rows[i];
      const ref = row[0];
      const refCy = ref.rect.y + ref.rect.height / 2;
      const tol = Math.max(0.009, Math.min(box.rect.height, ref.rect.height) * 0.52);
      if (Math.abs(cy - refCy) <= tol) {
        targetRow = row;
        break;
      }
    }
    if (targetRow) {
      targetRow.push(box);
    } else {
      rows.push([box]);
    }
  }

  // Within each visual row, sort left-to-right and split whenever a column gap appears
  const segments: TextSegment[] = [];
  for (const row of rows) {
    row.sort((a, b) => a.rect.x - b.rect.x);

    let group: TextBox[] = [row[0]];
    for (let i = 1; i < row.length; i++) {
      const prev = group[group.length - 1];
      const cur = row[i];
      const prevRight = prev.rect.x + prev.rect.width;
      const gap = cur.rect.x - prevRight;
      const avgCharW = Math.max(
        0.004,
        prev.rect.width / Math.max(1, prev.text.length)
      );
      const maxInlineGap = Math.max(0.022, avgCharW * 2.8);

      if (gap <= maxInlineGap) {
        group.push(cur);
      } else {
        segments.push(mergeTextGroupToSegment(group));
        group = [cur];
      }
    }
    segments.push(mergeTextGroupToSegment(group));
  }

  return segments.filter((s) => s.text.length > 0);
}

function mergeTextGroupToSegment(group: TextBox[]): TextSegment {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let text = '';
  let heightSum = 0;

  for (let i = 0; i < group.length; i++) {
    const b = group[i];
    minX = Math.min(minX, b.rect.x);
    minY = Math.min(minY, b.rect.y);
    maxX = Math.max(maxX, b.rect.x + b.rect.width);
    maxY = Math.max(maxY, b.rect.y + b.rect.height);
    heightSum += b.rect.height;

    if (i === 0) {
      text = b.text;
    } else {
      const prev = group[i - 1];
      const gap = b.rect.x - (prev.rect.x + prev.rect.width);
      const needsSpace =
        !text.endsWith(' ') &&
        !b.text.startsWith(' ') &&
        gap > 0.0025;
      text += (needsSpace ? ' ' : '') + b.text;
    }
  }

  const normalizedText = text.replace(/\s+/g, ' ').trim();
  return {
    text: normalizedText,
    rect: {
      x: minX,
      y: minY,
      width: Math.max(0, maxX - minX),
      height: Math.max(0, maxY - minY),
    },
    fontHeightNorm: group.length > 0 ? heightSum / group.length : 0.02,
  };
}

interface PixelStats {
  transparentRatio: number;
  avgAlpha: number;
  isMonochrome: boolean;
  colorStdDev: number;
}

const DEFAULT_PIXEL_STATS: PixelStats = {
  transparentRatio: 0,
  avgAlpha: 1,
  isMonochrome: false,
  colorStdDev: 40,
};

function applyTransform(m: number[], p: [number, number]): [number, number] {
  return [m[0] * p[0] + m[2] * p[1] + m[4], m[1] * p[0] + m[3] * p[1] + m[5]];
}

function unitSquareToNormalizedBbox(
  ctm: number[],
  viewportTransform: number[],
  viewportWidth: number,
  viewportHeight: number
): { bbox: NormalizedRect; renderedWidthPt: number; renderedHeightPt: number } {
  const corners: [number, number][] = [
    [0, 0],
    [1, 0],
    [0, 1],
    [1, 1],
  ];

  const p0 = applyTransform(ctm, [0, 0]);
  const p1 = applyTransform(ctm, [1, 0]);
  const p2 = applyTransform(ctm, [0, 1]);
  const renderedWidthPt = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
  const renderedHeightPt = Math.hypot(p2[0] - p0[0], p2[1] - p0[1]);

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (const c of corners) {
    const pdfPt = applyTransform(ctm, c);
    const vpPt = applyTransform(viewportTransform, pdfPt);
    minX = Math.min(minX, vpPt[0]);
    maxX = Math.max(maxX, vpPt[0]);
    minY = Math.min(minY, vpPt[1]);
    maxY = Math.max(maxY, vpPt[1]);
  }

  const x0 = Math.max(0, Math.min(1, minX / viewportWidth));
  const y0 = Math.max(0, Math.min(1, minY / viewportHeight));
  const x1 = Math.max(0, Math.min(1, maxX / viewportWidth));
  const y1 = Math.max(0, Math.min(1, maxY / viewportHeight));

  return {
    bbox: {
      x: x0,
      y: y0,
      width: Math.max(0, x1 - x0),
      height: Math.max(0, y1 - y0),
    },
    renderedWidthPt,
    renderedHeightPt,
  };
}


/**
 * Merges 1D intervals and returns the total covered length.
 */
function mergedIntervalLength(intervals: [number, number][]): number {
  if (intervals.length === 0) return 0;
  const sorted = [...intervals].sort((a, b) => a[0] - b[0]);
  let total = 0;
  let [curStart, curEnd] = sorted[0];
  for (let i = 1; i < sorted.length; i++) {
    const [s, e] = sorted[i];
    if (s <= curEnd) {
      curEnd = Math.max(curEnd, e);
    } else {
      total += curEnd - curStart;
      curStart = s;
      curEnd = e;
    }
  }
  total += curEnd - curStart;
  return total;
}

/**
 * Computes exact proportional text overlap against an image's bounding box.
 * Works accurately even when a single long heading string is split across multiple
 * rasterized drop-shadow tiles (e.g. PowerPoint / Keynote / Google Slides exports).
 */
function measureTextOverlap(
  imageBox: NormalizedRect,
  textBoxes: TextBox[]
): {
  overlappingTextChars: number;
  textOverlapRatio: number;
  horizontalTextSpanRatio: number;
} {
  const imgArea = imageBox.width * imageBox.height;
  if (imgArea <= 0 || imageBox.width <= 0 || textBoxes.length === 0) {
    return {
      overlappingTextChars: 0,
      textOverlapRatio: 0,
      horizontalTextSpanRatio: 0,
    };
  }

  let overlappingTextChars = 0;
  let totalOverlapArea = 0;
  const hIntervals: [number, number][] = [];

  for (const tb of textBoxes) {
    const tbArea = tb.rect.width * tb.rect.height;
    if (tbArea <= 0) continue;

    const ix0 = Math.max(imageBox.x, tb.rect.x);
    const iy0 = Math.max(imageBox.y, tb.rect.y);
    const ix1 = Math.min(imageBox.x + imageBox.width, tb.rect.x + tb.rect.width);
    const iy1 = Math.min(imageBox.y + imageBox.height, tb.rect.y + tb.rect.height);
    if (ix1 <= ix0 || iy1 <= iy0) continue;

    const interArea = (ix1 - ix0) * (iy1 - iy0);
    const fracOfText = Math.min(1, interArea / tbArea);

    overlappingTextChars += tb.charCount * fracOfText;
    totalOverlapArea += interArea;
    hIntervals.push([ix0, ix1]);
  }

  const coveredWidth = mergedIntervalLength(hIntervals);

  return {
    overlappingTextChars: Math.round(overlappingTextChars * 10) / 10,
    textOverlapRatio: Math.min(1, totalOverlapArea / imgArea),
    horizontalTextSpanRatio: Math.min(1, coveredWidth / imageBox.width),
  };
}

function getColorModeLabel(obj: unknown, isMask: boolean): string {
  if (isMask) return '1-bit mask';
  if (!obj || typeof obj !== 'object') return 'Raster';
  const rec = obj as Record<string, unknown>;
  const kind = rec.kind;
  if (kind === 1) return '1-bit mono';
  if (kind === 2) return 'RGB';
  if (kind === 3) return 'RGBA';
  return 'Raster';
}

function lookupPdfObject(page: PDFPageProxy, name: string): Promise<unknown> {
  const pool = name.startsWith('g_') ? page.commonObjs : page.objs;
  return new Promise((resolve) => {
    try {
      if (pool.has(name)) {
        resolve(pool.get(name));
        return;
      }
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          resolve(null);
        }
      }, 250);
      pool.get(name, (value: unknown) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(value);
        }
      });
    } catch {
      resolve(null);
    }
  });
}

function computePixelStatsFromSource(
  source: CanvasImageSource,
  width: number,
  height: number
): PixelStats {
  if (width <= 0 || height <= 0) return DEFAULT_PIXEL_STATS;
  try {
    const sampleMax = 48;
    const scale = Math.min(1, sampleMax / Math.max(width, height));
    const sw = Math.max(1, Math.round(width * scale));
    const sh = Math.max(1, Math.round(height * scale));
    const c = document.createElement('canvas');
    c.width = sw;
    c.height = sh;
    const ctx = c.getContext('2d');
    if (!ctx) return DEFAULT_PIXEL_STATS;
    ctx.drawImage(source, 0, 0, sw, sh);
    const { data } = ctx.getImageData(0, 0, sw, sh);

    const total = sw * sh;
    let transparentCount = 0;
    let alphaSum = 0;
    let visibleCount = 0;
    let monoCount = 0;
    let rSum = 0;
    let gSum = 0;
    let bSum = 0;
    let rSqSum = 0;
    let gSqSum = 0;
    let bSqSum = 0;

    for (let i = 0; i < data.length; i += 4) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const a = data[i + 3];
      alphaSum += a;
      if (a < 245) transparentCount += 1;
      if (a > 15) {
        visibleCount += 1;
        const spread = Math.max(Math.abs(r - g), Math.abs(g - b), Math.abs(r - b));
        if (spread <= 12) monoCount += 1;
        rSum += r;
        gSum += g;
        bSum += b;
        rSqSum += r * r;
        gSqSum += g * g;
        bSqSum += b * b;
      }
    }

    let colorStdDev = 0;
    if (visibleCount > 0) {
      const rMean = rSum / visibleCount;
      const gMean = gSum / visibleCount;
      const bMean = bSum / visibleCount;
      const rVar = Math.max(0, rSqSum / visibleCount - rMean * rMean);
      const gVar = Math.max(0, gSqSum / visibleCount - gMean * gMean);
      const bVar = Math.max(0, bSqSum / visibleCount - bMean * bMean);
      colorStdDev = (Math.sqrt(rVar) + Math.sqrt(gVar) + Math.sqrt(bVar)) / 3;
    }

    return {
      transparentRatio: total > 0 ? transparentCount / total : 0,
      avgAlpha: total > 0 ? alphaSum / (total * 255) : 1,
      isMonochrome: visibleCount > 0 ? monoCount / visibleCount >= 0.92 : true,
      colorStdDev,
    };
  } catch {
    return DEFAULT_PIXEL_STATS;
  }
}

function drawSourceToDataUrl(
  source: CanvasImageSource,
  width: number,
  height: number,
  maxPreviewPx: number
): string | null {
  if (width <= 0 || height <= 0) return null;
  try {
    const scale = Math.min(1, maxPreviewPx / Math.max(width, height));
    const dw = Math.max(1, Math.round(width * scale));
    const dh = Math.max(1, Math.round(height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = dw;
    canvas.height = dh;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(source, 0, 0, dw, dh);
    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}

function extractImagePreviewAndStats(
  obj: unknown,
  maxPreviewPx = 320
): { width: number; height: number; previewUrl: string | null; stats: PixelStats } {
  if (!obj || typeof obj !== 'object') {
    return { width: 0, height: 0, previewUrl: null, stats: DEFAULT_PIXEL_STATS };
  }

  const rec = obj as {
    width?: number;
    height?: number;
    data?: Uint8ClampedArray | Uint8Array;
    bitmap?: ImageBitmap;
    kind?: number;
  };

  if (typeof ImageBitmap !== 'undefined' && obj instanceof ImageBitmap) {
    const w = obj.width;
    const h = obj.height;
    return {
      width: w,
      height: h,
      previewUrl: drawSourceToDataUrl(obj, w, h, maxPreviewPx),
      stats: computePixelStatsFromSource(obj, w, h),
    };
  }

  if (rec.bitmap && typeof ImageBitmap !== 'undefined' && rec.bitmap instanceof ImageBitmap) {
    const w = rec.width || rec.bitmap.width;
    const h = rec.height || rec.bitmap.height;
    return {
      width: w,
      height: h,
      previewUrl: drawSourceToDataUrl(rec.bitmap, w, h, maxPreviewPx),
      stats: computePixelStatsFromSource(rec.bitmap, w, h),
    };
  }

  if (typeof HTMLCanvasElement !== 'undefined' && obj instanceof HTMLCanvasElement) {
    return {
      width: obj.width,
      height: obj.height,
      previewUrl: drawSourceToDataUrl(obj, obj.width, obj.height, maxPreviewPx),
      stats: computePixelStatsFromSource(obj, obj.width, obj.height),
    };
  }

  const w = Number(rec.width) || 0;
  const h = Number(rec.height) || 0;
  if (w > 0 && h > 0 && rec.data && rec.data.length > 0) {
    try {
      const srcCanvas = document.createElement('canvas');
      srcCanvas.width = w;
      srcCanvas.height = h;
      const ctx = srcCanvas.getContext('2d');
      if (ctx) {
        const expectedRgba = w * h * 4;
        const expectedRgb = w * h * 3;
        const expectedGray = w * h;
        const rgba = new Uint8ClampedArray(expectedRgba);

        if (rec.data.length === expectedRgba) {
          rgba.set(rec.data);
        } else if (rec.data.length === expectedRgb) {
          for (let i = 0, j = 0; i < expectedRgb; i += 3, j += 4) {
            rgba[j] = rec.data[i];
            rgba[j + 1] = rec.data[i + 1];
            rgba[j + 2] = rec.data[i + 2];
            rgba[j + 3] = 255;
          }
        } else if (rec.data.length === expectedGray) {
          for (let i = 0, j = 0; i < expectedGray; i++, j += 4) {
            const v = rec.data[i];
            rgba[j] = v;
            rgba[j + 1] = v;
            rgba[j + 2] = v;
            rgba[j + 3] = 255;
          }
        } else {
          return { width: w, height: h, previewUrl: null, stats: DEFAULT_PIXEL_STATS };
        }

        const imageData = new ImageData(rgba, w, h);
        ctx.putImageData(imageData, 0, 0);
        return {
          width: w,
          height: h,
          previewUrl: drawSourceToDataUrl(srcCanvas, w, h, maxPreviewPx),
          stats: computePixelStatsFromSource(srcCanvas, w, h),
        };
      }
    } catch {
      return { width: w, height: h, previewUrl: null, stats: DEFAULT_PIXEL_STATS };
    }
  }

  return { width: w, height: h, previewUrl: null, stats: DEFAULT_PIXEL_STATS };
}

function cropFromPageCanvas(
  pageCanvas: HTMLCanvasElement,
  bbox: NormalizedRect,
  maxPreviewPx = 280
): string | null {
  if (bbox.width <= 0.005 || bbox.height <= 0.005) return null;
  const sx = Math.max(0, Math.floor(bbox.x * pageCanvas.width));
  const sy = Math.max(0, Math.floor(bbox.y * pageCanvas.height));
  const sw = Math.max(1, Math.min(pageCanvas.width - sx, Math.ceil(bbox.width * pageCanvas.width)));
  const sh = Math.max(1, Math.min(pageCanvas.height - sy, Math.ceil(bbox.height * pageCanvas.height)));
  try {
    const scale = Math.min(1, maxPreviewPx / Math.max(sw, sh));
    const dw = Math.max(1, Math.round(sw * scale));
    const dh = Math.max(1, Math.round(sh * scale));
    const out = document.createElement('canvas');
    out.width = dw;
    out.height = dh;
    const ctx = out.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, dw, dh);
    ctx.drawImage(pageCanvas, sx, sy, sw, sh, 0, 0, dw, dh);
    return out.toDataURL('image/png');
  } catch {
    return null;
  }
}

export interface LoadPdfOptions {
  data: Uint8Array;
  fileName: string;
  fileSizeBytes: number;
  password?: string;
  onProgress?: (progress: AnalysisProgress) => void;
  signal?: AbortSignal;
}

export interface LoadPdfResult {
  analysis: DocumentAnalysis;
  document: PDFDocumentProxy;
}

export function isPasswordError(err: unknown): { needed: boolean; incorrect: boolean } {
  if (!err || typeof err !== 'object') return { needed: false, incorrect: false };
  const e = err as { name?: string; code?: number };
  if (e.name === 'PasswordException') {
    return {
      needed: true,
      incorrect: e.code === 2,
    };
  }
  return { needed: false, incorrect: false };
}

export async function analyzePdfDocument(options: LoadPdfOptions): Promise<LoadPdfResult> {
  const { data, fileName, fileSizeBytes, password, onProgress, signal } = options;
  const startedAt = performance.now();

  onProgress?.({ phase: 'loading', currentPage: 0, totalPages: 0, fileName });

  // Always clone the buffer because PDF.js transfers ownership to the worker.
  const loadingTask = pdfjsLib.getDocument({
    data: data.slice(),
    password: password || undefined,
  });

  if (signal) {
    signal.addEventListener(
      'abort',
      () => {
        loadingTask.destroy().catch(() => undefined);
      },
      { once: true }
    );
  }

  const pdfDoc = await loadingTask.promise;

  let title: string | null = null;
  let author: string | null = null;
  try {
    const meta = await pdfDoc.getMetadata();
    const info = meta?.info as Record<string, unknown> | undefined;
    if (typeof info?.Title === 'string' && info.Title.trim()) title = info.Title.trim();
    if (typeof info?.Author === 'string' && info.Author.trim()) author = info.Author.trim();
  } catch {
    // Metadata is optional
  }

  const totalPages = pdfDoc.numPages;
  const pages: PageAnalysis[] = [];
  const globalNameCounts = new Map<string, number>();

  for (let pageNumber = 1; pageNumber <= totalPages; pageNumber++) {
    if (signal?.aborted) {
      await loadingTask.destroy().catch(() => undefined);
      throw new DOMException('Analysis cancelled', 'AbortError');
    }

    onProgress?.({
      phase: 'scanning',
      currentPage: pageNumber,
      totalPages,
      fileName,
    });

    const page = await pdfDoc.getPage(pageNumber);
    const baseViewport = page.getViewport({ scale: 1 });
    const aspectRatio = baseViewport.height > 0 ? baseViewport.width / baseViewport.height : 0.772;

    // Render thumbnail first so page.objs / commonObjs are fully decoded for preview extraction.
    const targetThumbWidth = totalPages > 60 ? 180 : 260;
    const thumbScale = Math.min(1.5, targetThumbWidth / Math.max(1, baseViewport.width));
    const thumbViewport = page.getViewport({ scale: thumbScale });
    const thumbCanvas = document.createElement('canvas');
    thumbCanvas.width = Math.max(1, Math.round(thumbViewport.width));
    thumbCanvas.height = Math.max(1, Math.round(thumbViewport.height));
    const thumbCtx = thumbCanvas.getContext('2d');
    let thumbnailUrl = '';

    if (thumbCtx) {
      thumbCtx.fillStyle = '#FFFFFF';
      thumbCtx.fillRect(0, 0, thumbCanvas.width, thumbCanvas.height);
      await page.render({
        canvas: thumbCanvas,
        canvasContext: thumbCtx,
        viewport: thumbViewport,
      }).promise;
      thumbnailUrl = thumbCanvas.toDataURL('image/jpeg', 0.82);
    }

    // Extract text boxes + character count to detect slide backgrounds & text drop shadows.
    let textCharCount = 0;
    const textBoxes: TextBox[] = [];
    try {
      const textContent = await page.getTextContent();
      for (const item of textContent.items) {
        if ('str' in item && typeof item.str === 'string') {
          const compactLen = item.str.replace(/\s+/g, '').length;
          if (compactLen === 0) continue;
          textCharCount += compactLen;

          const tr = item.transform;
          if (Array.isArray(tr) && tr.length >= 6) {
            const tx = tr[4];
            const ty = tr[5];
            const fontH = Math.max(Math.hypot(tr[2], tr[3]), item.height || 0, 8);
            const itemW = Math.max(Math.abs(item.width || 0), fontH * 0.44 * item.str.length);
            const corners: [number, number][] = [
              [tx, ty - fontH * 0.3],
              [tx + itemW, ty - fontH * 0.3],
              [tx, ty + fontH * 1.15],
              [tx + itemW, ty + fontH * 1.15],
            ];
            let minX = Infinity;
            let maxX = -Infinity;
            let minY = Infinity;
            let maxY = -Infinity;
            for (const pt of corners) {
              const vp = applyTransform(baseViewport.transform, pt);
              minX = Math.min(minX, vp[0]);
              maxX = Math.max(maxX, vp[0]);
              minY = Math.min(minY, vp[1]);
              maxY = Math.max(maxY, vp[1]);
            }
            const x0 = Math.max(0, Math.min(1, minX / baseViewport.width));
            const y0 = Math.max(0, Math.min(1, minY / baseViewport.height));
            const x1 = Math.max(0, Math.min(1, maxX / baseViewport.width));
            const y1 = Math.max(0, Math.min(1, maxY / baseViewport.height));
            if (x1 > x0 && y1 > y0) {
              const trimmed = item.str.trim();
              if (trimmed.length > 0) {
                textBoxes.push({
                  rect: { x: x0, y: y0, width: x1 - x0, height: y1 - y0 },
                  charCount: compactLen,
                  text: trimmed,
                });
              }
            }
          }
        }
      }
    } catch {
      textCharCount = 0;
    }

    const textSegments = groupTextBoxesIntoSegments(textBoxes);

    // Inspect operator list for all image-painting operations and their transforms.
    const opList = await page.getOperatorList();
    const OPS = pdfjsLib.OPS;
    const Util = pdfjsLib.Util;

    let ctm = [...IDENTITY_MATRIX];
    const ctmStack: number[][] = [];
    const rawImages: DetectedImage[] = [];
    let imageIdx = 0;
    const seenOnPage = new Set<string>();

    for (let i = 0; i < opList.fnArray.length; i++) {
      const fn = opList.fnArray[i];
      const args = opList.argsArray[i];

      if (fn === OPS.save) {
        ctmStack.push([...ctm]);
      } else if (fn === OPS.restore) {
        ctm = ctmStack.pop() ?? [...IDENTITY_MATRIX];
      } else if (fn === OPS.transform && Array.isArray(args) && args.length >= 6) {
        ctm = Util.transform(ctm, args as number[]);
      } else if (fn === OPS.paintFormXObjectBegin) {
        ctmStack.push([...ctm]);
        if (Array.isArray(args) && Array.isArray(args[0]) && args[0].length >= 6) {
          ctm = Util.transform(ctm, args[0] as number[]);
        }
      } else if (fn === OPS.paintFormXObjectEnd) {
        ctm = ctmStack.pop() ?? [...IDENTITY_MATRIX];
      } else if (
        fn === OPS.paintImageXObject ||
        fn === OPS.paintImageMaskXObject ||
        fn === OPS.paintSolidColorImageMask ||
        fn === OPS.paintInlineImageXObject ||
        fn === OPS.paintImageXObjectRepeat ||
        fn === OPS.paintImageMaskXObjectRepeat ||
        fn === OPS.paintInlineImageXObjectGroup
      ) {
        imageIdx += 1;
        let kind: ImageKind = 'xobject';
        let isMask = false;
        let isSolidMask = false;
        let objName = `inline_p${pageNumber}_${imageIdx}`;
        let objData: unknown = null;

        if (fn === OPS.paintImageXObject) {
          kind = 'xobject';
          objName = typeof args?.[0] === 'string' ? args[0] : objName;
          objData = await lookupPdfObject(page, objName);
        } else if (fn === OPS.paintImageMaskXObject) {
          kind = 'mask';
          isMask = true;
          const arg0 = args?.[0];
          if (typeof arg0 === 'string') {
            objName = arg0;
            objData = await lookupPdfObject(page, arg0);
          } else {
            objData = arg0;
          }
        } else if (fn === OPS.paintSolidColorImageMask) {
          kind = 'solid_mask';
          isMask = true;
          isSolidMask = true;
          objName = `solid_mask_p${pageNumber}_${imageIdx}`;
        } else if (fn === OPS.paintInlineImageXObject) {
          kind = 'inline';
          objData = args?.[0];
          objName = `inline_p${pageNumber}_${imageIdx}`;
        } else if (fn === OPS.paintImageXObjectRepeat) {
          kind = 'repeat';
          objName = typeof args?.[0] === 'string' ? args[0] : objName;
          objData = await lookupPdfObject(page, objName);
        } else if (fn === OPS.paintImageMaskXObjectRepeat) {
          kind = 'mask';
          isMask = true;
          objName = typeof args?.[0] === 'string' ? args[0] : objName;
          objData = await lookupPdfObject(page, objName);
        } else if (fn === OPS.paintInlineImageXObjectGroup) {
          kind = 'inline';
          objData = args?.[0];
          objName = `inline_group_p${pageNumber}_${imageIdx}`;
        }

        const { bbox, renderedWidthPt, renderedHeightPt } = unitSquareToNormalizedBbox(
          ctm,
          baseViewport.transform,
          baseViewport.width,
          baseViewport.height
        );

        const extracted = extractImagePreviewAndStats(objData);
        const coverage = Math.min(1, bbox.width * bbox.height);
        const {
          overlappingTextChars,
          textOverlapRatio,
          horizontalTextSpanRatio,
        } = measureTextOverlap(bbox, textBoxes);
        const fallbackPreview =
          !extracted.previewUrl && !isSolidMask
            ? cropFromPageCanvas(thumbCanvas, bbox)
            : null;

        // Classify common non-content rasters created by PowerPoint / Keynote / Google Slides exports
        const minSidePt = Math.min(renderedWidthPt, renderedHeightPt);
        const maxSidePt = Math.max(renderedWidthPt, renderedHeightPt);
        const aspectRatioImg = minSidePt > 0 ? maxSidePt / minSidePt : 999;

        const isSlideBackground =
          !isSolidMask && coverage >= 0.78 && textCharCount >= 25;

        const isThinDivider =
          !isSolidMask &&
          !isSlideBackground &&
          (minSidePt < 16 || (aspectRatioImg >= 8 && minSidePt < 28));

        const isSoftShadowLike =
          isMask ||
          extracted.stats.transparentRatio >= 0.12 ||
          extracted.stats.avgAlpha < 0.88 ||
          (extracted.stats.isMonochrome && extracted.stats.colorStdDev < 55) ||
          extracted.stats.colorStdDev < 22;

        const isTextOverlay =
          !isSolidMask &&
          !isSlideBackground &&
          !isThinDivider &&
          (
            // Real PDF heading/text directly fills a notable fraction of this image box
            (overlappingTextChars >= 1.2 && textOverlapRatio >= 0.10) ||
            // Short heading-height tile (including split drop-shadow slices) spanned across by text
            (bbox.height <= 0.20 && horizontalTextSpanRatio >= 0.30 && textOverlapRatio >= 0.06) ||
            // Monochrome / transparent / flat soft shadow overlapping any selectable text
            (overlappingTextChars >= 0.4 && isSoftShadowLike) ||
            // Tiny flat single-tone slice behind a heading edge
            (overlappingTextChars >= 0.5 && horizontalTextSpanRatio >= 0.65) ||
            // Small flat solid-color box with virtually no photographic detail
            (coverage < 0.12 && extracted.stats.colorStdDev < 10)
          );

        if (!isSolidMask && fn !== OPS.paintInlineImageXObject && !seenOnPage.has(objName)) {
          seenOnPage.add(objName);
          globalNameCounts.set(objName, (globalNameCounts.get(objName) ?? 0) + 1);
        }

        rawImages.push({
          id: `p${pageNumber}-img${imageIdx}`,
          pageNumber,
          name: objName,
          kind,
          isMask,
          isSolidMask,
          width: extracted.width,
          height: extracted.height,
          renderedWidthPt,
          renderedHeightPt,
          coverage,
          bbox,
          colorMode: getColorModeLabel(objData, isMask),
          previewUrl: extracted.previewUrl ?? fallbackPreview,
          globalOccurrences: 1,
          isFullPageScan: coverage >= 0.7 && !isSolidMask && !isSlideBackground,
          overlappingTextChars,
          textOverlapRatio,
          horizontalTextSpanRatio,
          transparentRatio: extracted.stats.transparentRatio,
          avgAlpha: extracted.stats.avgAlpha,
          isMonochrome: extracted.stats.isMonochrome,
          colorStdDev: extracted.stats.colorStdDev,
          isSlideBackground,
          isTextOverlay,
          isThinDivider,
        });
      }
    }

    pages.push({
      pageNumber,
      widthPt: baseViewport.width,
      heightPt: baseViewport.height,
      rotation: page.rotate,
      textCharCount,
      textSegments,
      thumbnailUrl,
      aspectRatio,
      images: rawImages,
    });

    if (totalPages > 40) {
      page.cleanup();
    }
  }

  for (const page of pages) {
    for (const img of page.images) {
      img.globalOccurrences = globalNameCounts.get(img.name) ?? 1;
    }
  }

  const durationMs = performance.now() - startedAt;

  return {
    analysis: {
      fileName,
      fileSizeBytes,
      pageCount: totalPages,
      title,
      author,
      analyzedAt: new Date().toISOString(),
      durationMs,
      pages,
    },
    document: pdfDoc,
  };
}

export async function renderHighResPage(
  pdfDoc: PDFDocumentProxy,
  pageNumber: number,
  canvas: HTMLCanvasElement,
  maxWidth = 960
): Promise<{ width: number; height: number }> {
  const page = await pdfDoc.getPage(pageNumber);
  const baseViewport = page.getViewport({ scale: 1 });
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const cssScale = maxWidth / Math.max(1, baseViewport.width);
  const renderViewport = page.getViewport({ scale: cssScale * dpr });

  canvas.width = Math.max(1, Math.round(renderViewport.width));
  canvas.height = Math.max(1, Math.round(renderViewport.height));

  const ctx = canvas.getContext('2d');
  if (!ctx) return { width: baseViewport.width, height: baseViewport.height };

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  await page.render({
    canvas,
    canvasContext: ctx,
    viewport: renderViewport,
  }).promise;

  return { width: baseViewport.width, height: baseViewport.height };
}
