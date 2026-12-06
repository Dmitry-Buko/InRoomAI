/**
 * Клиентские утилиты подготовки изображений для стабильной работы
 * с ограничениями Supabase Free Tier (Edge Functions payload & CPU limits)
 * и гарантированной доставки локальных/относительных визуалов материалов в Gemini.
 */

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Не удалось загрузить изображение: ${src}`));
    img.src = src;
  });
}

function drawToCompressedDataUrl(
  img: HTMLImageElement,
  maxDimension: number,
  quality: number
): string {
  const { naturalWidth: w, naturalHeight: h } = img;
  const scale = Math.min(1, maxDimension / Math.max(w, h));
  const targetW = Math.max(1, Math.round(w * scale));
  const targetH = Math.max(1, Math.round(h * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D недоступен в браузере.');
  }
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.drawImage(img, 0, 0, targetW, targetH);
  return canvas.toDataURL('image/jpeg', quality);
}

/**
 * Сжимает файл фото комнаты пользователя до maxDimension (по умолчанию 1280px).
 */
export async function compressRoomFile(
  file: File,
  maxDimension = 1280,
  quality = 0.86
): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImage(objectUrl);
    return drawToCompressedDataUrl(img, maxDimension, quality);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Преобразует URL изображения (например, демо-комнаты) в сжатый Data URL.
 */
export async function urlToCompressedDataUrl(
  url: string,
  maxDimension = 1280,
  quality = 0.86
): Promise<string> {
  if (url.startsWith('data:image/')) {
    return url;
  }
  const img = await loadImage(url);
  return drawToCompressedDataUrl(img, maxDimension, quality);
}

function isLocalOrRelativeUrl(url: string): boolean {
  if (!url) return false;
  if (url.startsWith('data:')) return true;
  if (url.startsWith('/') || !/^https?:\/\//i.test(url)) return true;
  try {
    const parsed = new URL(url);
    return (
      parsed.hostname === 'localhost' ||
      parsed.hostname === '127.0.0.1' ||
      parsed.hostname.endsWith('.local')
    );
  } catch {
    return true;
  }
}

/**
 * Гибридная подготовка визуала товара/материала для отправки на сервер:
 * - Если URL локальный/относительный (недоступен для облачной Supabase Edge Function),
 *   гарантированно конвертирует его в компактный Base64 Data URL на клиенте.
 * - Если URL публичный HTTPS (CDN внешнего магазина или Supabase Storage),
 *   пытается сжать на клиенте, а при CORS-ограничении возвращает сам imageUrl,
 *   чтобы сервер скачал его напрямую без CORS.
 */
export async function prepareProductVisualPayload(
  sourceUrl: string,
  maxDimension = 768
): Promise<{ imageBase64?: string; imageUrl?: string }> {
  if (sourceUrl.startsWith('data:image/')) {
    return { imageBase64: sourceUrl };
  }

  const local = isLocalOrRelativeUrl(sourceUrl);
  if (local) {
    const dataUrl = await urlToCompressedDataUrl(sourceUrl, maxDimension, 0.85);
    return { imageBase64: dataUrl };
  }

  // Публичный HTTPS: пробуем локально сжать для экономии CPU Edge Function,
  // но если CDN запрещает CORS — передаём URL серверу.
  try {
    const dataUrl = await urlToCompressedDataUrl(sourceUrl, maxDimension, 0.85);
    return { imageBase64: dataUrl, imageUrl: sourceUrl };
  } catch {
    return { imageUrl: sourceUrl };
  }
}
