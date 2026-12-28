/**
 * File Validator & Security Sanitizer for MathVerse Multi-File Upload
 * Validates extension, MIME type, magic-byte signature, and file size.
 */

export type SupportedFileCategory = 'image' | 'pdf' | 'docx' | 'doc';

export interface FileValidationResult {
  valid: boolean;
  category?: SupportedFileCategory;
  error?: string;
}

export const MAX_FILE_SIZE_BYTES = 20 * 1024 * 1024; // 20 MB

const EXTENSION_MAP: Record<string, SupportedFileCategory> = {
  png: 'image',
  jpg: 'image',
  jpeg: 'image',
  webp: 'image',
  pdf: 'pdf',
  docx: 'docx',
  doc: 'doc',
};

const ALLOWED_MIME_PREFIXES: Record<SupportedFileCategory, string[]> = {
  image: ['image/png', 'image/jpeg', 'image/webp'],
  pdf: ['application/pdf'],
  docx: [
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/zip',
    'application/octet-stream',
  ],
  doc: ['application/msword', 'application/octet-stream'],
};

function getExtension(filename: string): string {
  const parts = filename.toLowerCase().split('.');
  return parts.length > 1 ? parts[parts.length - 1] : '';
}

async function readMagicBytes(file: File, length = 12): Promise<Uint8Array> {
  const slice = file.slice(0, length);
  const buffer = await slice.arrayBuffer();
  return new Uint8Array(buffer);
}

function matchesSignature(bytes: Uint8Array, category: SupportedFileCategory, ext: string): boolean {
  if (bytes.length < 4) return false;

  if (category === 'pdf') {
    // %PDF-
    return bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46;
  }

  if (category === 'docx') {
    // PK\x03\x04 (ZIP container)
    return bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
  }

  if (category === 'doc') {
    // OLE2 Compound File: D0 CF 11 E0
    return bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0;
  }

  if (category === 'image') {
    if (ext === 'png') {
      return bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
    }
    if (ext === 'jpg' || ext === 'jpeg') {
      return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    }
    if (ext === 'webp') {
      // RIFF....WEBP
      return (
        bytes.length >= 12 &&
        bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
        bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
      );
    }
  }

  return true;
}

export async function validateUploadedFile(file: File): Promise<FileValidationResult> {
  if (!file || file.size === 0) {
    return { valid: false, error: 'The selected file is empty (0 bytes).' };
  }

  if (file.size > MAX_FILE_SIZE_BYTES) {
    const sizeMB = (file.size / (1024 * 1024)).toFixed(1);
    return {
      valid: false,
      error: `File "${file.name}" (${sizeMB} MB) exceeds the 20 MB limit.`,
    };
  }

  const ext = getExtension(file.name);
  const category = EXTENSION_MAP[ext];
  if (!category) {
    return {
      valid: false,
      error: `Unsupported file format ".${ext || 'unknown'}". Supported: PNG, JPG, JPEG, WEBP, PDF, DOCX.`,
    };
  }

  if (category === 'doc') {
    return {
      valid: false,
      category: 'doc',
      error:
        'Legacy .doc format is not directly supported in the browser. Please open the file in Word/Google Docs and save/export it as .docx, then upload again.',
    };
  }

  if (file.type && !ALLOWED_MIME_PREFIXES[category].includes(file.type)) {
    return {
      valid: false,
      error: `Invalid MIME type "${file.type}" for .${ext} file.`,
    };
  }

  try {
    const bytes = await readMagicBytes(file, 12);
    if (!matchesSignature(bytes, category, ext)) {
      return {
        valid: false,
        error: `File "${file.name}" appears corrupted or does not match its .${ext} file signature.`,
      };
    }
  } catch {
    return {
      valid: false,
      error: `Unable to read "${file.name}". Please try another file.`,
    };
  }

  return { valid: true, category };
}

/** Sanitize extracted document text to strip control characters and unsafe markup */
export function sanitizeExtractedText(text: string): string {
  return text
    .replace(/\u0000/g, '')
    .replace(/[\x01-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .trim();
}
