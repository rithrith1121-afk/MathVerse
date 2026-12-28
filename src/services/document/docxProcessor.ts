/**
 * DOCX Processor — Extracts paragraphs, headings, tables, and embedded images
 * from Microsoft Word (.docx) files using mammoth.
 */

import mammoth from 'mammoth';
import { sanitizeExtractedText } from './fileValidator';

export interface DocxProcessResult {
  text: string;
  embeddedImages: File[];
  warnings: string[];
}

function htmlToStructuredText(html: string): string {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');
  const blocks: string[] = [];

  const walk = (node: Element) => {
    const tag = node.tagName.toLowerCase();
    if (tag === 'table') {
      const rows: string[] = [];
      node.querySelectorAll('tr').forEach((tr) => {
        const cells: string[] = [];
        tr.querySelectorAll('th, td').forEach((cell) => {
          cells.push((cell.textContent ?? '').replace(/\s+/g, ' ').trim());
        });
        if (cells.some(Boolean)) rows.push(`| ${cells.join(' | ')} |`);
      });
      if (rows.length > 0) blocks.push(rows.join('\n'));
      return;
    }

    if (['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'li'].includes(tag)) {
      const text = (node.textContent ?? '').replace(/\s+/g, ' ').trim();
      if (text) blocks.push(tag === 'li' ? `• ${text}` : text);
      return;
    }

    Array.from(node.children).forEach(walk);
  };

  Array.from(doc.body.children).forEach(walk);
  return blocks.join('\n\n');
}

export async function processDocxFile(file: File): Promise<DocxProcessResult> {
  const arrayBuffer = await file.arrayBuffer();
  const embeddedImages: File[] = [];
  const warnings: string[] = [];
  let imageCounter = 0;

  try {
    const result = await mammoth.convertToHtml(
      { arrayBuffer },
      {
        convertImage: mammoth.images.imgElement(async (image) => {
          imageCounter += 1;
          const base64 = await image.read('base64');
          const contentType = image.contentType || 'image/png';
          const ext = contentType.split('/')[1] || 'png';
          const binary = atob(base64);
          const bytes = new Uint8Array(binary.length);
          for (let i = 0; i < binary.length; i++) {
            bytes[i] = binary.charCodeAt(i);
          }
          const imgFile = new File([bytes], `${file.name}_img_${imageCounter}.${ext}`, {
            type: contentType,
          });
          embeddedImages.push(imgFile);
          return { src: `[Embedded Image ${imageCounter}]` };
        }),
      }
    );

    const structuredText = sanitizeExtractedText(htmlToStructuredText(result.value));

    if (!structuredText && embeddedImages.length === 0) {
      throw new Error('The uploaded Word document appears to be empty.');
    }

    if (embeddedImages.length > 0) {
      warnings.push(
        `Detected ${embeddedImages.length} embedded image(s) in "${file.name}".`
      );
    }

    return {
      text: structuredText,
      embeddedImages,
      warnings,
    };
  } catch (err: unknown) {
    if (err instanceof Error && err.message.includes('empty')) {
      throw err;
    }
    throw new Error(`Unable to parse Word document "${file.name}". The file may be corrupted or encrypted.`);
  }
}
