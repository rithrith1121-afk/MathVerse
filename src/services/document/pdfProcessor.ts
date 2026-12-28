/**
 * PDF Processor — Reads all pages of a PDF using pdfjs-dist.
 * Extracts text from digital PDFs and renders scanned/image-based pages
 * to PNG File objects for Vision AI / OCR processing.
 */

import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { sanitizeExtractedText } from './fileValidator';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface PdfPageResult {
  pageNumber: number;
  text: string;
  isScanned: boolean;
  pageImageFile?: File;
}

export interface PdfProcessResult {
  pageCount: number;
  pages: PdfPageResult[];
  combinedText: string;
  scannedPageImages: File[];
  warnings: string[];
}

export async function processPdfFile(
  file: File,
  onProgress?: (currentPage: number, totalPages: number) => void
): Promise<PdfProcessResult> {
  const arrayBuffer = await file.arrayBuffer();

  let pdfDoc: pdfjsLib.PDFDocumentProxy;
  try {
    const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
    pdfDoc = await loadingTask.promise;
  } catch (err: unknown) {
    if (err && typeof err === 'object' && 'name' in err && (err as { name: string }).name === 'PasswordException') {
      throw new Error('This PDF is password-protected. Please remove the password and upload it again.');
    }
    throw new Error(`Unable to read PDF "${file.name}". The file may be corrupted.`);
  }

  const pageCount = pdfDoc.numPages;
  if (pageCount === 0) {
    throw new Error('The uploaded PDF has 0 pages.');
  }

  const pages: PdfPageResult[] = [];
  const scannedPageImages: File[] = [];
  const warnings: string[] = [];

  for (let pageNum = 1; pageNum <= pageCount; pageNum++) {
    onProgress?.(pageNum, pageCount);
    const page = await pdfDoc.getPage(pageNum);
    const textContent = await page.getTextContent();

    // Reconstruct lines using Y-coordinate changes
    let lastY: number | null = null;
    const lines: string[] = [];
    let currentLine = '';

    for (const item of textContent.items) {
      if (!('str' in item)) continue;
      const y = item.transform?.[5] ?? null;
      if (lastY !== null && y !== null && Math.abs(y - lastY) > 4) {
        if (currentLine.trim()) lines.push(currentLine.trim());
        currentLine = item.str;
      } else {
        currentLine += (currentLine && item.str && !currentLine.endsWith(' ') ? ' ' : '') + item.str;
      }
      if (y !== null) lastY = y;
    }
    if (currentLine.trim()) lines.push(currentLine.trim());

    const pageText = sanitizeExtractedText(lines.join('\n'));
    const isScanned = pageText.length < 40;

    let pageImageFile: File | undefined;
    if (isScanned) {
      // Render scanned page to canvas at 2x scale for crisp mathematical OCR
      const viewport = page.getViewport({ scale: 2.0 });
      const canvas = document.createElement('canvas');
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      const ctx = canvas.getContext('2d');
      if (ctx) {
        await page.render({ canvasContext: ctx, viewport, canvas }).promise;
        const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
        if (blob) {
          pageImageFile = new File([blob], `${file.name}_page_${pageNum}.png`, { type: 'image/png' });
          scannedPageImages.push(pageImageFile);
        }
      }
    }

    pages.push({
      pageNumber: pageNum,
      text: pageText,
      isScanned,
      pageImageFile,
    });
  }

  if (scannedPageImages.length > 0) {
    warnings.push(
      `${scannedPageImages.length} of ${pageCount} page(s) appear scanned/image-based and will be processed with Vision AI.`
    );
  }

  const combinedText = pages
    .map((p) => `--- Page ${p.pageNumber} ---\n${p.text || '[Scanned Page - Image Attached]'}`)
    .join('\n\n');

  return {
    pageCount,
    pages,
    combinedText,
    scannedPageImages,
    warnings,
  };
}
