// Supabase Edge Function (Deno) — InRoomAI Visualizer
// Разработана с учётом ограничений Supabase Free Tier (низкое CPU-время, быстрая работа с Base64, прямой fetch к Gemini API).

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

interface InlineDataPart {
  inlineData: {
    mimeType: string;
    data: string;
  };
}

interface TextPart {
  text: string;
}

type GeminiPart = InlineDataPart | TextPart;

const corsHeaders: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};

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

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json; charset=utf-8',
    },
  });
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  const chunks: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    chunks.push(String.fromCharCode(...slice));
  }
  return btoa(chunks.join(''));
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
    const arrayBuffer = await res.arrayBuffer();
    const base64 = uint8ArrayToBase64(new Uint8Array(arrayBuffer));
    return { mimeType: contentType, data: base64 };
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

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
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
}): Promise<Response> {
  const { accountId, apiToken, model, width, height, roomInline, resolvedItems, mode, userPrompt } = params;

  const cfItems = resolvedItems.slice(0, 3);
  const skippedCount = resolvedItems.length - cfItems.length;

  const prompt = buildCloudflarePrompt(cfItems, mode, userPrompt);
  const form = new FormData();
  form.append('prompt', prompt);
  form.append('width', width);
  form.append('height', height);

  const roomBytes = base64ToUint8Array(roomInline.data);
  form.append(
    'input_image_0',
    new Blob([roomBytes], { type: roomInline.mimeType }),
    `room.${extensionFromMime(roomInline.mimeType)}`
  );

  cfItems.forEach(({ inline }, idx) => {
    const itemBytes = base64ToUint8Array(inline.data);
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
    const cfJson = await cfRes.json();

    if (!cfRes.ok || cfJson?.success === false) {
      const apiMsg =
        cfJson?.errors?.map((e: { message?: string }) => e.message).filter(Boolean).join('; ') ||
        `HTTP ${cfRes.status}`;
      return jsonResponse(
        { error: `Ошибка Cloudflare Workers AI (${model}): ${apiMsg}` },
        cfRes.ok ? 502 : cfRes.status
      );
    }

    const base64Image: string | undefined = cfJson?.result?.image;
    if (!base64Image) {
      return jsonResponse({ error: 'Cloudflare Workers AI не вернул изображение в ответе.' }, 502);
    }

    const mime = detectImageMimeFromBase64(base64Image);
    return jsonResponse({
      imageDataUrl: `data:${mime};base64,${base64Image}`,
      textNote:
        skippedCount > 0
          ? `Cloudflare FLUX.2 поддерживает до 3 товаров за один шаг — применены первые 3 из ${resolvedItems.length}.`
          : undefined,
      modelUsed: model,
      processedItemsCount: cfItems.length,
    });
  }

  if (!cfRes.ok) {
    const errText = await cfRes.text();
    return jsonResponse(
      { error: `Ошибка Cloudflare Workers AI (${model}): ${errText || `HTTP ${cfRes.status}`}` },
      cfRes.status
    );
  }

  const outBytes = new Uint8Array(await cfRes.arrayBuffer());
  const outMime = contentType.split(';')[0]?.trim() || 'image/jpeg';
  return jsonResponse({
    imageDataUrl: `data:${outMime};base64,${uint8ArrayToBase64(outBytes)}`,
    textNote:
      skippedCount > 0
        ? `Cloudflare FLUX.2 поддерживает до 3 товаров за один шаг — применены первые 3 из ${resolvedItems.length}.`
        : undefined,
    modelUsed: model,
    processedItemsCount: cfItems.length,
  });
}

// @ts-ignore: Deno global is provided by Supabase Edge Runtime
Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  // @ts-ignore: Deno.env is provided by Supabase Edge Runtime
  const provider = (Deno.env.get('AI_PROVIDER') || 'gemini').trim().toLowerCase();
  // @ts-ignore: Deno.env is provided by Supabase Edge Runtime
  const apiKey = Deno.env.get('GEMINI_API_KEY') ?? '';
  // @ts-ignore
  const flashModel = Deno.env.get('GEMINI_FLASH_MODEL') || 'gemini-2.5-flash-image';
  // @ts-ignore
  const proModel = Deno.env.get('GEMINI_PRO_MODEL') || 'gemini-3-pro-image-preview';
  // @ts-ignore
  const cfAccountId = (Deno.env.get('CLOUDFLARE_ACCOUNT_ID') ?? '').trim();
  // @ts-ignore
  const cfApiToken = (Deno.env.get('CLOUDFLARE_API_TOKEN') ?? '').trim();
  // @ts-ignore
  const cfModel = Deno.env.get('CLOUDFLARE_MODEL') || '@cf/black-forest-labs/flux-2-klein-4b';
  // @ts-ignore
  const cfWidth = Deno.env.get('CLOUDFLARE_OUTPUT_WIDTH') || '1024';
  // @ts-ignore
  const cfHeight = Deno.env.get('CLOUDFLARE_OUTPUT_HEIGHT') || '768';

  const hasGeminiKey = Boolean(apiKey && apiKey !== 'your_gemini_api_key_here');
  const hasCloudflareKey = Boolean(cfAccountId && cfApiToken);

  if (req.method === 'GET') {
    return jsonResponse({
      ok: true,
      runtime: 'supabase-edge-function',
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
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  if (provider === 'cloudflare') {
    if (!hasCloudflareKey) {
      return jsonResponse(
        {
          error:
            'На сервере не заданы CLOUDFLARE_ACCOUNT_ID или CLOUDFLARE_API_TOKEN. Выполните: supabase secrets set CLOUDFLARE_ACCOUNT_ID=... CLOUDFLARE_API_TOKEN=...',
        },
        400
      );
    }
  } else if (!hasGeminiKey) {
    return jsonResponse(
      {
        error:
          'На сервере не задан GEMINI_API_KEY. Выполните: supabase secrets set GEMINI_API_KEY=ваш_ключ',
      },
      400
    );
  }

  try {
    const body = (await req.json()) as VisualizeRequestBody;
    if (!body.roomImage) {
      return jsonResponse({ error: 'Не передано фото комнаты (roomImage).' }, 400);
    }
    if (!Array.isArray(body.items) || body.items.length === 0) {
      return jsonResponse({ error: 'Выберите хотя бы один товар из корзины для примерки.' }, 400);
    }

    const roomInline = parseDataUrl(body.roomImage);
    if (!roomInline) {
      return jsonResponse({ error: 'Некорректный формат roomImage (ожидается Data URL base64).' }, 400);
    }

    const originalRoomInline = body.originalRoomImage ? parseDataUrl(body.originalRoomImage) : null;
    const mode = body.mode === 'refine' ? 'refine' : 'initial';
    const modelId = body.modelPreset === 'pro' ? proModel : flashModel;

    // Параллельно подготавливаем все визуалы материалов/товаров из корзины
    const resolvedItems = await Promise.all(
      body.items.slice(0, 8).map(async (item) => ({
        item,
        inline: await resolveImageToInlineData(item.imageBase64, item.imageUrl),
      }))
    );

    if (provider === 'cloudflare') {
      return await visualizeWithCloudflare({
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
    }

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

    const geminiJson = await geminiRes.json();

    if (!geminiRes.ok) {
      const apiMsg = geminiJson?.error?.message || `HTTP ${geminiRes.status}`;
      return jsonResponse(
        {
          error: `Ошибка Gemini API (${modelId}): ${apiMsg}`,
        },
        geminiRes.status
      );
    }

    const responseParts: Array<{ text?: string; inlineData?: { mimeType?: string; data?: string } }> =
      geminiJson?.candidates?.[0]?.content?.parts ?? [];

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
      return jsonResponse(
        {
          error:
            textNotes.join(' ') ||
            'Gemini не вернул изображение в ответе. Попробуйте уточнить пожелание или переключить модель.',
        },
        502
      );
    }

    return jsonResponse({
      imageDataUrl,
      textNote: textNotes.join('\n').trim() || undefined,
      modelUsed: modelId,
      processedItemsCount: resolvedItems.length,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Внутренняя ошибка сервера визуализации';
    return jsonResponse({ error: message }, 500);
  }
});
