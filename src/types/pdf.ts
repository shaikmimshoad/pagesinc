export type ImageKind = 'xobject' | 'inline' | 'mask' | 'solid_mask' | 'repeat';

export type FilterReason =
  | 'background'
  | 'text_overlay'
  | 'thin_divider'
  | 'mask'
  | 'solid_mask'
  | 'repeated'
  | 'too_small';

export interface NormalizedRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface TextSegment {
  text: string;
  rect: NormalizedRect;
  /** Average font height in normalized page height units (0..1). */
  fontHeightNorm: number;
}

export interface DetectedImage {
  id: string;
  pageNumber: number;
  name: string;
  kind: ImageKind;
  isMask: boolean;
  isSolidMask: boolean;
  /** Native pixel width from PDF image stream (0 if unavailable). */
  width: number;
  /** Native pixel height from PDF image stream (0 if unavailable). */
  height: number;
  /** Rendered width in PDF points on the page. */
  renderedWidthPt: number;
  /** Rendered height in PDF points on the page. */
  renderedHeightPt: number;
  /** Fraction of page area covered (0 to 1). */
  coverage: number;
  /** Bounding box in normalized top-left page coordinates [0..1]. */
  bbox: NormalizedRect;
  /** Color space / format label if known (e.g. RGB, RGBA, Grayscale, 1-bit mask). */
  colorMode: string;
  /** Optional PNG data URL extracted from the embedded image object. */
  previewUrl: string | null;
  /** How many times this underlying object name appears across the entire PDF. */
  globalOccurrences: number;
  /** Whether the image covers >= 70% of the page area. */
  isFullPageScan: boolean;
  /** How many selectable PDF text characters sit inside this image box (proportional for partial overlaps). */
  overlappingTextChars: number;
  /** Fraction of this image box area overlapped by PDF text bounding boxes (0..1). */
  textOverlapRatio: number;
  /** Fraction of this image box width spanned by overlapping PDF text (0..1). */
  horizontalTextSpanRatio: number;
  /** Fraction of sampled pixels that are semi- or fully transparent (0..1). */
  transparentRatio: number;
  /** Mean alpha across sampled pixels (0..1). */
  avgAlpha: number;
  /** True if nearly all opaque pixels are grayscale/achromatic. */
  isMonochrome: boolean;
  /** Average RGB standard deviation across sampled pixels. */
  colorStdDev: number;
  /** True when the image behaves like a slide background behind text. */
  isSlideBackground: boolean;
  /** True when the image behaves like a text drop-shadow, glow, or text overlay effect. */
  isTextOverlay: boolean;
  /** True when the image is a thin decorative line or divider shadow. */
  isThinDivider: boolean;
}

export interface DetectedImageWithCaption extends DetectedImage {
  /** Text detected strictly underneath this image (null if none). */
  captionText: string | null;
  /** Bounding box around the detected under-image text lines. */
  captionBbox: NormalizedRect | null;
  /** Individual lines captured directly below this image. */
  captionLines: string[];
}

export interface PageAnalysis {
  pageNumber: number;
  widthPt: number;
  heightPt: number;
  rotation: number;
  textCharCount: number;
  /** Grouped horizontal text segments used for strict under-image caption detection. */
  textSegments: TextSegment[];
  thumbnailUrl: string;
  aspectRatio: number;
  images: DetectedImage[];
}

export interface DetectionFilters {
  minDimensionPx: number;
  includeMasks: boolean;
  includeSolidMasks: boolean;
  excludeRepeated: boolean;
  excludeBackgrounds: boolean;
  excludeTextOverlays: boolean;
  excludeThinDividers: boolean;
}

export interface FilteredOutItem {
  image: DetectedImage;
  reason: FilterReason;
  label: string;
}

export interface FilteredPageSummary {
  page: PageAnalysis;
  matchedImages: DetectedImageWithCaption[];
  filteredOut: FilteredOutItem[];
  hiddenImageCount: number;
  hasImages: boolean;
  isLikelyScan: boolean;
  classification: 'images' | 'scan' | 'text' | 'blank';
}

export interface DocumentAnalysis {
  fileName: string;
  fileSizeBytes: number;
  pageCount: number;
  title: string | null;
  author: string | null;
  analyzedAt: string;
  durationMs: number;
  pages: PageAnalysis[];
}

export interface AnalysisProgress {
  phase: 'loading' | 'scanning';
  currentPage: number;
  totalPages: number;
  fileName: string;
}

export type PageFilterTab = 'all' | 'with_images' | 'without_images';
export type WorkspaceSection = 'overview' | 'gallery';
export type ListViewMode = 'grid' | 'table';
