export type ToolCategoryId =
  | 'organize'
  | 'edit'
  | 'convert'
  | 'optimize'
  | 'security';

export type ToolId =
  | 'merge-pdf'
  | 'split-pdf'
  | 'remove-pages'
  | 'extract-pages'
  | 'rotate-pdf'
  | 'reorder-pages'
  | 'add-text'
  | 'highlight-pdf'
  | 'draw-pdf'
  | 'add-images'
  | 'add-signature'
  | 'add-watermark'
  | 'add-page-numbers'
  | 'jpg-to-pdf'
  | 'png-to-pdf'
  | 'images-to-pdf'
  | 'pdf-to-jpg'
  | 'pdf-to-png'
  | 'word-to-pdf'
  | 'pdf-to-word'
  | 'image-converter'
  | 'compress-pdf'
  | 'repair-pdf'
  | 'flatten-pdf'
  | 'protect-pdf'
  | 'unlock-pdf'
  | 'remove-metadata';

export type AppView =
  | { type: 'home' }
  | { type: 'tools'; category?: ToolCategoryId }
  | { type: 'pricing' }
  | { type: 'about' }
  | { type: 'notfound' }
  | { type: 'tool'; toolId: ToolId; initialFile?: File }
  | { type: 'editor'; initialFile?: File; initialTool?: EditorToolMode };

export type LegalModalType = 'about' | 'contact' | 'privacy' | 'terms' | null;

export interface ToolDefinition {
  id: ToolId;
  name: string;
  shortName: string;
  description: string;
  category: ToolCategoryId;
  popular?: boolean;
  isEditorMode?: EditorToolMode;
  acceptedTypes: string[];
  acceptLabel: string;
  multiple?: boolean;
  icon: string;
  badge?: string;
}

export interface CategoryMeta {
  id: ToolCategoryId;
  label: string;
  description: string;
  bgClass: string;
  textClass: string;
  borderClass: string;
  ringClass: string;
  accentHex: string;
}

export interface ProcessedResult {
  blob: Blob;
  filename: string;
  mimeType: string;
  originalSize?: number;
  outputSize: number;
  pageCount?: number;
  notes?: string[];
  warning?: string;
  stats?: { label: string; value: string }[];
  canOpenInEditor?: boolean;
}

export interface PdfMetadataInfo {
  title?: string;
  author?: string;
  subject?: string;
  keywords?: string;
  creator?: string;
  producer?: string;
  creationDate?: string;
  modificationDate?: string;
  hasXmpMetadata: boolean;
  pageCount: number;
  pdfVersion?: string;
}

export type EditorToolMode =
  | 'select'
  | 'text'
  | 'highlight'
  | 'draw'
  | 'rect'
  | 'ellipse'
  | 'line'
  | 'arrow'
  | 'image'
  | 'signature'
  | 'whiteout';

export interface Point {
  x: number; // Normalized 0..1 relative to page width
  y: number; // Normalized 0..1 relative to page height (top-down)
}

export interface BaseAnnotation {
  id: string;
  pageIndex: number; // 0-based
  type: Exclude<EditorToolMode, 'select'>;
  color: string;
  opacity: number;
}

export interface TextAnnotation extends BaseAnnotation {
  type: 'text';
  x: number;
  y: number;
  text: string;
  fontSize: number; // In PDF points relative to page width scale
  fontFamily: 'Helvetica' | 'Times' | 'Courier';
  bold?: boolean;
  italic?: boolean;
}

export interface HighlightAnnotation extends BaseAnnotation {
  type: 'highlight';
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface WhiteoutAnnotation extends BaseAnnotation {
  type: 'whiteout';
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ShapeAnnotation extends BaseAnnotation {
  type: 'rect' | 'ellipse' | 'line' | 'arrow';
  x: number;
  y: number;
  width: number;
  height: number;
  strokeWidth: number;
  fillColor?: string;
}

export interface DrawAnnotation extends BaseAnnotation {
  type: 'draw';
  points: Point[];
  strokeWidth: number;
}

export interface ImageAnnotation extends BaseAnnotation {
  type: 'image' | 'signature';
  x: number;
  y: number;
  width: number;
  height: number;
  dataUrl: string;
  aspectRatio: number;
}

export type EditorAnnotation =
  | TextAnnotation
  | HighlightAnnotation
  | WhiteoutAnnotation
  | ShapeAnnotation
  | DrawAnnotation
  | ImageAnnotation;

export interface PdfPageInfo {
  pageNumber: number; // 1-based original
  width: number;
  height: number;
  rotation: number;
}
