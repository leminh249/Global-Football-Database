const ALLOWED_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/svg+xml',
]);

const MAX_FILE_BYTES = 2 * 1024 * 1024;
const TARGET_SIZE = 128;
const LOGO_ERROR_MESSAGE = 'Choose a PNG, JPEG, WebP or SVG under 2 MB.';

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error(LOGO_ERROR_MESSAGE));
      }
    };
    reader.onerror = () => reject(new Error(LOGO_ERROR_MESSAGE));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(LOGO_ERROR_MESSAGE));
    img.src = src;
  });
}

/** Validates an uploaded logo file and normalizes it to a 128x128 centre-cover PNG data URL. */
export async function processLogoFile(file: File): Promise<string> {
  if (!ALLOWED_MIME_TYPES.has(file.type) || file.size > MAX_FILE_BYTES) {
    throw new Error(LOGO_ERROR_MESSAGE);
  }

  try {
    const dataUrl = await readFileAsDataUrl(file);
    const img = await loadImage(dataUrl);
    const width = img.naturalWidth || img.width;
    const height = img.naturalHeight || img.height;
    if (width <= 0 || height <= 0) {
      throw new Error(LOGO_ERROR_MESSAGE);
    }

    const canvas = document.createElement('canvas');
    canvas.width = TARGET_SIZE;
    canvas.height = TARGET_SIZE;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error(LOGO_ERROR_MESSAGE);
    }

    const cropSize = Math.min(width, height);
    const sx = (width - cropSize) / 2;
    const sy = (height - cropSize) / 2;
    ctx.drawImage(img, sx, sy, cropSize, cropSize, 0, 0, TARGET_SIZE, TARGET_SIZE);
    return canvas.toDataURL('image/png');
  } catch {
    throw new Error(LOGO_ERROR_MESSAGE);
  }
}
