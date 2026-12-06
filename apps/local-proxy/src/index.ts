import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Загружаем .env из корня монорепозитория
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

type PlacementCategory =
  | 'flooring'
  | 'wall_covering'
  | 'furniture'
  | 'wall_art'
  | 'rug'
  | 'lighting'
  | 'decor';

interface IncomingProductItem {
  id: string;
  name: string;
  category: PlacementCategory;
  imageBase64?: string;
  imageUrl?: string;
  dimensions?: string;
  description?: string;
}

interface VisualizeRequestBody {
  roomImage: string;
  originalRoomImage?: string;
  items: IncomingProductItem[];
  userPrompt?: string;
  mode?: 'initial' | 'refine';
  modelPreset?: 'flash' | 'pro';
}

type GeminiPart =
  | { text: string }
  | { inlineData: { mimeType: string; data: string } };

const CATEGORY_INSTRUCTIONS: Record<PlacementCategory, string> = {
  flooring:
    'FLOORING MATERIAL: Replace the entire visible floor surface of the room with the EXACT flooring material, wood grain/stone texture, color tone, and plank/tile layout shown in this product visual. Preserve exact room perspective, baseboards, natural window reflections, and realistic contact shadows from existing and newly added furniture.',
  wall_covering:
    'WALL COVERING / WALLPAPER: Apply the EXACT wallpaper pattern, color palette, motif scale, and surface texture from this product visual onto the room walls. Keep windows, curtains, doors, trim, ceiling, baseboards, light switches, and natural lighting/shadows completely intact and realistically shaded.',
  furniture:
    'FURNITURE ITEM: Place this EXACT piece of furniture from the product photo into the room on the floor in a natural, functional interior layout (or replace a similar piece if requested). Preserve its exact shape, upholstery material, wood/metal finish, color, and realistic proportions relative to the room, adding soft ambient occlusion and directional shadows matching room lighting.',
  wall_art:
    'WALL ART / MIRROR: Hang this EXACT artwork/frame/mirror from the product photo naturally on a prominent visible wall at eye level, properly scaled to the wall and matching the room perspective and lighting.',
  rug:
    'AREA RUG: Lay this EXACT rug from the product photo flat on the floor in perspective (over the floor/new flooring), respecting furniture legs resting on or near the rug with realistic shadows.',
  lighting:
    'LIGHTING FIXTURE: Install/place this EXACT lamp or lighting fixture from the product photo in an appropriate spot (ceiling/floor/table) with accurate scale and subtle realistic light interplay.',
  decor:
    'INTERIOR DECOR: Place this EXACT decorative object from the product photo naturally on an appropriate surface (table, shelf, floor corner) with realistic scale and lighting.',
};

const PORT = Number(process.env.PORT || 3001);
const MAX_BODY_BYTES = 25 * 1024 * 1024; // 25 MB

const corsHeaders: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};

function sendJson(res: http.ServerResponse, status: number, payload: unknown): void {
  res.writeHead(status, {
    ...corsHeaders,
    'Content-Type': 'application/json; charset=utf-8',
  });
  res.end(JSON.stringify(payload));
}

function parseDataUrl(dataUrl: string): { mimeType: string; data: string } | null {
  const match = /^data:([^;]+);base64,(.+)$/s.exec(dataUrl.trim());
  if (!match) return null;
  return {
    mimeType: match[1] || 'image/jpeg',
    data: match[2].replace(/\s+/g, ''),
  };
}

async function resolveImageToInlineData(
  imageBase64?: string,
  imageUrl?: string
): Promise<{ mimeType: string; data: string }> {
  if (imageBase64) {
    const parsed = parseDataUrl(imageBase64);
    if (parsed) return parsed;
  }

  if (imageUrl && /^https?:\/\//i.test(imageUrl)) {
    const res = await fetch(imageUrl);
    if (!res.ok) {
      throw new Error(`Не удалось загрузить визуал товара (${res.status}): ${imageUrl}`);
    }
    const contentType = res.headers.get('content-type')?.split(';')[0]?.trim() || 'image/jpeg';
    const buffer = Buffer.from(await res.arrayBuffer());
    return { mimeType: contentType, data: buffer.toString('base64') };
  }

  throw new Error('У товара отсутствует доступное изображение (ни imageBase64, ни публичный imageUrl).');
}

function buildMultimodalParts(
  roomInline: { mimeType: string; data: string },
  originalRoomInline: { mimeType: string; data: string } | null,
  resolvedItems: Array<{ item: IncomingProductItem; inline: { mimeType: string; data: string } }>,
  mode: 'initial' | 'refine',
  userPrompt?: string
): GeminiPart[] {
  const parts: GeminiPart[] = [];

  if (mode === 'refine') {
    parts.push({
      text: [
        'You are an expert architectural interior visualizer.',
        'The user wants to refine an already generated room visualization while preserving photorealism, camera angle, lighting, and room architecture.',
        'IMAGE 1 is the CURRENT room visualization to edit.',
        originalRoomInline
          ? 'IMAGE 2 is the ORIGINAL untouched room photo for structural/architectural reference.'
          : '',
        'Subsequent images are the reference visuals of the products from the shopping cart.',
        'Apply ONLY the user refinement request cleanly and realistically without distorting other walls, windows, or already-placed products.',
      ]
        .filter(Boolean)
        .join('\n'),
    });

    parts.push({ text: '[IMAGE 1: CURRENT ROOM VISUALIZATION TO REFINE]' });
    parts.push({ inlineData: roomInline });

    if (originalRoomInline) {
      parts.push({ text: '[IMAGE 2: ORIGINAL ROOM STRUCTURE REFERENCE]' });
      parts.push({ inlineData: originalRoomInline });
    }
  } else {
    parts.push({
      text: [
        'You are an expert architectural and interior design photo-editing AI for an e-commerce home improvement store.',
        'Your task is to take the user\'s REAL room photograph (IMAGE 1) and photorealistically integrate ALL selected shopping-cart products/materials shown in the subsequent reference visuals.',
        'CRITICAL RULES:',
        '1. Preserve the EXACT camera angle, room geometry, windows, doors, ceiling, natural light direction, and overall realism of IMAGE 1.',
        '2. Replicate the EXACT visual appearance (textures, colors, patterns, shapes, materials) of EVERY provided product reference image.',
        '3. Apply flooring/wall finishes first in exact 3D perspective, then place rugs, furniture, lighting, and wall art with natural shadows and reflections.',
        '4. Return a single clean, high-resolution, photorealistic edited photograph of the room without any text overlays, collages, split-screens, or watermarks.',
      ].join('\n'),
    });

    parts.push({ text: '[IMAGE 1: CUSTOMER REAL ROOM PHOTOGRAPH]' });
    parts.push({ inlineData: roomInline });
  }

  let imgIdx = mode === 'refine' && originalRoomInline ? 3 : 2;
  for (const { item, inline } of resolvedItems) {
    const categoryRule = CATEGORY_INSTRUCTIONS[item.category] ?? CATEGORY_INSTRUCTIONS.decor;
    const metaLines = [
      `[IMAGE ${imgIdx}: PRODUCT REFERENCE — "${item.name}"]`,
      `Category: ${item.category}`,
      item.dimensions ? `Dimensions: ${item.dimensions}` : '',
      item.description ? `Details: ${item.description}` : '',
      `Placement Rule: ${categoryRule}`,
    ]
      .filter(Boolean)
      .join('\n');

    parts.push({ text: metaLines });
    parts.push({ inlineData: inline });
    imgIdx += 1;
  }

  if (userPrompt && userPrompt.trim().length > 0) {
    parts.push({
      text: `ADDITIONAL CUSTOMER INSTRUCTIONS (highest priority for layout & placement):\n${userPrompt.trim()}`,
    });
  } else if (mode === 'initial') {
    parts.push({
      text: 'Generate the final photorealistic interior image with all selected cart products naturally integrated into the room.',
    });
  }

  return parts;
}

function buildCloudflarePrompt(
  resolvedItems: Array<{ item: IncomingProductItem; inline: { mimeType: string; data: string } }>,
  mode: 'initial' | 'refine',
  userPrompt?: string
): string {
  const lines: string[] = [];

  if (mode === 'refine') {
    lines.push(
      'Photorealistic architectural interior photo edit.',
      'Use image 0 (input_image_0) as the current room photograph to refine.',
      'Preserve the exact room geometry, camera angle, windows, doors, ceiling, and natural lighting of image 0.'
    );
  } else {
    lines.push(
      'Photorealistic architectural interior photo edit.',
      'Use image 0 (input_image_0) as the base room photograph. Preserve its exact camera angle, room perspective, windows, doors, ceiling, and natural lighting.',
      'Seamlessly integrate the exact products and materials shown in the reference images into the room in image 0 with realistic perspective, scale, reflections, and contact shadows.'
    );
  }

  resolvedItems.forEach(({ item }, index) => {
    const refIdx = index + 1;
    const categoryRule = CATEGORY_INSTRUCTIONS[item.category] ?? CATEGORY_INSTRUCTIONS.decor;
    const itemDesc = [
      `Image ${refIdx} (input_image_${refIdx}) — "${item.name}" (${item.category}):`,
      item.dimensions ? `Dimensions: ${item.dimensions}.` : '',
      item.description ? `${item.description}.` : '',
      categoryRule,
    ]
      .filter(Boolean)
      .join(' ');
    lines.push(itemDesc);
  });

  if (userPrompt && userPrompt.trim().length > 0) {
    lines.push(`User instructions (highest priority): ${userPrompt.trim()}`);
  }

  lines.push('Output a single clean photorealistic interior photograph with no text, split-screens, or watermarks.');
  return lines.join('\n');
}

function detectImageMimeFromBase64(b64: string): string {
  if (b64.startsWith('/9j/')) return 'image/jpeg';
  if (b64.startsWith('iVBOR')) return 'image/png';
  if (b64.startsWith('UklGR')) return 'image/webp';
  return 'image/jpeg';
}

function extensionFromMime(mimeType: string): string {
  if (mimeType.includes('png')) return 'png';
  if (mimeType.includes('webp')) return 'webp';
  return 'jpg';
}

async function visualizeWithCloudflare(params: {
  accountId: string;
  apiToken: string;
  model: string;
  width: string;
  height: string;
  roomInline: { mimeType: string; data: string };
  resolvedItems: Array<{ item: IncomingProductItem; inline: { mimeType: string; data: string } }>;
  mode: 'initial' | 'refine';
  userPrompt?: string;
}): Promise<{
  status: number;
  payload: Record<string, unknown>;
}> {
  const { accountId, apiToken, model, width, height, roomInline, resolvedItems, mode, userPrompt } = params;

  // Cloudflare flux-2-klein-4b поддерживает до 4 входных изображений: input_image_0 (комната) + до 3 товаров.
  const cfItems = resolvedItems.slice(0, 3);
  const skippedCount = resolvedItems.length - cfItems.length;

  const prompt = buildCloudflarePrompt(cfItems, mode, userPrompt);
  const form = new FormData();
  form.append('prompt', prompt);
  form.append('width', width);
  form.append('height', height);

  const roomBytes = Buffer.from(roomInline.data, 'base64');
  form.append(
    'input_image_0',
    new Blob([roomBytes], { type: roomInline.mimeType }),
    `room.${extensionFromMime(roomInline.mimeType)}`
  );

  cfItems.forEach(({ inline }, idx) => {
    const itemBytes = Buffer.from(inline.data, 'base64');
    form.append(
      `input_image_${idx + 1}`,
      new Blob([itemBytes], { type: inline.mimeType }),
      `item_${idx + 1}.${extensionFromMime(inline.mimeType)}`
    );
  });

  const endpoint = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(
    accountId
  )}/ai/run/${model}`;

  const cfRes = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiToken}`,
    },
    body: form,
  });

  const contentType = cfRes.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    const cfJson = (await cfRes.json()) as {
      success?: boolean;
      result?: { image?: string };
      errors?: Array<{ message?: string; code?: number }>;
    };

    if (!cfRes.ok || cfJson.success === false) {
      const apiMsg =
        cfJson.errors?.map((e) => e.message).filter(Boolean).join('; ') || `HTTP ${cfRes.status}`;
      return {
        status: cfRes.ok ? 502 : cfRes.status,
        payload: { error: `Ошибка Cloudflare Workers AI (${model}): ${apiMsg}` },
      };
    }

    const base64Image = cfJson.result?.image;
    if (!base64Image) {
      return {
        status: 502,
        payload: {
          error: 'Cloudflare Workers AI не вернул изображение в ответе.',
        },
      };
    }

    const mime = detectImageMimeFromBase64(base64Image);
    const note =
      skippedCount > 0
        ? `Cloudflare FLUX.2 поддерживает до 3 товаров за один шаг — применены первые 3 из ${resolvedItems.length}.`
        : undefined;

    return {
      status: 200,
      payload: {
        imageDataUrl: `data:${mime};base64,${base64Image}`,
        textNote: note,
        modelUsed: model,
        processedItemsCount: cfItems.length,
      },
    };
  }

  if (!cfRes.ok) {
    const errText = await cfRes.text();
    return {
      status: cfRes.status,
      payload: { error: `Ошибка Cloudflare Workers AI (${model}): ${errText || `HTTP ${cfRes.status}`}` },
    };
  }

  const outBuf = Buffer.from(await cfRes.arrayBuffer());
  const outMime = contentType.split(';')[0]?.trim() || 'image/jpeg';
  return {
    status: 200,
    payload: {
      imageDataUrl: `data:${outMime};base64,${outBuf.toString('base64')}`,
      textNote:
        skippedCount > 0
          ? `Cloudflare FLUX.2 поддерживает до 3 товаров за один шаг — применены первые 3 из ${resolvedItems.length}.`
          : undefined,
      modelUsed: model,
      processedItemsCount: cfItems.length,
    },
  };
}

function readJsonBody<T>(req: http.IncomingMessage): Promise<T> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let totalBytes = 0;

    req.on('data', (chunk: Buffer) => {
      totalBytes += chunk.length;
      if (totalBytes > MAX_BODY_BYTES) {
        reject(new Error('Превышен максимальный размер запроса (25 МБ).'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(JSON.parse(raw) as T);
      } catch {
        reject(new Error('Некорректный JSON в теле запроса.'));
      }
    });

    req.on('error', (err) => reject(err));
  });
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, corsHeaders);
    res.end();
    return;
  }

  const urlPath = (req.url || '/').split('?')[0];
  const provider = (process.env.AI_PROVIDER || 'gemini').trim().toLowerCase();
  const apiKey = process.env.GEMINI_API_KEY ?? '';
  const flashModel = process.env.GEMINI_FLASH_MODEL || 'gemini-2.5-flash-image';
  const proModel = process.env.GEMINI_PRO_MODEL || 'gemini-3-pro-image-preview';
  const cfAccountId = (process.env.CLOUDFLARE_ACCOUNT_ID ?? '').trim();
  const cfApiToken = (process.env.CLOUDFLARE_API_TOKEN ?? '').trim();
  const cfModel = process.env.CLOUDFLARE_MODEL || '@cf/black-forest-labs/flux-2-klein-4b';
  const cfWidth = process.env.CLOUDFLARE_OUTPUT_WIDTH || '1024';
  const cfHeight = process.env.CLOUDFLARE_OUTPUT_HEIGHT || '768';

  const hasGeminiKey = Boolean(apiKey && apiKey !== 'your_gemini_api_key_here');
  const hasCloudflareKey = Boolean(cfAccountId && cfApiToken);

  if (req.method === 'GET' && (urlPath === '/api/health' || urlPath === '/api/visualize')) {
    sendJson(res, 200, {
      ok: true,
      runtime: 'local-node-proxy',
      provider,
      hasApiKey: provider === 'cloudflare' ? hasCloudflareKey : hasGeminiKey,
      models:
        provider === 'cloudflare'
          ? { default: cfModel }
          : {
              flash: flashModel,
              pro: proModel,
            },
    });
    return;
  }

  if (req.method === 'POST' && urlPath === '/api/visualize') {
    if (provider === 'cloudflare') {
      if (!hasCloudflareKey) {
        sendJson(res, 400, {
          error:
            'Не заданы CLOUDFLARE_ACCOUNT_ID или CLOUDFLARE_API_TOKEN в файле .env для провайдера cloudflare.',
        });
        return;
      }
    } else if (!hasGeminiKey) {
      sendJson(res, 400, {
        error:
          'Не задан GEMINI_API_KEY в файле .env (скопируйте .env.example в .env и укажите ключ Gemini API).',
      });
      return;
    }

    try {
      const body = await readJsonBody<VisualizeRequestBody>(req);
      if (!body.roomImage) {
        sendJson(res, 400, { error: 'Не передано фото комнаты (roomImage).' });
        return;
      }
      if (!Array.isArray(body.items) || body.items.length === 0) {
        sendJson(res, 400, { error: 'Выберите хотя бы один товар из корзины для примерки.' });
        return;
      }

      const roomInline = parseDataUrl(body.roomImage);
      if (!roomInline) {
        sendJson(res, 400, { error: 'Некорректный формат roomImage (ожидается Data URL base64).' });
        return;
      }

      const originalRoomInline = body.originalRoomImage ? parseDataUrl(body.originalRoomImage) : null;
      const mode = body.mode === 'refine' ? 'refine' : 'initial';
      const modelId = body.modelPreset === 'pro' ? proModel : flashModel;

      const resolvedItems = await Promise.all(
        body.items.slice(0, 8).map(async (item) => ({
          item,
          inline: await resolveImageToInlineData(item.imageBase64, item.imageUrl),
        }))
      );

      if (provider === 'cloudflare') {
        console.log(
          `[InRoomAI] Visualize (${mode}) | provider=cloudflare | model=${cfModel} | items=${resolvedItems.length} (${resolvedItems
            .map((x) => `${x.item.category}:${x.item.name}`)
            .join(', ')})`
        );

        const cfResult = await visualizeWithCloudflare({
          accountId: cfAccountId,
          apiToken: cfApiToken,
          model: cfModel,
          width: cfWidth,
          height: cfHeight,
          roomInline,
          resolvedItems,
          mode,
          userPrompt: body.userPrompt,
        });
        sendJson(res, cfResult.status, cfResult.payload);
        return;
      }

      console.log(
        `[InRoomAI] Visualize (${mode}) | provider=gemini | model=${modelId} | items=${resolvedItems.length} (${resolvedItems
          .map((x) => `${x.item.category}:${x.item.name}`)
          .join(', ')})`
      );

      const parts = buildMultimodalParts(
        roomInline,
        originalRoomInline,
        resolvedItems,
        mode,
        body.userPrompt
      );

      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        modelId
      )}:generateContent?key=${encodeURIComponent(apiKey)}`;

      const geminiRes = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts }],
          generationConfig: {
            responseModalities: ['TEXT', 'IMAGE'],
          },
        }),
      });

      const geminiJson = (await geminiRes.json()) as {
        error?: { message?: string };
        candidates?: Array<{
          content?: {
            parts?: Array<{ text?: string; inlineData?: { mimeType?: string; data?: string } }>;
          };
        }>;
      };

      if (!geminiRes.ok) {
        const apiMsg = geminiJson?.error?.message || `HTTP ${geminiRes.status}`;
        sendJson(res, geminiRes.status, {
          error: `Ошибка Gemini API (${modelId}): ${apiMsg}`,
        });
        return;
      }

      const responseParts = geminiJson?.candidates?.[0]?.content?.parts ?? [];
      let imageDataUrl = '';
      const textNotes: string[] = [];

      for (const part of responseParts) {
        if (part.inlineData?.data) {
          const mime = part.inlineData.mimeType || 'image/png';
          imageDataUrl = `data:${mime};base64,${part.inlineData.data}`;
        } else if (part.text) {
          textNotes.push(part.text);
        }
      }

      if (!imageDataUrl) {
        sendJson(res, 502, {
          error:
            textNotes.join(' ') ||
            'Gemini не вернул изображение в ответе. Попробуйте уточнить пожелание или переключить модель.',
        });
        return;
      }

      sendJson(res, 200, {
        imageDataUrl,
        textNote: textNotes.join('\n').trim() || undefined,
        modelUsed: modelId,
        processedItemsCount: resolvedItems.length,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Внутренняя ошибка локального прокси';
      console.error('[InRoomAI] Error:', message);
      sendJson(res, 500, { error: message });
    }
    return;
  }

  sendJson(res, 404, { error: 'Not Found' });
});

server.listen(PORT, () => {
  const provider = (process.env.AI_PROVIDER || 'gemini').trim().toLowerCase();
  const hasGemini = Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'your_gemini_api_key_here');
  const hasCf = Boolean(process.env.CLOUDFLARE_ACCOUNT_ID && process.env.CLOUDFLARE_API_TOKEN);
  console.log(
    `[InRoomAI Local Proxy] http://localhost:${PORT}/api/visualize (provider=${provider}, credentials=${
      provider === 'cloudflare' ? (hasCf ? 'OK' : 'NOT SET') : hasGemini ? 'OK' : 'NOT SET'
    })`
  );
});
