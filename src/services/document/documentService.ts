/**
 * Document Service — Unified orchestrator for multi-file validation,
 * extraction, question identification, and progress reporting.
 */

import { validateUploadedFile, SupportedFileCategory } from './fileValidator';
import { processPdfFile } from './pdfProcessor';
import { processDocxFile } from './docxProcessor';
import { extractQuestionsFromText, ExtractedQuestion } from './questionExtractor';

export interface ProcessedDocument {
  id: string;
  file: File;
  fileName: string;
  fileSizeBytes: number;
  category: SupportedFileCategory;
  pageCount: number;
  extractedText: string;
  questions: ExtractedQuestion[];
  attachedImages: File[];
  warnings: string[];
  previewUrl?: string;
}

export async function processDocumentFile(
  file: File,
  onProgress?: (status: string) => void
): Promise<ProcessedDocument> {
  onProgress?.(`Validating ${file.name}...`);
  const validation = await validateUploadedFile(file);
  if (!validation.valid || !validation.category) {
    throw new Error(validation.error || `Invalid file: ${file.name}`);
  }

  const category = validation.category;
  const id = `doc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  if (category === 'image') {
    const previewUrl = URL.createObjectURL(file);
    return {
      id,
      file,
      fileName: file.name,
      fileSizeBytes: file.size,
      category: 'image',
      pageCount: 1,
      extractedText: '',
      questions: [],
      attachedImages: [file],
      warnings: [],
      previewUrl,
    };
  }

  if (category === 'pdf') {
    const pdfResult = await processPdfFile(file, (curr, total) => {
      onProgress?.(`Reading PDF page ${curr} of ${total}...`);
    });
    const questions = extractQuestionsFromText(
      pdfResult.combinedText,
      pdfResult.pages.map((p) => ({ page: p.pageNumber, text: p.text }))
    );

    if (questions.length === 0 && pdfResult.scannedPageImages.length === 0) {
      throw new Error(`No mathematical content or text could be extracted from "${file.name}".`);
    }

    return {
      id,
      file,
      fileName: file.name,
      fileSizeBytes: file.size,
      category: 'pdf',
      pageCount: pdfResult.pageCount,
      extractedText: pdfResult.combinedText,
      questions,
      attachedImages: pdfResult.scannedPageImages,
      warnings: pdfResult.warnings,
    };
  }

  if (category === 'docx') {
    onProgress?.(`Extracting Word document ${file.name}...`);
    const docxResult = await processDocxFile(file);
    const questions = extractQuestionsFromText(docxResult.text);

    return {
      id,
      file,
      fileName: file.name,
      fileSizeBytes: file.size,
      category: 'docx',
      pageCount: 1,
      extractedText: docxResult.text,
      questions,
      attachedImages: docxResult.embeddedImages,
      warnings: docxResult.warnings,
    };
  }

  throw new Error(`Unsupported file category: ${category}`);
}
