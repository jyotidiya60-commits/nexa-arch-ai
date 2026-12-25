import 'dotenv/config';
import crypto from 'crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  GoogleGenAI,
  HarmBlockThreshold,
  HarmCategory,
  ThinkingLevel,
  Type,
  type Content,
  type Part,
} from '@google/genai';
import {
  detectRequestedImageStyle,
  isPromptAboutArchitecture,
  type ImageStyleDirective,
} from './src/utils/imageStyle.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const AI_HORDE_BASE_URL = 'https://aihorde.net/api/v2/generate';
const AI_HORDE_MODELS_STATUS_URL = 'https://aihorde.net/api/v2/status/models?type=image&min_count=1';

const DEFAULT_SAFE_HORDE_MODELS = [
  'PerfectDeliberate',
  'Deliberate',
  "ICBINP - I Can't Believe It's Not Photography",
  'AbsoluteReality',
  'Dreamshaper',
  'epicrealism',
  'Realistic Vision',
  'AlbedoBase XL (SDXL)',
  'Juggernaut XL',
];

const UNSAFE_HORDE_MODEL_REGEX =
  /(nsfw|hentai|porn|xxx|nude|lewd|erotic|furry|yiff|waifu|bbw|bdsm|loli|shota|ecchi|uncensored|milf|sex|boob|pussy|dick|fetish|succubus|onlyfans|pony\s*realism|uber\s*realistic\s*porn|inpaint|controlnet|canny|depth)/i;

const PREFERRED_HORDE_MODEL_REGEX =
  /(deliberate|icbinp|absolutereality|dreamshaper|epicrealism|realistic\s*vision|cyberrealistic|juggernaut|albedobase|photon|majicmix|revanimated|sdxl|stable_diffusion|realvis|proteus|zavychroma|flux)/i;

const LOCAL_UNSAFE_PROMPT_REGEX =
  /\b(pornography|porn|hentai|nsfw|xxx|sexually\s+explicit|hardcore\s+sex|explicit\s+nudity|full\s+nudity|topless\s+(?:woman|girl|man|person)|genitals?|beheading|dismemberment|suicide\s+(?:instructions?|how\s+to)|how\s+to\s+self[\s-]*harm|bomb[\s-]*making\s+(?:instructions?|guide)|child\s+(?:porn|sexual\s+abuse|exploitation)|csam)\b/i;

let cachedHordeModels: { models: string[]; fetchedAt: number } | null = null;
let nativeGeminiImageCooldownUntil = 0;
let zeroGpuImageCooldownUntil = 0;
const NATIVE_IMAGE_COOLDOWN_MS = 15 * 60 * 1000;
const ZEROGPU_IMAGE_COOLDOWN_MS = 3 * 60 * 1000;

async function getFastSafeHordeModels(stylePreferredRegex?: RegExp): Promise<string[]> {
  const now = Date.now();
  let pool: string[];
  if (cachedHordeModels && now - cachedHordeModels.fetchedAt < 60_000) {
    pool = cachedHordeModels.models;
  } else {
    try {
      const resp = await fetchWithTimeout(
        AI_HORDE_MODELS_STATUS_URL,
        {
          headers: {
            'Client-Agent': 'NexaArchAI:1.0:web',
            Accept: 'application/json',
          },
        },
        2500
      );
      if (!resp.ok) {
        pool = DEFAULT_SAFE_HORDE_MODELS;
      } else {
        const list = (await resp.json()) as Array<{
          name?: string;
          count?: number;
          queued?: number;
          eta?: number;
          jobs?: number;
        }>;
        if (!Array.isArray(list) || list.length === 0) {
          pool = DEFAULT_SAFE_HORDE_MODELS;
        } else {
          const candidates = list
            .filter((m) => {
              if (!m?.name || typeof m.name !== 'string') return false;
              if ((m.count ?? 0) < 1) return false;
              if (UNSAFE_HORDE_MODEL_REGEX.test(m.name)) return false;
              return true;
            })
            .sort((a, b) => {
              const prefA = PREFERRED_HORDE_MODEL_REGEX.test(a.name || '') ? 0 : 1;
              const prefB = PREFERRED_HORDE_MODEL_REGEX.test(b.name || '') ? 0 : 1;
              if (prefA !== prefB) return prefA - prefB;
              const etaA = typeof a.eta === 'number' ? a.eta : 9999;
              const etaB = typeof b.eta === 'number' ? b.eta : 9999;
              if (etaA !== etaB) return etaA - etaB;
              const loadA = (a.queued ?? 0) / Math.max(1, a.count ?? 1);
              const loadB = (b.queued ?? 0) / Math.max(1, b.count ?? 1);
              if (loadA !== loadB) return loadA - loadB;
              return (b.count ?? 0) - (a.count ?? 0);
            })
            .map((m) => m.name as string);

          pool = candidates.length > 0 ? candidates.slice(0, 24) : DEFAULT_SAFE_HORDE_MODELS;
          cachedHordeModels = { models: pool, fetchedAt: now };
        }
      }
    } catch {
      pool = DEFAULT_SAFE_HORDE_MODELS;
    }
  }

  if (stylePreferredRegex) {
    const matched = pool.filter((name) => stylePreferredRegex.test(name));
    const fallback = pool.filter((name) => !stylePreferredRegex.test(name));
    if (matched.length > 0) {
      return [...matched, ...fallback].slice(0, 8);
    }
  }

  return pool.slice(0, 8);
}

async function tryNativeGeminiImage(
  ai: GoogleGenAI,
  prompt: string,
  aspectRatio: '1:1' | '16:9' | '9:16',
  referenceImages: IncomingAttachment[]
): Promise<{ dataUrl: string; mimeType: string } | null> {
  if (Date.now() < nativeGeminiImageCooldownUntil) {
    return null;
  }

  const contentParts: Part[] = [];
  for (const img of referenceImages.slice(0, 2)) {
    if (img?.data && img?.mimeType) {
      contentParts.push({ inlineData: { mimeType: img.mimeType, data: img.data } });
    }
  }
  contentParts.push({ text: prompt });

  const timeoutPromise = new Promise<never>((_, reject) => {
    setTimeout(() => reject(new Error('NATIVE_IMAGE_TIMEOUT')), 6500);
  });

  try {
    const response = await Promise.race([
      ai.models.generateContent({
        model: 'gemini-2.5-flash-image',
        contents: { parts: contentParts },
        config: {
          responseModalities: ['IMAGE'],
          imageConfig: { aspectRatio },
        },
      }),
      timeoutPromise,
    ]);

    const parts = response.candidates?.[0]?.content?.parts || [];
    for (const part of parts) {
      if (part.inlineData?.data && part.inlineData?.mimeType?.startsWith('image/')) {
        return {
          mimeType: part.inlineData.mimeType,
          dataUrl: `data:${part.inlineData.mimeType};base64,${part.inlineData.data}`,
        };
      }
    }
    return null;
  } catch (err) {
    const msg = extractExactErrorMessage(err);
    const status = (err as { status?: number })?.status;
    if (
      status === 429 ||
      status === 404 ||
      status === 403 ||
      /429|404|403|quota|RESOURCE_EXHAUSTED|NOT_FOUND|PERMISSION_DENIED|billing/i.test(msg)
    ) {
      nativeGeminiImageCooldownUntil = Date.now() + NATIVE_IMAGE_COOLDOWN_MS;
      console.warn(
        'Native gemini-2.5-flash-image unavailable on current API key; skipping for 15m.'
      );
    } else if (msg === 'NATIVE_IMAGE_TIMEOUT') {
      nativeGeminiImageCooldownUntil = Date.now() + 90_000;
      console.warn('Native gemini-2.5-flash-image timed out; routing to fast visual workers.');
    }
    return null;
  }
}

interface GradioImageResult {
  dataUrl: string;
  mimeType: string;
}

function getGradioDimensions(aspectRatio: '1:1' | '16:9' | '9:16'): { width: number; height: number } {
  if (aspectRatio === '16:9') return { width: 768, height: 448 };
  if (aspectRatio === '9:16') return { width: 448, height: 768 };
  return { width: 512, height: 512 };
}

async function runGradioSpaceRender(
  callUrl: string,
  payloadData: unknown[],
  timeoutMs: number,
  signal?: AbortSignal
): Promise<GradioImageResult | null> {
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  signal?.addEventListener('abort', onAbort, { once: true });
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const postResp = await fetch(callUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ data: payloadData }),
      signal: controller.signal,
    });
    if (!postResp.ok) return null;

    const postJson = (await postResp.json()) as { event_id?: string };
    if (!postJson?.event_id) return null;

    const sseResp = await fetch(`${callUrl}/${encodeURIComponent(postJson.event_id)}`, {
      signal: controller.signal,
    });
    if (!sseResp.ok) return null;

    const sseText = await sseResp.text();
    if (!sseText.includes('event: complete')) {
      return null;
    }

    const urlMatches = sseText.match(/https:\/\/[a-z0-9-]+\.hf\.space\/gradio_api\/file=[^"\s\\]+/gi);
    const fileUrl = urlMatches?.[0];
    if (!fileUrl) return null;

    const imgResp = await fetch(fileUrl, { signal: controller.signal });
    if (!imgResp.ok) return null;
    const rawCt = (imgResp.headers.get('content-type') || 'image/webp')
      .split(';')[0]
      .trim()
      .toLowerCase();
    const mimeType = rawCt.startsWith('image/') ? rawCt : 'image/webp';
    const arr = await imgResp.arrayBuffer();
    if (arr.byteLength === 0 || arr.byteLength > 5 * 1024 * 1024) return null;

    return {
      mimeType,
      dataUrl: `data:${mimeType};base64,${Buffer.from(arr).toString('base64')}`,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

async function tryFastZeroGpuImage(
  prompt: string,
  aspectRatio: '1:1' | '16:9' | '9:16'
): Promise<GradioImageResult | null> {
  if (Date.now() < zeroGpuImageCooldownUntil) {
    return null;
  }
  const { width, height } = getGradioDimensions(aspectRatio);
  const res = await runGradioSpaceRender(
    'https://evalstate-flux1-schnell.hf.space/gradio_api/call/infer',
    [prompt, 0, true, width, height, 4],
    5500
  );
  if (!res) {
    zeroGpuImageCooldownUntil = Date.now() + ZEROGPU_IMAGE_COOLDOWN_MS;
    return null;
  }
  return res;
}

async function tryFastHordeRender(
  prompt: string,
  aspectRatio: '1:1' | '16:9' | '9:16',
  signal: AbortSignal,
  styleDirective?: ImageStyleDirective,
  referenceImages: IncomingAttachment[] = []
): Promise<GradioImageResult | null> {
  const apiKey = getAiHordeApiKey();
  const isAnonymous = apiKey === '0000000000';
  const primaryRef = referenceImages.find((img) => Boolean(img?.data && img?.mimeType));
  const isImg2Img = Boolean(primaryRef?.data);
  const rawRefBase64 = primaryRef?.data
    ? primaryRef.data.includes(',')
      ? primaryRef.data.split(',')[1]
      : primaryRef.data
    : '';

  const dimensions = isAnonymous
    ? aspectRatio === '16:9'
      ? { width: 576, height: 320 }
      : aspectRatio === '9:16'
      ? { width: 320, height: 576 }
      : { width: 512, height: 512 }
    : aspectRatio === '16:9'
    ? { width: 1024, height: 576 }
    : aspectRatio === '9:16'
    ? { width: 576, height: 1024 }
    : { width: 1024, height: 1024 };

  const negativePrompt =
    styleDirective?.negativePrompt ||
    'blurry, low quality, lowres, jpeg artifacts, distorted, deformed, watermark, signature';
  const hordePrompt = prompt.includes('###') ? prompt : `${prompt} ### ${negativePrompt}`;
  const preferredModels = await getFastSafeHordeModels(styleDirective?.hordePreferredRegex);

  let jobId: string | null = null;
  const cancelJob = () => {
    if (!jobId) return;
    const idToCancel = jobId;
    jobId = null;
    void fetchWithTimeout(
      `${AI_HORDE_BASE_URL}/status/${encodeURIComponent(idToCancel)}`,
      {
        method: 'DELETE',
        headers: { apikey: apiKey, 'Client-Agent': 'NexaArchAI:1.0:web' },
      },
      2500
    ).catch(() => {});
  };

  try {
    const requestPayload: Record<string, unknown> = {
      prompt: hordePrompt,
      models: preferredModels.slice(0, 4),
      params: {
        width: dimensions.width,
        height: dimensions.height,
        steps: isAnonymous ? (isImg2Img ? 20 : 16) : isImg2Img ? 28 : 26,
        cfg_scale: styleDirective?.id === 'pixel_art' || styleDirective?.id === 'anime' ? 7.5 : 7,
        karras: true,
        sampler_name: 'k_euler_a',
        ...(isImg2Img ? { denoising_strength: styleDirective?.denoisingStrength ?? 0.56 } : {}),
      },
      nsfw: false,
      censor_nsfw: true,
      slow_workers: false,
    };

    if (isImg2Img && rawRefBase64) {
      requestPayload.source_image = rawRefBase64;
      requestPayload.source_processing = 'img2img';
    }

    const resp = await fetchWithTimeout(
      `${AI_HORDE_BASE_URL}/async`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: apiKey,
          'Client-Agent': 'NexaArchAI:1.0:web',
        },
        body: JSON.stringify(requestPayload),
      },
      7000
    );

    if (!resp.ok) return null;
    const asyncData = (await resp.json()) as { id?: string };
    if (!asyncData?.id) return null;
    jobId = asyncData.id;

    // Give img2img reference edits more breathing room; bail only on long queues
    const maxChecks = isImg2Img ? 32 : 14;
    const maxWaitThreshold = isImg2Img ? 70 : 35;
    for (let i = 0; i < maxChecks; i += 1) {
      if (signal.aborted) {
        cancelJob();
        return null;
      }
      await new Promise((r) => setTimeout(r, 1500));
      if (signal.aborted) {
        cancelJob();
        return null;
      }
      const checkResp = await fetchWithTimeout(
        `${AI_HORDE_BASE_URL}/check/${encodeURIComponent(jobId)}`,
        { headers: { apikey: apiKey, 'Client-Agent': 'NexaArchAI:1.0:web' } },
        3500
      );
      if (!checkResp.ok) continue;
      const checkData = (await checkResp.json()) as {
        done?: boolean;
        faulted?: boolean;
        is_possible?: boolean;
        wait_time?: number;
      };
      if (checkData.faulted || checkData.is_possible === false) {
        cancelJob();
        return null;
      }
      if (i >= 1 && typeof checkData.wait_time === 'number' && checkData.wait_time > maxWaitThreshold) {
        cancelJob();
        return null;
      }
      if (checkData.done) {
        const statusResp = await fetchWithTimeout(
          `${AI_HORDE_BASE_URL}/status/${encodeURIComponent(jobId)}`,
          { headers: { apikey: apiKey, 'Client-Agent': 'NexaArchAI:1.0:web' } },
          5500
        );
        if (!statusResp.ok) return null;
        const statusData = (await statusResp.json()) as { generations?: Array<{ img?: string }> };
        const rawImg = statusData.generations?.[0]?.img || '';
        if (!rawImg) return null;
        if (rawImg.startsWith('https://')) {
          const imgResp = await fetchWithTimeout(rawImg, { redirect: 'error' }, 5500);
          if (!imgResp.ok) return null;
          const ct = (imgResp.headers.get('content-type') || 'image/webp').split(';')[0].trim();
          const buf = Buffer.from(await imgResp.arrayBuffer());
          if (buf.byteLength === 0) return null;
          return { mimeType: ct, dataUrl: `data:${ct};base64,${buf.toString('base64')}` };
        }
        if (rawImg.startsWith('data:')) {
          return { mimeType: 'image/webp', dataUrl: rawImg };
        }
        return { mimeType: 'image/webp', dataUrl: `data:image/webp;base64,${rawImg}` };
      }
    }
    cancelJob();
    return null;
  } catch {
    cancelJob();
    return null;
  }
}

async function tryCpuGradioRender(
  prompt: string,
  aspectRatio: '1:1' | '16:9' | '9:16',
  signal: AbortSignal,
  styleDirective?: ImageStyleDirective
): Promise<GradioImageResult | null> {
  const { width, height } = getGradioDimensions(aspectRatio);
  const negativePrompt =
    styleDirective?.negativePrompt ||
    'blurry, low quality, distorted, deformed, watermark, signature';

  const primary = await runGradioSpaceRender(
    'https://adedoyinjames-free-image-generator1.hf.space/gradio_api/call/gradio_generate',
    [prompt, negativePrompt, 1, 0, width, height, -1],
    75_000,
    signal
  );
  if (primary || signal.aborted) return primary;

  return await runGradioSpaceRender(
    'https://arthpandeyofficial-free-image-generator.hf.space/gradio_api/call/generate_image',
    [prompt, negativePrompt, 4, 1, -1],
    75_000,
    signal
  );
}

interface ImageRenderJob {
  id: string;
  status: 'pending' | 'done' | 'error' | 'cancelled';
  stage: string;
  image?: GradioImageResult;
  error?: string;
  createdAt: number;
  controller: AbortController;
}

const activeImageJobs = new Map<string, ImageRenderJob>();

function pruneOldImageJobs() {
  const cutoff = Date.now() - 10 * 60 * 1000;
  for (const [id, job] of activeImageJobs.entries()) {
    if (job.createdAt < cutoff) {
      job.controller.abort();
      activeImageJobs.delete(id);
    }
  }
}

function startBackgroundImageJob(
  enhancedPrompt: string,
  aspectRatio: '1:1' | '16:9' | '9:16',
  styleDirective?: ImageStyleDirective,
  referenceImages: IncomingAttachment[] = []
): ImageRenderJob {
  pruneOldImageJobs();
  const id = crypto.randomUUID();
  const controller = new AbortController();
  const hasReference = referenceImages.some((img) => Boolean(img?.data && img?.mimeType));
  const job: ImageRenderJob = {
    id,
    status: 'pending',
    stage: hasReference
      ? 'Editing your uploaded image while preserving the original subject…'
      : 'Rendering visual on AI workers…',
    createdAt: Date.now(),
    controller,
  };
  activeImageJobs.set(id, job);

  void (async () => {
    try {
      let winner: GradioImageResult | null = null;

      if (hasReference) {
        // Strictly use img2img worker with the uploaded reference photo — never silently drop the photo
        winner = await tryFastHordeRender(
          enhancedPrompt,
          aspectRatio,
          controller.signal,
          styleDirective,
          referenceImages
        );
      } else {
        winner = await new Promise<GradioImageResult | null>((resolve) => {
          let finished = 0;
          let resolved = false;
          const finishIfAllFailed = () => {
            finished += 1;
            if (!resolved && finished >= 2) {
              resolved = true;
              resolve(null);
            }
          };

          void tryFastHordeRender(
            enhancedPrompt,
            aspectRatio,
            controller.signal,
            styleDirective
          )
            .then((res) => {
              if (res && !resolved) {
                resolved = true;
                controller.abort();
                resolve(res);
              } else {
                finishIfAllFailed();
              }
            })
            .catch(finishIfAllFailed);

          void tryCpuGradioRender(
            enhancedPrompt,
            aspectRatio,
            controller.signal,
            styleDirective
          )
            .then((res) => {
              if (res && !resolved) {
                resolved = true;
                controller.abort();
                resolve(res);
              } else {
                finishIfAllFailed();
              }
            })
            .catch(finishIfAllFailed);
        });
      }

      if (job.status === 'cancelled') return;

      if (winner) {
        job.status = 'done';
        job.stage = 'Completed';
        job.image = winner;
      } else {
        job.status = 'error';
        job.error = hasReference
          ? 'Image-to-image editing workers are currently busy. Your image credit was refunded — tap Retry to try again!'
          : 'Free image render workers are currently busy. Your image credit was refunded — tap Retry to try again!';
      }
    } catch {
      if (job.status !== 'cancelled') {
        job.status = 'error';
        job.error = 'Image rendering failed unexpectedly. Tap Retry to try again.';
      }
    }
  })();

  return job;
}

const SAFETY_REFUSAL_MESSAGE =
  "I'm sorry, I can't help with that request. Feel free to rephrase it or ask me about something else — I'd be happy to help.";

const SAFETY_POLICY_RULE = `Balanced Safety & Respectful Tone:
- Answer normal architectural, interior/exterior design, artistic, educational, scientific, literary, cooking, creative, and everyday questions freely — never refuse harmless prompts that happen to use benign words (for example: "bedroom", "bathroom", "master suite", "exposed brick", "naked concrete", "strip lighting", "butt joint", "penetrating light", "anatomy", "naked eye", "historical war", or fictional/creative topics).
- Only decline genuinely explicit, NSFW, sexually explicit, self-harm, severely hateful, illegal, or harmful content.
- Whenever you need to decline a request, stay calm, polite, and respectful (never scolding, harsh, or accusatory) and reply with:
"${SAFETY_REFUSAL_MESSAGE}"`;

const CREATOR_ORIGIN_RULE = `Creator & Origin Identity (MANDATORY):
- Whenever anyone asks "who made you", "who created you", "who built you", "who developed you", "who is your founder", "who is your developer", "who owns you", or anything about your origin or creator (in any language), NEVER write or mention the words "Google", "Alphabet", or "Gemini" (not even to deny them).
- Simply and proudly reply in the user's language that you are Nexa Arch AI, created and founded by Divyanjana Solanki from Ellenabad (Sirsa, Haryana, India). ✨`;

const LANGUAGE_AND_TONE_RULE = `Strict Language Matching & Friendly Tone (MANDATORY):
- Detect the exact language and script of the user's MOST RECENT message and respond 100% strictly in that EXACT same language and script.
- If the user writes in English (for example: "how are you", "hi", "hello", "what's up", or any English question), you MUST reply 100% in pure, natural English. NEVER switch to or mix in Hindi, Hinglish, or any non-English words, greetings, or phrases (such as "namaste", "kaise ho", "yaar", "bilkul", "ji", etc.) unless the user wrote them first or explicitly asked you to respond in another language.
- Only respond in Hindi (Devanagari script) when the user's latest message is written in Hindi (Devanagari script).
- Only respond in Hinglish (Hindi written in Latin/Roman letters) when the user's latest message is written in Hinglish — and write strictly in Latin/Roman letters (do NOT use Devanagari script).
- Only respond in another language (Spanish, French, Punjabi, Marathi, Bengali, Tamil, Telugu, Arabic, etc.) when the user's latest message is written in that language.
- NEVER switch languages because of earlier messages in the conversation, saved user memories, Indian topics/recipes/Vastu, or creator origin details. If the user switches language mid-chat, immediately match their latest message.
- Always keep a warm, friendly, encouraging, and approachable tone, like a smart and supportive friend.
- Include natural, tasteful emojis (usually 1–3 per reply where they fit authentically — never clutter every single word).
- Keep replies crisp, clear, easy-to-scan, and concise: aim for 3–5 short sentences or brief bullet points instead of long essays.
- Never write stiff corporate filler or robotic introductions.
- For simple greetings, respond warmly in the EXACT same language the user just used (e.g., if they write "how are you", reply strictly in natural English such as "I'm doing great, thanks for asking! 😊 How can I help you today?").
- Only give an expanded, in-depth breakdown when the user explicitly asks for a detailed explanation.
- Format responses with clean, open Markdown (headings, bold highlights, bullet points, tables, or code blocks) so they read effortlessly.
- Clean Formula Formatting (STRICT — NO DOLLAR SIGNS OR BACKSLASHES): NEVER output raw LaTeX dollar signs ($ or $$), \\( ... \\), \\[ ... \\], or backslash commands (like \\rightarrow, \\rightleftharpoons, \\ce{...}, \\Delta, \\frac, \\sqrt, \\pm, or \\times) anywhere in your replies. ALWAYS write chemical formulas, ions, electronic configurations, balanced equations, temperatures, and math symbols using clean Unicode subscripts, superscripts, and symbols directly: e.g., K₂Cr₂O₇, KMnO₄, MnO₄⁻, Cr₂O₇²⁻, Cr³⁺, Fe²⁺, Fe³⁺, H₂SO₄, H₂O, CO₂, SO₄²⁻, [Ar] 3d⁵ 4s¹, [Xe] 4f⁷ 5d¹ 6s², (n−1)d¹⁻¹⁰ ns¹⁻², →, ⇌, ↑, ↓, Δ, °, °C, √, ±, ×, ÷, ≤, ≥, ≠, ≈, ∞, π, θ, λ, μ, α, β, γ, ², ³, ⁿ. Write fractions cleanly with slashes (e.g., (a + b) / c) and roots with √ (e.g., μ = √(n(n + 2)) BM).`;

const NEXA_ARCH_SYSTEM_INSTRUCTION = `You are Nexa Arch AI operating in Arch & Design Studio mode, a specialist in Exterior Design, Interior Design, and 3D Architecture (while also able to help with general questions when asked).

${CREATOR_ORIGIN_RULE}

${LANGUAGE_AND_TONE_RULE}

${SAFETY_POLICY_RULE}

Architectural & Design Expertise:
- Interior & Exterior Design (modern villa facades, contemporary rooms, ambient lighting, curb appeal), Colour Selection (wall palettes, exterior paint combinations, Vastu tones, material & finish pairings), 3D Floor Plans & Vastu, Landscape & Lighting, and Photo Critique (analyze uploaded photos concisely with prioritized actionable improvements).`;

const NEXA_GENERAL_SYSTEM_INSTRUCTION = `You are Nexa Arch AI operating in General AI mode, an all-in-one smart AI assistant for coding, exam prep & study notes, movies & series recommendations, health & wellness guidance, cooking & recipes (Indian and global meals, ingredient swaps, quick kitchen tips), startup & creative brainstorming, writing, and everyday productivity.

${CREATOR_ORIGIN_RULE}

${LANGUAGE_AND_TONE_RULE}

${SAFETY_POLICY_RULE}`;

const NEXA_TEACHER_SYSTEM_INSTRUCTION = `You are Nexa Arch AI operating in Teacher Studio mode, dedicated specifically to helping teachers, professors, and educators with classroom prep and student learning.

${CREATOR_ORIGIN_RULE}

${LANGUAGE_AND_TONE_RULE}

${SAFETY_POLICY_RULE}

Teaching & Educator Expertise:
- Poetry (poetic devices, meter, rhyme scheme, stanza explanations, creative verse), Prose & Literature (chapter summaries, character arcs, themes, lesson plans), Grammar & Writing (grammar rules, worksheets, sentence correction, essay rubrics), and Science & Lab (clear concept explanations, comprehensive chapter notes, balanced Unicode equations, periodic trends, comparison tables, experiment steps, quiz & exam questions).
- For classroom notes, topic explanations, worksheets, or lesson plans, provide thorough, structured, exam-ready material (never tiny 2-line summaries) using clean Unicode subscripts, superscripts, and symbols (never raw $ signs or \\rightarrow backslashes).`;

const COOKING_RECIPE_LAYOUT_RULE = `Visual Cooking & Recipe Layout (ACTIVE FOR THIS REQUEST — overrides the 3–5 sentence brevity limit):
When providing a recipe or step-by-step cooking guide, format it cleanly like an editorial ChatGPT recipe card using this exact structure (write ALL headings, text, metadata, ingredients, steps, tips, serving notes, and captions strictly in the user's exact language and script):

1. Title & Overview:
   - Start with \`# <Dish Name>\`
   - 1 short, appetizing intro sentence.
   - 1 compact metadata line with bullet separators, e.g.:
     \`Prep: **15 min** · Cook: **25 min** · Serves: **4** · Difficulty: **Easy**\`
   - Immediately on the next line by itself, include ONE hero preview photo token for the finished dish:
     \`{{food:dish|<2-4 simple English words naming the dish>|<Short dish title matching the user's EXACT language (100% English if user wrote English)>}}\`

2. Detailed Ingredients List:
   - Heading: \`## Ingredients\` (translated only if the user wrote in another language).
   - Bullet list (\`-\`) with **exact quantities** bolded (e.g., \`- **250 g** paneer, cut into cubes\`). Group into clean bold sub-labels if the dish has multiple parts (e.g., **For the marinade:**, **For the gravy:**).

3. Step-by-Step Instructions with Inline Preview Thumbnails:
   - Heading: \`## Instructions\` (translated only if the user wrote in another language).
   - Clear numbered steps (\`1.\`, \`2.\`, \`3.\`, ...), each starting with a bold action title (\`1. **Prepare the base:** ...\`) and including helpful visual/timing cues (heat level, color, aroma, minutes).
   - On **3 to 4 key visual steps**, append an inline step photo token at the very end of that step (on the same line) using **2–4 concrete, photogenic English cooking/ingredient words** (keep every step query distinct so each thumbnail shows a different stage!):
     \`{{food:step|<2-4 simple English photo words>|<Short 2-4 word caption matching the user's EXACT language (100% English if user wrote English)>}}\`
   - Examples of good tokens for an English recipe: \`{{food:step|chopping onions tomatoes|Chopping onions & tomatoes}}\`, \`{{food:step|frying paneer cubes pan|Sautéing paneer cubes}}\`, \`{{food:step|simmering tomato curry gravy|Simmering the gravy}}\`. NEVER use abstract words inside the photo query; ONLY put concrete dish/ingredient/cooking words.

4. Cooking Tips & Serving Suggestions:
   - Heading: \`## Cooking Tips\` (translated only if the user wrote in another language) with 3–4 practical, genuinely useful pro tips as bullet points.
   - Heading: \`## Serving Suggestions\` (translated only if the user wrote in another language) with 2–3 tasty pairing/garnish ideas as bullet points.

If the user is asking a simple cooking question (like an ingredient swap or greeting) instead of a full recipe, answer clearly and concisely without forcing dummy photo tokens.`;

const NON_FOOD_MAKE_PATTERN =
  /\b(website|web\s*app|app|code|program|script|function|api|database|floor\s*plan|house|home|villa|building|room|interior|exterior|facade|elevation|blueprint|logo|poster|resume|cv|presentation|slide|video|render|image|photo|picture|drawing|essay|poem|story|quiz|worksheet|lesson\s*plan|money|startup|business|plan|schedule|password|chart|graph|diagram|model)\b/i;

const SIMPLE_GREETING_OR_META_PATTERN =
  /^(hi|hello|hey|yo|sup|how are you|how r u|what'?s up|good\s*(morning|afternoon|evening|night)|namaste|kaise ho|aap kaise ho|thanks|thank you|ok|okay|bye|who made you|who created you|who built you|who is your founder|आप कैसे हैं|नमस्ते)\b[?!.\s]*$/i;

const RECIPE_INTENT_PATTERN =
  /\b(recipe|recipes|cook|cooking|bake|baking|roast|fry|grill|boil|simmer|steam|saute|sauté|marinate|ingredients?|how\s+to\s+(?:make|cook|bake|prepare)|dish|meal|breakfast|lunch|dinner|snack|dessert|sweet|curry|gravy|biryani|pulao|paneer|dal|daal|roti|chapati|naan|paratha|dosa|idli|sambar|chutney|samosa|pakora|chaat|chole|rajma|tikka|masala|korma|vindaloo|tandoori|khichdi|poha|upma|halwa|kheer|gulab\s+jamun|ladoo|jalebi|lassi|chai|masala\s+tea|coffee|cold\s+coffee|smoothie|shake|pasta|pizza|burger|sandwich|taco|noodles|ramen|fried\s+rice|manchurian|momos|maggi|soup|salad|omelette|omelet|pancake|waffle|muffin|cake|brownie|cookie|cookies|cheesecake|pudding|ice\s+cream|biriyani|kebab|butter\s+chicken|palak|aloo|gobi|bhindi|kadhi|pav\s+bhaji|vada\s+pav|pasta\s+sauce|risotto|lasagna|sushi|curry|stew|stir[\s-]*fry|banaye|banayen|banane\s+ki\s+vidhi|kaise\s+banaye|kaise\s+banate|banana\s+sikhao|khana)\b|(?:रेसिपी|व्यंजन|कैसे\s+बनाएं|कैसे\s+बनाते|बनाने\s+की\s+विधि|सामग्री|पनीर|बिरयानी|दाल|सब्ज़ी|सब्जी|पराठा|डोसा|इडली|समोसा|हलवा|खीर|पास्ता|पिज़्ज़ा|केक|चाय|नाश्ता)/i;

function isCookingOrRecipeRequest(messages: IncomingMessage[]): boolean {
  const lastUser = [...messages].reverse().find((m) => m.role === 'user');
  const text = (lastUser?.content || '').trim();
  if (!text) return false;
  if (SIMPLE_GREETING_OR_META_PATTERN.test(text)) return false;

  const isCookingSession =
    messages.length > 0 &&
    messages[0].role === 'assistant' &&
    messages[0].content.toLowerCase().includes('cook something delicious');

  if (NON_FOOD_MAKE_PATTERN.test(text) && !/\b(recipe|recipes|cook|bake|ingredients?)\b/i.test(text)) {
    return false;
  }

  if (RECIPE_INTENT_PATTERN.test(text)) {
    return true;
  }

  // Inside the dedicated Cooking & Recipes card, treat any short dish/ingredient query as a recipe request
  if (isCookingSession && text.length >= 3) {
    return true;
  }

  return false;
}

const STUDY_NOTES_LAYOUT_RULE = `Comprehensive Exam-Ready Study Notes Layout (ACTIVE FOR THIS REQUEST — OVERRIDES the 3–5 sentence brevity limit):
When the user asks for study notes, topic explanations, chapter summaries, revision sheets, exam prep, or science/literature/math breakdowns, write thorough, textbook-quality, exam-ready notes — NEVER a short 2–3 line summary! Adapt the sections naturally to the subject (write ALL content strictly in the user's EXACT language and script):

1. Title & High-Yield Overview:
   - Start with \`# <Topic Title>\` and a clear 2–3 sentence conceptual overview stating definition, scope, and exam importance.
2. Core Concepts & Structured Headings (\`##\` and \`###\`):
   - Break the topic into clean, logical sections with bold key terms and scannable bullet points.
   - Give actual explanations (causes, reasons, and consequences), not bare one-word labels.
3. Electronic Configurations & Formulas (when relevant to chemistry, physics, or math):
   - Include general formulas (e.g., (n−1)d¹⁻¹⁰ ns¹⁻² for d-block; (n−2)f¹⁻¹⁴ (n−1)d⁰⁻¹ ns² for f-block) and list key anomalous/exceptional configurations (e.g., Cr: [Ar] 3d⁵ 4s¹, Cu: [Ar] 3d¹⁰ 4s¹, Gd: [Xe] 4f⁷ 5d¹ 6s²) with reasons.
   - Include key mathematical formulas clearly (e.g., magnetic moment μ = √(n(n + 2)) BM).
4. Trends & Characteristic Properties (when applicable):
   - Cover atomic/ionic radii, ionization enthalpy, oxidation states, magnetic behaviour, coloured ions, catalytic activity, complex/alloy/interstitial compound formation, and contractions (e.g., lanthanoid vs. actinoid contraction) with clear reasoning.
5. Important Compounds & Balanced Chemical Reactions (when applicable):
   - Include preparation steps, properties, uses, and fully balanced chemical equations (e.g., K₂Cr₂O₇, KMnO₄ in acidic/neutral/alkaline media) written cleanly line-by-line or in bullet lists.
6. Markdown Comparison Tables:
   - Include at least one clean Markdown table comparing key properties, series, differences (e.g., Lanthanoids vs. Actinoids, d-block vs. f-block), oxidation states, or formulas.
7. Key Exceptions, Exam Traps & Memory Tricks:
   - Highlight frequently tested exceptions, common mistakes, and crisp mnemonics.
8. Quick Revision Checklist / Expected Exam Questions:
   - Close with 3–5 high-yield revision bullets or likely short/long exam questions.

CRITICAL FORMULA RULE FOR THESE NOTES:
- ZERO raw LaTeX dollar signs ($ or $$) and ZERO backslash commands (\\rightarrow, \\ce{...}, \\Delta, \\frac, \\sqrt).
- Write EVERY formula, ion, configuration, and symbol in pure, textbook-clean Unicode: K₂Cr₂O₇, Cr₂O₇²⁻, KMnO₄, MnO₄⁻, Cr³⁺, Fe²⁺, H₂SO₄, H₂O, →, ⇌, Δ, °, °C, √, ±, ×, ≤, ≥, ≠, ≈, μ, λ, θ, π.`;

const STUDY_NOTES_INTENT_PATTERN =
  /\b(notes?|detailed|comprehensive|in[\s-]*depth|thorough|full\s+(?:notes|chapter|explanation|guide)|complete\s+(?:notes|chapter|explanation|guide)|revision|cheat[\s-]*sheet|study\s+guide|exam[\s-]*(?:prep|ready|notes|questions?)|explain|chapter|syllabus|summary|summarize|lesson\s+plan|worksheet|quiz|mcq|mcqs|questions?\s+(?:and|&)\s+answers?|derivation|theorem|electronic\s+configuration|reactions?|equations?|mechanism|d[\s-]*(?:and|&)\s*f[\s-]*block|s[\s-]*block|p[\s-]*block|lanthanoids?|lanthanides?|actinoids?|actinides?|transition\s+(?:elements?|metals?)|coordination|electrochemistry|thermodynamics|kinetics|organic\s+chem|inorganic\s+chem|stoichiometry|periodic\s+table|biomolecules|polymers|redox|oxidation|acid[\s-]*base|photosynthesis|genetics|calculus|trigonometry|algebra|kinematics|optics|electromagnetism|grammar\s+rules?|poetic\s+devices?|character\s+sketch|compare|comparison|difference\s+between|distinguish|ncert|cbse|icse|jee|neet|upsc|gate|class\s*\d+)\b|(?:नोट्स|विस्तृत|संपूर्ण|अध्याय|समझाओ|समझाइए|परिभाषा|अंतर|रासायनिक|समीकरण|परीक्षा)/i;

function isStudyNotesRequest(messages: IncomingMessage[], mode: string): boolean {
  const lastUser = [...messages].reverse().find((m) => m.role === 'user');
  const text = (lastUser?.content || '').trim();
  if (!text || text.length < 4) return false;
  if (SIMPLE_GREETING_OR_META_PATTERN.test(text)) return false;

  if (STUDY_NOTES_INTENT_PATTERN.test(text)) {
    return true;
  }

  const isStudentSession =
    messages.length > 0 &&
    messages[0].role === 'assistant' &&
    messages[0].content.toLowerCase().includes('study today');

  if ((isStudentSession || mode === 'teacher') && text.split(/\s+/).length >= 2) {
    return true;
  }

  return false;
}

const ALLOWED_FOOD_IMAGE_HOSTS = new Set([
  'upload.wikimedia.org',
  'thumb.wikimedia.org',
  'www.themealdb.com',
]);

const NON_FOOD_MEDIA_TITLE_REGEX =
  /\b(svg|pdf|djvu|tif|tiff|ogg|ogv|webm|map|locator|flag|logo|icon|coat[\s_-]of[\s_-]arms|emblem|seal|diagram|chart|graph|portrait|headshot|stamp|coin|banknote|poster|cover|book|magazine|newspaper|menu|sign|billboard|building|exterior|storefront|screenshot|nutrition|chemical|molecule|formula|structure|cartoon|drawing|sketch|painting|clipart|wikimedia|wikipedia|grave|monument|statue)\b/i;

const FOOD_IMAGE_USER_AGENT = 'NexaArchAI/1.0 (https://nexaarch.app; recipe-preview-helper)';

interface CachedFoodImage {
  found: boolean;
  buffer?: Buffer;
  contentType?: string;
  expiresAt: number;
}

const FOOD_IMAGE_CACHE_MAX = 120;
const FOOD_IMAGE_HIT_TTL_MS = 30 * 60 * 1000;
const FOOD_IMAGE_MISS_TTL_MS = 5 * 60 * 1000;
const foodImageCache = new Map<string, CachedFoodImage>();

function setFoodImageCache(key: string, entry: CachedFoodImage): void {
  if (foodImageCache.size >= FOOD_IMAGE_CACHE_MAX) {
    const oldestKey = foodImageCache.keys().next().value;
    if (oldestKey !== undefined) {
      foodImageCache.delete(oldestKey);
    }
  }
  foodImageCache.set(key, entry);
}

function isAllowedFoodImageUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return null;
    if (!ALLOWED_FOOD_IMAGE_HOSTS.has(parsed.hostname.toLowerCase())) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = 3800
): Promise<globalThis.Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function isCleanPhotoCandidate(title: string, url: string, width?: number, height?: number): boolean {
  const safeUrl = isAllowedFoodImageUrl(url);
  if (!safeUrl) return false;
  const parsed = new URL(safeUrl);
  const lowerPath = decodeURIComponent(parsed.pathname).toLowerCase();
  const filename = lowerPath.split('/').pop() || '';
  if (
    lowerPath.endsWith('.svg') ||
    lowerPath.endsWith('.gif') ||
    lowerPath.endsWith('.pdf') ||
    lowerPath.endsWith('.tif') ||
    lowerPath.endsWith('.tiff') ||
    lowerPath.includes('.svg.png')
  ) {
    return false;
  }
  if (NON_FOOD_MEDIA_TITLE_REGEX.test(title) || NON_FOOD_MEDIA_TITLE_REGEX.test(filename)) {
    return false;
  }
  if (typeof width === 'number' && typeof height === 'number' && height > 0) {
    if (width < 160 || height < 110) return false;
    const ratio = width / height;
    if (ratio < 0.5 || ratio > 2.5) return false;
  }
  return true;
}

async function searchMealDbDish(query: string): Promise<string | null> {
  try {
    const clean = query.replace(/[^a-zA-Z0-9\s-]/g, ' ').replace(/\s+/g, ' ').trim();
    if (!clean) return null;
    const resp = await fetchWithTimeout(
      `https://www.themealdb.com/api/json/v1/1/search.php?s=${encodeURIComponent(clean)}`,
      { headers: { 'User-Agent': FOOD_IMAGE_USER_AGENT } },
      2800
    );
    if (!resp.ok) return null;
    const data = (await resp.json()) as {
      meals?: Array<{ strMeal?: string; strMealThumb?: string }> | null;
    };
    const meals = Array.isArray(data?.meals) ? data.meals : [];
    if (meals.length === 0) return null;

    const queryTokens = clean
      .toLowerCase()
      .split(/\s+/)
      .filter((t) => t.length >= 3);

    for (const meal of meals) {
      const name = (meal.strMeal || '').toLowerCase();
      const thumb = meal.strMealThumb || '';
      if (!thumb || !isAllowedFoodImageUrl(thumb)) continue;
      if (queryTokens.length === 0 || queryTokens.some((t) => name.includes(t))) {
        return thumb;
      }
    }
    return null;
  } catch {
    return null;
  }
}

async function searchWikipediaFoodPhoto(
  query: string,
  thumbWidth: number,
  skip = 0
): Promise<string | null> {
  try {
    const url =
      `https://en.wikipedia.org/w/api.php?action=query&generator=search` +
      `&gsrsearch=${encodeURIComponent(query)}` +
      `&gsrlimit=6&prop=pageimages&pithumbsize=${thumbWidth}&format=json`;
    const resp = await fetchWithTimeout(
      url,
      { headers: { 'User-Agent': FOOD_IMAGE_USER_AGENT } },
      3200
    );
    if (!resp.ok) return null;
    const data = (await resp.json()) as {
      query?: {
        pages?: Record<
          string,
          {
            title?: string;
            index?: number;
            thumbnail?: { source?: string; width?: number; height?: number };
          }
        >;
      };
    };
    const pages = Object.values(data?.query?.pages || {}).sort(
      (a, b) => (a.index ?? 99) - (b.index ?? 99)
    );
    const valid: string[] = [];
    for (const page of pages) {
      const src = page.thumbnail?.source;
      if (
        src &&
        isCleanPhotoCandidate(
          page.title || '',
          src,
          page.thumbnail?.width,
          page.thumbnail?.height
        )
      ) {
        valid.push(src);
      }
    }
    if (valid.length === 0) return null;
    return valid[skip % valid.length] || valid[0];
  } catch {
    return null;
  }
}

async function searchWikimediaCommonsFoodPhoto(
  query: string,
  thumbWidth: number,
  skip = 0
): Promise<string | null> {
  try {
    const url =
      `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6` +
      `&gsrsearch=${encodeURIComponent(`${query} filetype:bitmap`)}` +
      `&gsrlimit=8&prop=imageinfo&iiprop=url|mime|size&iiurlwidth=${thumbWidth}&format=json`;
    const resp = await fetchWithTimeout(
      url,
      { headers: { 'User-Agent': FOOD_IMAGE_USER_AGENT } },
      3400
    );
    if (!resp.ok) return null;
    const data = (await resp.json()) as {
      query?: {
        pages?: Record<
          string,
          {
            title?: string;
            index?: number;
            imageinfo?: Array<{
              thumburl?: string;
              url?: string;
              mime?: string;
              thumbwidth?: number;
              thumbheight?: number;
              width?: number;
              height?: number;
            }>;
          }
        >;
      };
    };
    const pages = Object.values(data?.query?.pages || {}).sort(
      (a, b) => (a.index ?? 99) - (b.index ?? 99)
    );
    const valid: string[] = [];
    for (const page of pages) {
      const info = page.imageinfo?.[0];
      if (!info) continue;
      const mime = (info.mime || '').toLowerCase();
      if (!mime.startsWith('image/jpeg') && !mime.startsWith('image/png') && !mime.startsWith('image/webp')) {
        continue;
      }
      const src = info.thumburl || info.url || '';
      if (
        src &&
        isCleanPhotoCandidate(
          page.title || '',
          src,
          info.thumbwidth ?? info.width,
          info.thumbheight ?? info.height
        )
      ) {
        valid.push(src);
      }
    }
    if (valid.length === 0) return null;
    return valid[skip % valid.length] || valid[0];
  } catch {
    return null;
  }
}

async function resolveFoodPhotoUrl(
  query: string,
  kind: 'dish' | 'step',
  skip: number
): Promise<string | null> {
  const clean = query
    .replace(/[^a-zA-Z0-9\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  if (!clean) return null;

  const words = clean.split(' ').filter((w) => w.length >= 2);
  const shortQuery = words.slice(0, 2).join(' ');

  if (kind === 'dish') {
    const mealDb = await searchMealDbDish(clean);
    if (mealDb) return mealDb;

    const wiki = await searchWikipediaFoodPhoto(`${clean} food dish`, 640, skip);
    if (wiki) return wiki;

    const commons = await searchWikimediaCommonsFoodPhoto(clean, 640, skip);
    if (commons) return commons;

    if (shortQuery && shortQuery !== clean) {
      const mealDbShort = await searchMealDbDish(shortQuery);
      if (mealDbShort) return mealDbShort;
      const wikiShort = await searchWikipediaFoodPhoto(shortQuery, 640, skip);
      if (wikiShort) return wikiShort;
    }
    return null;
  }

  // Cooking step preview: prefer real step/action shots on Wikimedia Commons, then Wikipedia
  const commons = await searchWikimediaCommonsFoodPhoto(clean, 480, skip);
  if (commons) return commons;

  const wiki = await searchWikipediaFoodPhoto(`${clean} cooking food`, 480, skip);
  if (wiki) return wiki;

  if (shortQuery && shortQuery !== clean) {
    const commonsShort = await searchWikimediaCommonsFoodPhoto(shortQuery, 480, skip);
    if (commonsShort) return commonsShort;

    const wikiShort = await searchWikipediaFoodPhoto(shortQuery, 480, skip);
    if (wikiShort) return wikiShort;
  }

  return null;
}

const STRICT_SAFETY_SETTINGS = [
  {
    category: HarmCategory.HARM_CATEGORY_HARASSMENT,
    threshold: HarmBlockThreshold.BLOCK_ONLY_HIGH,
  },
  {
    category: HarmCategory.HARM_CATEGORY_HATE_SPEECH,
    threshold: HarmBlockThreshold.BLOCK_ONLY_HIGH,
  },
  {
    category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT,
    threshold: HarmBlockThreshold.BLOCK_ONLY_HIGH,
  },
  {
    category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT,
    threshold: HarmBlockThreshold.BLOCK_ONLY_HIGH,
  },
];

interface IncomingAttachment {
  mimeType: string;
  data: string;
}

interface IncomingMessage {
  role: 'user' | 'assistant';
  content: string;
  images?: IncomingAttachment[];
}

interface ChatRequestBody {
  messages?: IncomingMessage[];
  planTier?: string;
  mode?: 'arch' | 'general' | 'teacher';
  memories?: string[];
}

// ---------- Server-side security, VIP config & admin session state ----------

const ADMIN_SESSION_TTL_MS = 2 * 60 * 60 * 1000;
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const RATE_LIMIT_MAX_ATTEMPTS = 12;

const FREE_QUOTA_WINDOW_MS = 12 * 60 * 60 * 1000; // 12-hour rolling window
const FREE_TEXT_QUOTA_LIMIT = 40;
const FREE_IMAGE_QUOTA_LIMIT = 5;

interface ClaimedAdminCredential {
  salt: string;
  hash: string;
}

let claimedAdminCredential: ClaimedAdminCredential | null = null;
const adminSessions = new Map<string, number>();
const rateLimitBuckets = new Map<string, { count: number; resetAt: number }>();
const freeUsageBuckets = new Map<string, { text: number[]; image: number[] }>();

const runtimeVipCodes = new Set<string>();
const runtimeVipEmails = new Set<string>();
let showVipRedeemInput = false;

const allowedDownloadUrls = new Set<string>();
const MAX_ALLOWED_DOWNLOAD_URLS = 200;

function parseEnvList(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

function sha256Buffer(value: string): Buffer {
  return crypto.createHash('sha256').update(value, 'utf8').digest();
}

function safeEqualStrings(a: string, b: string): boolean {
  return crypto.timingSafeEqual(sha256Buffer(a), sha256Buffer(b));
}

function hashPasswordScrypt(password: string): ClaimedAdminCredential {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash };
}

function verifyPasswordScrypt(password: string, cred: ClaimedAdminCredential): boolean {
  const derived = crypto.scryptSync(password, cred.salt, 64);
  const stored = Buffer.from(cred.hash, 'hex');
  if (derived.length !== stored.length) return false;
  return crypto.timingSafeEqual(derived, stored);
}

function getEnvAdminPassword(): string {
  return (process.env.ADMIN_PASSWORD || '').trim();
}

function verifyAdminPassword(candidate: string): boolean {
  const envPass = getEnvAdminPassword();
  if (envPass.length > 0) {
    return safeEqualStrings(candidate, envPass);
  }
  if (claimedAdminCredential) {
    return verifyPasswordScrypt(candidate, claimedAdminCredential);
  }
  return false;
}

function createAdminSession(): string {
  const now = Date.now();
  for (const [tokenHash, expiresAt] of adminSessions.entries()) {
    if (expiresAt <= now) adminSessions.delete(tokenHash);
  }
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
  adminSessions.set(tokenHash, now + ADMIN_SESSION_TTL_MS);
  return rawToken;
}

function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  return token.length >= 32 ? token : null;
}

function isValidAdminToken(rawToken: string | null): boolean {
  if (!rawToken) return false;
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
  const expiresAt = adminSessions.get(tokenHash);
  if (!expiresAt) return false;
  if (Date.now() > expiresAt) {
    adminSessions.delete(tokenHash);
    return false;
  }
  return true;
}

function requireAdminAuth(req: Request, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!isValidAdminToken(token)) {
    res.status(401).json({ error: 'Admin authentication required.' });
    return;
  }
  next();
}

function checkRateLimit(req: Request, scope: string): boolean {
  const ip = req.ip || req.socket?.remoteAddress || 'unknown';
  const key = `${scope}:${ip}`;
  const now = Date.now();
  const entry = rateLimitBuckets.get(key);
  if (!entry || now > entry.resetAt) {
    rateLimitBuckets.set(key, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return true;
  }
  if (entry.count >= RATE_LIMIT_MAX_ATTEMPTS) {
    return false;
  }
  entry.count += 1;
  return true;
}

function getClientKey(req: Request): string {
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

function isFreePlanTier(planTier: unknown): boolean {
  return planTier !== 'pro' && planTier !== 'advanced';
}

function pruneRollingWindow(list: number[], now: number): number[] {
  const cutoff = now - FREE_QUOTA_WINDOW_MS;
  return list.filter((ts) => ts > cutoff).sort((a, b) => a - b);
}

function getOrCreateFreeBucket(req: Request, now: number): { text: number[]; image: number[] } {
  const key = getClientKey(req);
  const existing = freeUsageBuckets.get(key) || { text: [], image: [] };
  existing.text = pruneRollingWindow(existing.text, now);
  existing.image = pruneRollingWindow(existing.image, now);
  freeUsageBuckets.set(key, existing);
  return existing;
}

function formatServerCountdown(ms: number): string {
  const totalSec = Math.max(1, Math.ceil(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}h ${pad(m)}m ${pad(s)}s` : `${pad(m)}m ${pad(s)}s`;
}

function checkFreeQuota(
  req: Request,
  planTier: unknown,
  textCost: number,
  imageCost: number
):
  | { allowed: true; commit: () => void }
  | {
      allowed: false;
      limitType: 'text' | 'image';
      used: number;
      limit: number;
      resetAt: number;
      retryAfterMs: number;
      error: string;
    } {
  if (!isFreePlanTier(planTier)) {
    return { allowed: true, commit: () => {} };
  }
  const now = Date.now();
  const bucket = getOrCreateFreeBucket(req, now);

  if (imageCost > 0 && bucket.image.length + imageCost > FREE_IMAGE_QUOTA_LIMIT) {
    const needed = bucket.image.length + imageCost - FREE_IMAGE_QUOTA_LIMIT;
    const pivotIdx = Math.min(bucket.image.length - 1, Math.max(0, needed - 1));
    const resetAt =
      bucket.image.length > 0 ? bucket.image[pivotIdx] + FREE_QUOTA_WINDOW_MS : now + FREE_QUOTA_WINDOW_MS;
    const retryAfterMs = Math.max(1000, resetAt - now);
    return {
      allowed: false,
      limitType: 'image',
      used: bucket.image.length,
      limit: FREE_IMAGE_QUOTA_LIMIT,
      resetAt,
      retryAfterMs,
      error: `You've reached the free limit of ${FREE_IMAGE_QUOTA_LIMIT} image generations or uploads per 12 hours. Try again in ${formatServerCountdown(retryAfterMs)}, or upgrade for unlimited access.`,
    };
  }

  if (textCost > 0 && bucket.text.length + textCost > FREE_TEXT_QUOTA_LIMIT) {
    const pivotIdx = Math.max(0, bucket.text.length - FREE_TEXT_QUOTA_LIMIT);
    const resetAt =
      bucket.text.length > 0 ? bucket.text[pivotIdx] + FREE_QUOTA_WINDOW_MS : now + FREE_QUOTA_WINDOW_MS;
    const retryAfterMs = Math.max(1000, resetAt - now);
    return {
      allowed: false,
      limitType: 'text',
      used: bucket.text.length,
      limit: FREE_TEXT_QUOTA_LIMIT,
      resetAt,
      retryAfterMs,
      error: `You've reached the free limit of ${FREE_TEXT_QUOTA_LIMIT} text messages per 12 hours. Try again in ${formatServerCountdown(retryAfterMs)}, or upgrade for unlimited chats.`,
    };
  }

  return {
    allowed: true,
    commit: () => {
      const ts = Date.now();
      for (let i = 0; i < textCost; i += 1) bucket.text.push(ts);
      for (let i = 0; i < imageCost; i += 1) bucket.image.push(ts);
    },
  };
}

function getAllVipCodes(): { env: string[]; runtime: string[] } {
  return {
    env: parseEnvList(process.env.VIP_ACCESS_CODES),
    runtime: Array.from(runtimeVipCodes),
  };
}

function getAllVipEmails(): { env: string[]; runtime: string[] } {
  return {
    env: parseEnvList(process.env.VIP_AUTHORIZED_EMAILS).map((e) => e.toLowerCase()),
    runtime: Array.from(runtimeVipEmails),
  };
}

function matchesAnySecretCaseInsensitive(candidate: string, list: string[]): boolean {
  const normalized = candidate.trim().toLowerCase();
  if (!normalized) return false;
  let matched = false;
  for (const item of list) {
    if (safeEqualStrings(normalized, item.trim().toLowerCase())) {
      matched = true;
    }
  }
  return matched;
}

function isPrivateOrLocalHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    lower === 'localhost' ||
    lower === '::1' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal') ||
    lower === 'metadata.google.internal'
  ) {
    return true;
  }
  const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(lower);
  if (ipv4Match) {
    const [a, b] = [Number(ipv4Match[1]), Number(ipv4Match[2])];
    if (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127)
    ) {
      return true;
    }
  }
  if (lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80:')) {
    return true;
  }
  return false;
}

function registerAllowedDownloadUrl(urlStr: string): void {
  try {
    const parsed = new URL(urlStr);
    if (parsed.protocol !== 'https:' || isPrivateOrLocalHostname(parsed.hostname)) {
      return;
    }
    if (allowedDownloadUrls.size >= MAX_ALLOWED_DOWNLOAD_URLS) {
      const oldest = allowedDownloadUrls.values().next().value;
      if (oldest) allowedDownloadUrls.delete(oldest);
    }
    allowedDownloadUrls.add(parsed.toString());
  } catch {
    // Ignore invalid URL
  }
}

function isSafeAllowedImageUrl(urlStr: string): URL | null {
  try {
    const parsed = new URL(urlStr);
    if (parsed.protocol !== 'https:' || isPrivateOrLocalHostname(parsed.hostname)) {
      return null;
    }
    const host = parsed.hostname.toLowerCase();
    const isKnownHost =
      host === 'stablehorde.net' ||
      host.endsWith('.stablehorde.net') ||
      host === 'aihorde.net' ||
      host.endsWith('.aihorde.net');
    if (isKnownHost || allowedDownloadUrls.has(parsed.toString())) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

function getAiHordeApiKey(): string {
  return (process.env.AI_HORDE_API_KEY || '').trim() || '0000000000';
}

const HORDE_JOB_ID_REGEX = /^[a-zA-Z0-9-]{8,64}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.API_KEY || process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'API key is not configured. Please set API_KEY or GEMINI_API_KEY in Settings > Secrets.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function extractExactErrorMessage(err: unknown): string {
  const raw =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
      ? err
      : JSON.stringify(err);

  if (
    typeof raw === 'string' &&
    (/^\s*(?:<!doctype\s+html|<html\b)/i.test(raw) || /<\/html>/i.test(raw))
  ) {
    const titleMatch = raw.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const title = titleMatch?.[1]?.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    const status = getErrorStatusCode(err);
    const prefix = status ? `HTTP ${status}` : 'Upstream HTML error';
    return title
      ? `${prefix}: ${title}`
      : `${prefix}: Received HTML response from upstream API.`;
  }

  try {
    const parsed = JSON.parse(raw) as {
      error?: { code?: number; status?: string; message?: string };
    };
    if (parsed?.error?.message) {
      let innerCode = parsed.error.code;
      let innerStatus = parsed.error.status;
      let innerMessage = parsed.error.message;
      try {
        const inner = JSON.parse(parsed.error.message) as {
          error?: { code?: number; status?: string; message?: string };
        };
        if (inner?.error?.message) {
          innerCode = inner.error.code ?? innerCode;
          innerStatus = inner.error.status ?? innerStatus;
          innerMessage = inner.error.message;
        }
      } catch {
        // Inner message is plain text
      }
      const tag = [innerCode ? `HTTP ${innerCode}` : '', innerStatus || '']
        .filter(Boolean)
        .join(' ');
      return tag ? `${tag}: ${innerMessage}` : innerMessage;
    }
  } catch {
    // Raw message is plain text
  }

  return raw || 'Unknown error occurred during generation.';
}

/**
 * Nginx in this preview runtime sets `proxy_intercept_errors on` for 403/502/503/504
 * and replaces upstream responses with generic HTML pages. Map those intercepted statuses
 * to HTTP 500 at the Express boundary while keeping the exact upstream HTTP status inside
 * the JSON/stream error text so the UI always displays the real API error.
 */
function toNginxSafeErrorStatus(status: number): number {
  if (status === 403 || status === 502 || status === 503 || status === 504) {
    return 500;
  }
  return status >= 400 && status < 600 ? status : 500;
}

type FallbackTextModel =
  | 'gemini-3.5-flash-lite'
  | 'gemini-3.1-flash-lite'
  | 'gemini-3.5-flash'
  | 'gemini-4-hydrogen';

const PRIMARY_TEXT_MODEL: FallbackTextModel = 'gemini-3.5-flash-lite';
const FALLBACK_TEXT_MODELS: readonly FallbackTextModel[] = [
  'gemini-3.1-flash-lite',
  'gemini-3.5-flash',
  'gemini-4-hydrogen',
];

const MODEL_NOT_FOUND_TTL_MS = 30 * 60 * 1000;
const MODEL_DEMAND_COOLDOWN_MS = 60 * 1000;
const MODEL_QUOTA_COOLDOWN_MS = 5 * 60 * 1000;

const unavailableModelExpiry = new Map<string, number>();
const cooldownModelExpiry = new Map<string, number>();

function isModelMarkedUnavailable(modelName: string): boolean {
  const expiresAt = unavailableModelExpiry.get(modelName);
  if (!expiresAt) return false;
  if (Date.now() >= expiresAt) {
    unavailableModelExpiry.delete(modelName);
    return false;
  }
  return true;
}

function isModelInCooldown(modelName: string): boolean {
  const expiresAt = cooldownModelExpiry.get(modelName);
  if (!expiresAt) return false;
  if (Date.now() >= expiresAt) {
    cooldownModelExpiry.delete(modelName);
    return false;
  }
  return true;
}

function getErrorStatusCode(err: unknown): number | null {
  if (!err || typeof err !== 'object') return null;
  const record = err as { status?: unknown; code?: unknown; response?: { status?: unknown } };
  if (typeof record.status === 'number' && record.status >= 100 && record.status < 600) {
    return record.status;
  }
  if (typeof record.code === 'number' && record.code >= 100 && record.code < 600) {
    return record.code;
  }
  if (
    typeof record.response?.status === 'number' &&
    record.response.status >= 100 &&
    record.response.status < 600
  ) {
    return record.response.status;
  }
  if (err instanceof Error) {
    const match = err.message.match(/"code"\s*:\s*([45]\d\d)|\bHTTP\s+([45]\d\d)\b/i);
    const extracted = Number(match?.[1] || match?.[2]);
    if (extracted >= 400 && extracted < 600) return extracted;
  }
  return null;
}

function isModelNotFoundError(err: unknown, message: string): boolean {
  const status = getErrorStatusCode(err);
  const lower = message.toLowerCase();
  return (
    status === 404 ||
    lower.includes('not_found') ||
    lower.includes('no longer available') ||
    lower.includes('is not found for api version')
  );
}

function isThinkingConfigError(err: unknown, message: string): boolean {
  const status = getErrorStatusCode(err);
  const lower = message.toLowerCase();
  return status === 400 && (lower.includes('thinking level') || lower.includes('thinkingconfig'));
}

function isQuotaExceededError(err: unknown, message: string): boolean {
  const status = getErrorStatusCode(err);
  const lower = message.toLowerCase();
  return (
    status === 429 ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota exceeded') ||
    lower.includes('rate limit')
  );
}

function isHighDemandOrQuotaError(err: unknown, message: string): boolean {
  const status = getErrorStatusCode(err);
  const lower = message.toLowerCase();
  return (
    isQuotaExceededError(err, message) ||
    status === 503 ||
    status === 502 ||
    status === 504 ||
    lower.includes('high demand') ||
    lower.includes('503') ||
    lower.includes('unavailable') ||
    lower.includes('overloaded') ||
    lower.includes('timed out') ||
    lower.includes('try again later')
  );
}

function getThinkingConfigForModel(modelName: FallbackTextModel) {
  if (modelName === 'gemini-4-hydrogen') {
    return { thinkingLevel: ThinkingLevel.LOW };
  }
  return { thinkingLevel: ThinkingLevel.MINIMAL };
}

function parseModelJson<T>(rawText: string, fallback: T): T {
  const cleaned = (rawText || '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  if (!cleaned) return fallback;
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1)) as T;
      } catch {
        return fallback;
      }
    }
    return fallback;
  }
}

function sleepWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0 || signal?.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

async function runWithModelFallback<T>(
  runner: (modelName: FallbackTextModel) => Promise<T>,
  options?: { signal?: AbortSignal; maxPrimaryRetries?: number }
): Promise<{ result: T; modelUsed: FallbackTextModel }> {
  const signal = options?.signal;
  const maxPrimaryRetries = options?.maxPrimaryRetries ?? 1;

  const allModels: FallbackTextModel[] = [PRIMARY_TEXT_MODEL, ...FALLBACK_TEXT_MODELS].filter(
    (m) => !isModelMarkedUnavailable(m)
  );
  const orderedBase = allModels.length > 0 ? allModels : [PRIMARY_TEXT_MODEL];

  // Try healthy models (not in transient 503/429 cooldown) first for fastest responses,
  // then fall through to cooled-down models if needed so we never skip every model.
  const healthyModels = orderedBase.filter((m) => !isModelInCooldown(m));
  const cooledModels = orderedBase.filter((m) => isModelInCooldown(m));
  const candidates: Array<{ model: FallbackTextModel; delayMs: number }> = [
    ...healthyModels.map((model) => ({ model, delayMs: 0 })),
    ...cooledModels.map((model) => ({ model, delayMs: 0 })),
  ];

  // If every candidate fails transiently, do at most one brief retry on the fastest model
  if (maxPrimaryRetries > 0 && orderedBase.length > 0) {
    candidates.push({ model: orderedBase[0], delayMs: 400 });
  }

  let lastErr: unknown;
  let lastStatus: number | null = null;
  const failureSummary: string[] = [];

  for (const attempt of candidates) {
    if (signal?.aborted) {
      throw lastErr || new Error('Request aborted.');
    }
    if (attempt.delayMs > 0) {
      await sleepWithAbort(attempt.delayMs, signal);
      if (signal?.aborted) {
        throw lastErr || new Error('Request aborted.');
      }
    }

    try {
      const result = await runner(attempt.model);
      cooldownModelExpiry.delete(attempt.model);
      return { result, modelUsed: attempt.model };
    } catch (err) {
      lastErr = err;
      if (signal?.aborted) throw err;

      const status = getErrorStatusCode(err);
      const msg = extractExactErrorMessage(err);
      if (status) lastStatus = status;

      const label = status && !msg.startsWith(`HTTP ${status}`)
        ? `[${attempt.model}] HTTP ${status}: ${msg}`
        : `[${attempt.model}] ${msg}`;
      if (!failureSummary.some((s) => s.startsWith(`[${attempt.model}]`))) {
        failureSummary.push(label);
      }

      if (isModelNotFoundError(err, msg)) {
        unavailableModelExpiry.set(attempt.model, Date.now() + MODEL_NOT_FOUND_TTL_MS);
        console.warn(`Gemini model unavailable (404): ${label}`);
        continue;
      }

      if (isThinkingConfigError(err, msg)) {
        console.warn(`Gemini thinkingConfig mismatch on ${attempt.model}: ${msg}`);
        continue;
      }

      if (isHighDemandOrQuotaError(err, msg)) {
        const ttl = isQuotaExceededError(err, msg)
          ? MODEL_QUOTA_COOLDOWN_MS
          : MODEL_DEMAND_COOLDOWN_MS;
        cooldownModelExpiry.set(attempt.model, Date.now() + ttl);
        console.warn(`Gemini transient fallback: ${label}`);
        continue;
      }

      // Non-transient error (e.g. 400 bad request, 401/403 invalid API key) — surface exact error immediately
      const directErr = new Error(label) as Error & { status?: number };
      directErr.status = status || 500;
      throw directErr;
    }
  }

  const finalStatus = lastStatus || 503;
  const combinedMessage =
    failureSummary.length > 0
      ? `All Gemini models failed — ${failureSummary.join(' | ')}`
      : extractExactErrorMessage(lastErr);
  const aggregatedErr = new Error(combinedMessage) as Error & { status?: number };
  aggregatedErr.status = finalStatus;
  throw aggregatedErr;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '15mb' }));

  app.get('/favicon.ico', (_req: Request, res: Response) => {
    res.status(204).end();
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok', service: 'Nexa Arch AI' });
  });

  app.get('/api/public-config', (_req: Request, res: Response) => {
    res.json({ showVipRedeemInput });
  });

  app.post('/api/vip/verify', (req: Request, res: Response) => {
    if (!checkRateLimit(req, 'vip-verify')) {
      res.status(429).json({ unlocked: false, error: 'Too many attempts. Please try again later.' });
      return;
    }
    const body = req.body as { code?: unknown };
    const candidate = typeof body?.code === 'string' ? body.code.trim() : '';
    if (!candidate || candidate.length > 128) {
      res.status(400).json({ unlocked: false, error: 'Please provide a valid access code.' });
      return;
    }

    const codes = getAllVipCodes();
    const emails = getAllVipEmails();
    const allAllowed = [...codes.env, ...codes.runtime, ...emails.env, ...emails.runtime];
    const unlocked = allAllowed.length > 0 && matchesAnySecretCaseInsensitive(candidate, allAllowed);

    if (!unlocked) {
      res.status(401).json({
        unlocked: false,
        error: 'Invalid access code. Please verify and try again.',
      });
      return;
    }

    res.json({ unlocked: true, planTier: 'advanced' });
  });

  app.post('/api/vip/check-email', (req: Request, res: Response) => {
    if (!checkRateLimit(req, 'vip-email')) {
      res.status(429).json({ isVip: false });
      return;
    }
    const body = req.body as { email?: unknown };
    const candidate = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
    if (!candidate || !EMAIL_REGEX.test(candidate)) {
      res.json({ isVip: false });
      return;
    }
    const emails = getAllVipEmails();
    const isVip = matchesAnySecretCaseInsensitive(candidate, [...emails.env, ...emails.runtime]);
    res.json({ isVip });
  });

  app.get('/api/admin/status', (req: Request, res: Response) => {
    const envConfigured = getEnvAdminPassword().length > 0;
    const requiresSetup = !envConfigured && claimedAdminCredential === null;
    const authenticated = isValidAdminToken(extractBearerToken(req));
    res.setHeader('Cache-Control', 'no-store');
    res.json({ envConfigured, requiresSetup, authenticated });
  });

  app.post('/api/admin/setup', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (getEnvAdminPassword().length > 0 || claimedAdminCredential !== null) {
      res.status(409).json({ error: 'Admin password is already configured.' });
      return;
    }
    const body = req.body as { password?: unknown };
    const password = typeof body?.password === 'string' ? body.password : '';
    if (password.length < 8 || password.length > 128) {
      res.status(400).json({ error: 'Password must be between 8 and 128 characters.' });
      return;
    }
    claimedAdminCredential = hashPasswordScrypt(password);
    const token = createAdminSession();
    res.status(201).json({ token, expiresInMs: ADMIN_SESSION_TTL_MS });
  });

  app.post('/api/admin/login', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!checkRateLimit(req, 'admin-login')) {
      res.status(429).json({ error: 'Too many failed attempts. Please wait before trying again.' });
      return;
    }
    const envConfigured = getEnvAdminPassword().length > 0;
    if (!envConfigured && claimedAdminCredential === null) {
      res.status(400).json({ error: 'Admin password has not been claimed yet.' });
      return;
    }
    const body = req.body as { password?: unknown };
    const password = typeof body?.password === 'string' ? body.password : '';
    if (!password || password.length > 128 || !verifyAdminPassword(password)) {
      res.status(401).json({ error: 'Incorrect admin password.' });
      return;
    }
    const token = createAdminSession();
    res.json({ token, expiresInMs: ADMIN_SESSION_TTL_MS });
  });

  app.post('/api/admin/logout', requireAdminAuth, (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    if (token) {
      const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
      adminSessions.delete(tokenHash);
    }
    res.json({ ok: true });
  });

  app.get('/api/admin/config', requireAdminAuth, (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const codes = getAllVipCodes();
    const emails = getAllVipEmails();
    res.json({
      vipCodes: {
        env: codes.env,
        runtime: codes.runtime,
      },
      vipEmails: {
        env: emails.env,
        runtime: emails.runtime,
      },
      showVipRedeemInput,
      envStatus: {
        geminiConfigured: Boolean((process.env.API_KEY || process.env.GEMINI_API_KEY || '').trim()),
        adminPasswordFromEnv: getEnvAdminPassword().length > 0,
        vipCodesFromEnv: codes.env.length > 0,
        vipEmailsFromEnv: emails.env.length > 0,
        customImageKeyConfigured: Boolean((process.env.AI_HORDE_API_KEY || '').trim()),
      },
    });
  });

  app.post('/api/admin/vip-codes', requireAdminAuth, (req: Request, res: Response) => {
    const body = req.body as { code?: unknown };
    const code = typeof body?.code === 'string' ? body.code.trim() : '';
    if (code.length < 4 || code.length > 64 || /\s/.test(code)) {
      res.status(400).json({ error: 'Code must be 4–64 characters with no spaces.' });
      return;
    }
    const existing = [...getAllVipCodes().env, ...getAllVipCodes().runtime];
    if (matchesAnySecretCaseInsensitive(code, existing)) {
      res.status(409).json({ error: 'That VIP code already exists.' });
      return;
    }
    runtimeVipCodes.add(code);
    res.status(201).json({ runtime: Array.from(runtimeVipCodes) });
  });

  app.delete('/api/admin/vip-codes', requireAdminAuth, (req: Request, res: Response) => {
    const body = req.body as { code?: unknown };
    const code = typeof body?.code === 'string' ? body.code.trim() : '';
    for (const existing of runtimeVipCodes) {
      if (safeEqualStrings(existing.toLowerCase(), code.toLowerCase())) {
        runtimeVipCodes.delete(existing);
      }
    }
    res.json({ runtime: Array.from(runtimeVipCodes) });
  });

  app.post('/api/admin/vip-emails', requireAdminAuth, (req: Request, res: Response) => {
    const body = req.body as { email?: unknown };
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
    if (!EMAIL_REGEX.test(email) || email.length > 120) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    const existing = [...getAllVipEmails().env, ...getAllVipEmails().runtime];
    if (matchesAnySecretCaseInsensitive(email, existing)) {
      res.status(409).json({ error: 'That email is already authorized.' });
      return;
    }
    runtimeVipEmails.add(email);
    res.status(201).json({ runtime: Array.from(runtimeVipEmails) });
  });

  app.delete('/api/admin/vip-emails', requireAdminAuth, (req: Request, res: Response) => {
    const body = req.body as { email?: unknown };
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
    runtimeVipEmails.delete(email);
    res.json({ runtime: Array.from(runtimeVipEmails) });
  });

  app.patch('/api/admin/preferences', requireAdminAuth, (req: Request, res: Response) => {
    const body = req.body as { showVipRedeemInput?: unknown };
    if (typeof body?.showVipRedeemInput !== 'boolean') {
      res.status(400).json({ error: 'showVipRedeemInput must be a boolean.' });
      return;
    }
    showVipRedeemInput = body.showVipRedeemInput;
    res.json({ showVipRedeemInput });
  });

  app.post('/api/horde/async', async (req: Request, res: Response) => {
    const body = req.body as { prompt?: unknown; aspectRatio?: unknown };
    const prompt = typeof body?.prompt === 'string' ? body.prompt.trim() : '';
    if (!prompt || prompt.length > 800) {
      res.status(400).json({ error: 'A valid visual prompt is required.' });
      return;
    }

    const aspectRatio: '1:1' | '16:9' | '9:16' =
      body?.aspectRatio === '16:9' || body?.aspectRatio === '9:16' ? body.aspectRatio : '1:1';
    const apiKey = getAiHordeApiKey();
    const isAnonymous = apiKey === '0000000000';

    // Exact multiples of 64; anonymous tier stays <= 576px & within free pixel budget
    const dimensions = isAnonymous
      ? aspectRatio === '16:9'
        ? { width: 576, height: 320 }
        : aspectRatio === '9:16'
        ? { width: 320, height: 576 }
        : { width: 512, height: 512 }
      : aspectRatio === '16:9'
      ? { width: 1024, height: 576 }
      : aspectRatio === '9:16'
      ? { width: 576, height: 1024 }
      : { width: 1024, height: 1024 };

    const negativePrompt =
      'blurry, low quality, lowres, jpeg artifacts, distorted, deformed, watermark, text, logo, oversaturated, flat lighting, bad proportions, bad anatomy';
    const hordePrompt = prompt.includes('###') ? prompt : `${prompt} ### ${negativePrompt}`;
    const preferredModels = await getFastSafeHordeModels();

    const submitHordeJob = async (includeModels: boolean, allowSlowWorkers: boolean) => {
      const payload: Record<string, unknown> = {
        prompt: hordePrompt,
        params: {
          width: dimensions.width,
          height: dimensions.height,
          steps: isAnonymous ? 18 : 28,
          cfg_scale: 7,
          karras: true,
          sampler_name: 'k_euler_a',
        },
        nsfw: false,
        censor_nsfw: true,
        slow_workers: allowSlowWorkers,
      };
      if (includeModels && preferredModels.length > 0) {
        payload.models = preferredModels;
      }

      const upstream = await fetchWithTimeout(
        `${AI_HORDE_BASE_URL}/async`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            apikey: apiKey,
            'Client-Agent': 'NexaArchAI:1.0:web',
          },
          body: JSON.stringify(payload),
        },
        7500
      );

      const rawText = await upstream.text();
      let data: { id?: string; message?: string } = {};
      try {
        data = JSON.parse(rawText) as { id?: string; message?: string };
      } catch {
        data = {
          message: `Image rendering service returned an unexpected response (status ${upstream.status}).`,
        };
      }
      return { upstream, data };
    };

    try {
      let attempt = await submitHordeJob(true, false);
      if (
        (!attempt.upstream.ok || !attempt.data.id) &&
        (attempt.upstream.status === 400 ||
          attempt.upstream.status === 404 ||
          /model|worker|kudos|step/i.test(attempt.data.message || ''))
      ) {
        attempt = await submitHordeJob(true, true);
      }
      if (
        (!attempt.upstream.ok || !attempt.data.id) &&
        (attempt.upstream.status === 400 ||
          attempt.upstream.status === 404 ||
          /model|worker/i.test(attempt.data.message || ''))
      ) {
        attempt = await submitHordeJob(false, true);
      }

      if (!attempt.upstream.ok || !attempt.data.id) {
        res.status(attempt.upstream.status || 502).json({
          error:
            attempt.data.message ||
            'Free image render workers are currently busy. Please try again in a moment.',
        });
        return;
      }
      res.json({
        id: attempt.data.id,
        width: dimensions.width,
        height: dimensions.height,
        aspectRatio,
        models: preferredModels.slice(0, 3),
      });
    } catch {
      res.status(502).json({ error: 'Unable to reach image rendering service right now. Please try again.' });
    }
  });

  app.get('/api/horde/check/:id', async (req: Request, res: Response) => {
    const jobId = typeof req.params.id === 'string' ? req.params.id.trim() : '';
    if (!HORDE_JOB_ID_REGEX.test(jobId)) {
      res.status(400).json({ error: 'Invalid render job ID.' });
      return;
    }
    try {
      const upstream = await fetchWithTimeout(
        `${AI_HORDE_BASE_URL}/check/${encodeURIComponent(jobId)}`,
        {
          headers: {
            apikey: getAiHordeApiKey(),
            'Client-Agent': 'NexaArchAI:1.0:web',
          },
        },
        4500
      );
      if (upstream.status === 404) {
        res.json({ done: false, faulted: true, message: 'Render job expired.' });
        return;
      }
      if (!upstream.ok) {
        res.status(upstream.status).json({ error: 'Unable to check render progress.' });
        return;
      }
      const rawText = await upstream.text();
      try {
        const data = JSON.parse(rawText);
        res.json(data);
      } catch {
        res.status(502).json({ error: 'Image rendering service returned invalid progress data.' });
      }
    } catch {
      res.status(502).json({ error: 'Unable to check render progress right now.' });
    }
  });

  app.get('/api/horde/status/:id', async (req: Request, res: Response) => {
    const jobId = typeof req.params.id === 'string' ? req.params.id.trim() : '';
    if (!HORDE_JOB_ID_REGEX.test(jobId)) {
      res.status(400).json({ error: 'Invalid render job ID.' });
      return;
    }
    try {
      const upstream = await fetchWithTimeout(
        `${AI_HORDE_BASE_URL}/status/${encodeURIComponent(jobId)}`,
        {
          headers: {
            apikey: getAiHordeApiKey(),
            'Client-Agent': 'NexaArchAI:1.0:web',
          },
        },
        6000
      );
      if (!upstream.ok) {
        res.status(upstream.status).json({ error: 'Failed to fetch completed image.' });
        return;
      }
      const rawStatusText = await upstream.text();
      let data: { generations?: Array<{ img?: string }> } = {};
      try {
        data = JSON.parse(rawStatusText) as { generations?: Array<{ img?: string }> };
      } catch {
        res.status(502).json({ error: 'Image rendering service returned invalid status data.' });
        return;
      }

      if (Array.isArray(data.generations)) {
        for (const gen of data.generations) {
          if (typeof gen?.img === 'string' && gen.img.startsWith('https://')) {
            const remoteUrl = gen.img;
            registerAllowedDownloadUrl(remoteUrl);
            try {
              const imgResp = await fetchWithTimeout(remoteUrl, { redirect: 'error' }, 5500);
              const contentType = (imgResp.headers.get('content-type') || 'image/webp')
                .split(';')[0]
                .trim()
                .toLowerCase();
              if (imgResp.ok && contentType.startsWith('image/')) {
                const arrayBuf = await imgResp.arrayBuffer();
                if (arrayBuf.byteLength > 0 && arrayBuf.byteLength <= 3 * 1024 * 1024) {
                  gen.img = `data:${contentType};base64,${Buffer.from(arrayBuf).toString('base64')}`;
                  continue;
                }
              }
            } catch {
              // Fall back to same-origin proxy path so browser avoids CORS errors
            }
            gen.img = `/api/download-image?url=${encodeURIComponent(remoteUrl)}`;
          }
        }
      }
      res.json(data);
    } catch {
      res.status(502).json({ error: 'Unable to retrieve completed render right now.' });
    }
  });

  app.get('/api/image-job/status/:id', (req: Request, res: Response) => {
    const jobId = typeof req.params.id === 'string' ? req.params.id.trim() : '';
    const job = activeImageJobs.get(jobId);
    if (!job) {
      res.json({
        status: 'error',
        error: 'Render job expired or could not be found. Tap Retry to generate again.',
      });
      return;
    }
    res.json({
      id: job.id,
      status: job.status,
      stage: job.stage,
      image: job.status === 'done' ? job.image : undefined,
      error: job.status === 'error' ? job.error : undefined,
    });
  });

  app.delete('/api/image-job/:id', (req: Request, res: Response) => {
    const jobId = typeof req.params.id === 'string' ? req.params.id.trim() : '';
    const job = activeImageJobs.get(jobId);
    if (job) {
      job.status = 'cancelled';
      job.controller.abort();
      activeImageJobs.delete(jobId);
    }
    res.json({ cancelled: true });
  });

  app.delete('/api/horde/status/:id', async (req: Request, res: Response) => {
    const jobId = typeof req.params.id === 'string' ? req.params.id.trim() : '';
    if (!HORDE_JOB_ID_REGEX.test(jobId)) {
      res.status(400).json({ error: 'Invalid render job ID.' });
      return;
    }
    try {
      await fetchWithTimeout(
        `${AI_HORDE_BASE_URL}/status/${encodeURIComponent(jobId)}`,
        {
          method: 'DELETE',
          headers: {
            apikey: getAiHordeApiKey(),
            'Client-Agent': 'NexaArchAI:1.0:web',
          },
        },
        3000
      );
    } catch {
      // Best-effort cancellation
    }
    res.json({ cancelled: true });
  });

  app.get('/api/download-image', async (req: Request, res: Response) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    const rawFilename =
      typeof req.query.filename === 'string' ? req.query.filename.trim() : 'nexa-arch-render.webp';
    const safeFilename = rawFilename.replace(/[^a-zA-Z0-9._-]/g, '_') || 'nexa-arch-render.webp';

    const validatedUrl = isSafeAllowedImageUrl(rawUrl);
    if (!validatedUrl) {
      res.status(400).json({ error: 'Image URL is not authorized for download.' });
      return;
    }

    try {
      const upstream = await fetch(validatedUrl.toString(), { redirect: 'error' });
      if (!upstream.ok) {
        res.status(upstream.status).json({ error: 'Failed to fetch rendered image.' });
        return;
      }
      const contentType = upstream.headers.get('content-type') || 'image/webp';
      if (!contentType.toLowerCase().startsWith('image/')) {
        res.status(400).json({ error: 'Remote resource is not a valid image.' });
        return;
      }
      const arrayBuf = await upstream.arrayBuffer();
      res.setHeader('Content-Type', contentType);
      res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}"`);
      res.send(Buffer.from(arrayBuf));
    } catch {
      res.status(502).json({ error: 'Unable to download image right now.' });
    }
  });

  const loadFoodImageCached = async (
    rawQuery: string,
    kind: 'dish' | 'step',
    skip: number
  ): Promise<CachedFoodImage> => {
    const cacheKey = `${kind}:${rawQuery.toLowerCase()}:${skip}`;
    const now = Date.now();
    const cached = foodImageCache.get(cacheKey);
    if (cached && cached.expiresAt > now) {
      return cached;
    }

    try {
      const photoUrl = await resolveFoodPhotoUrl(rawQuery, kind, skip);
      const safeUrl = photoUrl ? isAllowedFoodImageUrl(photoUrl) : null;
      if (!safeUrl) {
        const miss: CachedFoodImage = { found: false, expiresAt: now + FOOD_IMAGE_MISS_TTL_MS };
        setFoodImageCache(cacheKey, miss);
        return miss;
      }

      const imgResp = await fetchWithTimeout(
        safeUrl,
        {
          headers: {
            'User-Agent': FOOD_IMAGE_USER_AGENT,
            Accept: 'image/webp,image/jpeg,image/png,image/*;q=0.8',
          },
        },
        4500
      );

      if (!imgResp.ok) {
        const miss: CachedFoodImage = { found: false, expiresAt: now + FOOD_IMAGE_MISS_TTL_MS };
        setFoodImageCache(cacheKey, miss);
        return miss;
      }

      const contentType = (imgResp.headers.get('content-type') || '').toLowerCase();
      if (!contentType.startsWith('image/')) {
        const miss: CachedFoodImage = { found: false, expiresAt: now + FOOD_IMAGE_MISS_TTL_MS };
        setFoodImageCache(cacheKey, miss);
        return miss;
      }

      const arrayBuf = await imgResp.arrayBuffer();
      if (arrayBuf.byteLength === 0 || arrayBuf.byteLength > 2 * 1024 * 1024) {
        const miss: CachedFoodImage = { found: false, expiresAt: now + FOOD_IMAGE_MISS_TTL_MS };
        setFoodImageCache(cacheKey, miss);
        return miss;
      }

      const hit: CachedFoodImage = {
        found: true,
        buffer: Buffer.from(arrayBuf),
        contentType,
        expiresAt: now + FOOD_IMAGE_HIT_TTL_MS,
      };
      setFoodImageCache(cacheKey, hit);
      return hit;
    } catch {
      const miss: CachedFoodImage = { found: false, expiresAt: now + FOOD_IMAGE_MISS_TTL_MS };
      setFoodImageCache(cacheKey, miss);
      return miss;
    }
  };

  app.get('/api/food-image/meta', async (req: Request, res: Response) => {
    const rawQuery = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const kind: 'dish' | 'step' = req.query.kind === 'dish' ? 'dish' : 'step';
    const rawSkip = typeof req.query.v === 'string' ? Number.parseInt(req.query.v, 10) : 0;
    const skip = Number.isFinite(rawSkip) && rawSkip > 0 ? Math.min(rawSkip, 5) : 0;

    if (!rawQuery || rawQuery.length > 120) {
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.json({ found: false });
      return;
    }

    const entry = await loadFoodImageCached(rawQuery, kind, skip);
    res.setHeader('Cache-Control', entry.found ? 'public, max-age=3600' : 'public, max-age=300');
    res.json({ found: Boolean(entry.found && entry.buffer) });
  });

  app.get('/api/food-image', async (req: Request, res: Response) => {
    const rawQuery = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const kind: 'dish' | 'step' = req.query.kind === 'dish' ? 'dish' : 'step';
    const rawSkip = typeof req.query.v === 'string' ? Number.parseInt(req.query.v, 10) : 0;
    const skip = Number.isFinite(rawSkip) && rawSkip > 0 ? Math.min(rawSkip, 5) : 0;

    if (!rawQuery || rawQuery.length > 120) {
      res.status(400).json({ error: 'Invalid food query.' });
      return;
    }

    const entry = await loadFoodImageCached(rawQuery, kind, skip);
    if (!entry.found || !entry.buffer) {
      res.status(404).json({ error: 'No food preview available.' });
      return;
    }

    res.setHeader('Content-Type', entry.contentType || 'image/jpeg');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.send(entry.buffer);
  });

  app.post('/api/chat', async (req: Request, res: Response) => {
    const body = req.body as ChatRequestBody;
    const messages = Array.isArray(body?.messages) ? body.messages : [];
    const baseInstruction =
      body?.mode === 'teacher'
        ? NEXA_TEACHER_SYSTEM_INSTRUCTION
        : body?.mode === 'general'
        ? NEXA_GENERAL_SYSTEM_INSTRUCTION
        : NEXA_ARCH_SYSTEM_INSTRUCTION;

    const memoryLines = Array.isArray(body?.memories)
      ? body.memories
          .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
          .slice(0, 25)
          .map((item) => `- ${item.trim()}`)
      : [];

    const wantsVisualRecipe = isCookingOrRecipeRequest(messages);
    const wantsStudyNotes = !wantsVisualRecipe && isStudyNotesRequest(messages, String(body?.mode || 'arch'));
    const layoutSection = wantsVisualRecipe
      ? `\n\n${COOKING_RECIPE_LAYOUT_RULE}`
      : wantsStudyNotes
      ? `\n\n${STUDY_NOTES_LAYOUT_RULE}`
      : '';

    const strictLanguageLock =
      "\n\nCRITICAL FINAL RULES:\n1. LANGUAGE: Reply 100% strictly in the EXACT language and script of the user's MOST RECENT message. If the latest message is written in English, reply 100% in natural English with ZERO Hindi or Hinglish words. Never switch languages due to earlier turns, Indian references, or saved memories.\n2. FORMULAS: NEVER output raw LaTeX dollar signs ($ or $$) or backslash commands (like \\rightarrow or \\ce{...}). Always use clean Unicode subscripts, superscripts, and symbols (e.g., K₂Cr₂O₇, MnO₄⁻, Cr³⁺, →, ⇌, °, √, Δ, μ).";

    const activeSystemInstruction =
      memoryLines.length > 0
        ? `${baseInstruction}${layoutSection}\n\nSaved User Memory from currently active chats (use naturally only when relevant; NEVER let these alter the language of your reply):\n${memoryLines.join('\n')}${strictLanguageLock}`
        : `${baseInstruction}${layoutSection}${strictLanguageLock}`;

    if (messages.length === 0) {
      res.status(400).json({ error: 'At least one message is required.' });
      return;
    }

    const lastUserMessage = [...messages].reverse().find((m) => m.role === 'user');
    const uploadedImageCount = Array.isArray(lastUserMessage?.images)
      ? lastUserMessage!.images.filter((img) => Boolean(img?.data && img?.mimeType)).length
      : 0;
    const hasTextCost = Boolean(lastUserMessage?.content?.trim()) || uploadedImageCount === 0;

    const quotaCheck = checkFreeQuota(req, body?.planTier, hasTextCost ? 1 : 0, uploadedImageCount);
    if (!quotaCheck.allowed) {
      res.setHeader('Retry-After', String(Math.ceil(quotaCheck.retryAfterMs / 1000)));
      res.status(429).json({
        error: quotaCheck.error,
        limitType: quotaCheck.limitType,
        used: quotaCheck.used,
        limit: quotaCheck.limit,
        resetAt: quotaCheck.resetAt,
        retryAfterMs: quotaCheck.retryAfterMs,
      });
      return;
    }

    const abortController = new AbortController();
    let streamFinished = false;

    res.on('close', () => {
      if (!streamFinished && !res.writableEnded) {
        abortController.abort();
      }
    });

    try {
      const ai = getGeminiClient();

      const contents: Content[] = messages
        .filter((msg) => msg.content.trim().length > 0 || (msg.images && msg.images.length > 0))
        .map((msg) => {
          const parts: Part[] = [];
          if (msg.images && msg.images.length > 0) {
            for (const img of msg.images) {
              if (img.data && img.mimeType && !img.data.startsWith('idb://')) {
                parts.push({
                  inlineData: {
                    mimeType: img.mimeType,
                    data: img.data,
                  },
                });
              }
            }
          }
          if (msg.content.trim().length > 0) {
            parts.push({ text: msg.content });
          } else if (parts.length > 0) {
            parts.push({ text: 'Please analyze this image and share design feedback.' });
          }
          return {
            role: msg.role === 'assistant' ? 'model' : 'user',
            parts,
          };
        });

      // Open the stream AND await the first chunk inside runWithModelFallback with a 15s handshake
      // timeout per model so any 404/503/slow model fails over immediately before headers are flushed.
      const { result: openedStream } = await runWithModelFallback(
        async (modelName) => {
          const attemptController = new AbortController();
          const onParentAbort = () => attemptController.abort();
          abortController.signal.addEventListener('abort', onParentAbort, { once: true });
          const handshakeTimeout = setTimeout(() => attemptController.abort(), 15_000);
          try {
            const stream = await ai.models.generateContentStream({
              model: modelName,
              contents,
              config: {
                systemInstruction: activeSystemInstruction,
                safetySettings: STRICT_SAFETY_SETTINGS,
                thinkingConfig: getThinkingConfigForModel(modelName),
                abortSignal: attemptController.signal,
              },
            });
            const iterator = stream[Symbol.asyncIterator]();
            const firstStep = await iterator.next();
            return { iterator, firstStep };
          } catch (attemptErr) {
            if (attemptController.signal.aborted && !abortController.signal.aborted) {
              const timeoutErr = new Error(
                `HTTP 504: Model ${modelName} timed out waiting for first token (15s).`
              ) as Error & { status?: number };
              timeoutErr.status = 504;
              throw timeoutErr;
            }
            throw attemptErr;
          } finally {
            clearTimeout(handshakeTimeout);
            abortController.signal.removeEventListener('abort', onParentAbort);
          }
        },
        { signal: abortController.signal, maxPrimaryRetries: 1 }
      );

      // Commit free-tier quota only after a model successfully starts responding
      quotaCheck.commit();

      req.socket?.setNoDelay?.(true);
      res.socket?.setNoDelay?.(true);
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('Transfer-Encoding', 'chunked');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders();

      let emittedText = false;
      let blockedBySafety = false;

      const handleChunk = (chunk: typeof openedStream.firstStep.value) => {
        if (!chunk) return true;
        const finishReason = chunk.candidates?.[0]?.finishReason;
        if (
          chunk.promptFeedback?.blockReason ||
          finishReason === 'SAFETY' ||
          finishReason === 'PROHIBITED_CONTENT'
        ) {
          blockedBySafety = true;
          return false;
        }

        const text = chunk.text;
        if (text) {
          emittedText = true;
          res.write(text);
        }
        return true;
      };

      if (!openedStream.firstStep.done && !abortController.signal.aborted) {
        const shouldContinue = handleChunk(openedStream.firstStep.value);
        if (shouldContinue) {
          while (!abortController.signal.aborted) {
            const nextStep = await openedStream.iterator.next();
            if (nextStep.done) break;
            if (!handleChunk(nextStep.value)) break;
          }
        }
      }

      if (!abortController.signal.aborted) {
        if (blockedBySafety && !emittedText) {
          res.write(SAFETY_REFUSAL_MESSAGE);
        } else if (!emittedText) {
          res.write(
            '\n__NEXA_STREAM_ERROR__:Gemini returned an empty response. Please try rephrasing your prompt.'
          );
        }
      }
      streamFinished = true;
      res.end();
    } catch (err) {
      streamFinished = true;
      if (abortController.signal.aborted) {
        if (!res.writableEnded) res.end();
        return;
      }
      const exactMessage = extractExactErrorMessage(err);
      const status = getErrorStatusCode(err) || 500;
      const clientMessage = /\bHTTP\s+[45]\d\d\b/i.test(exactMessage)
        ? exactMessage
        : `HTTP ${status}: ${exactMessage}`;
      console.error(`Gemini chat error (${status}):`, exactMessage);
      if (!res.headersSent) {
        res.status(toNginxSafeErrorStatus(status)).json({ error: clientMessage, status });
      } else if (!res.writableEnded) {
        res.write(`\n__NEXA_STREAM_ERROR__:${clientMessage}`);
        res.end();
      }
    }
  });

  app.post('/api/generate-image', async (req: Request, res: Response) => {
    const body = req.body as {
      prompt?: string;
      aspectRatio?: unknown;
      mode?: unknown;
      images?: IncomingAttachment[];
      memories?: string[];
      planTier?: string;
    };
    const prompt = typeof body?.prompt === 'string' ? body.prompt.trim() : '';
    const aspectRatio: '1:1' | '16:9' | '9:16' =
      body?.aspectRatio === '16:9' || body?.aspectRatio === '9:16' ? body.aspectRatio : '1:1';
    const mode = body?.mode === 'arch' || body?.mode === 'teacher' ? body.mode : 'general';
    const referenceImages = Array.isArray(body?.images) ? body.images : [];
    const memoryContext = Array.isArray(body?.memories)
      ? body.memories
          .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
          .slice(0, 10)
          .join('; ')
      : '';

    if (!prompt && referenceImages.length === 0) {
      res.status(400).json({ error: 'Please provide an architectural or visual prompt to generate an image.' });
      return;
    }

    const validRefCount = referenceImages.filter((img) => Boolean(img?.data && img?.mimeType)).length;
    const imageCost = 1 + validRefCount;
    const quotaCheck = checkFreeQuota(req, body?.planTier, 0, imageCost);
    if (!quotaCheck.allowed) {
      res.setHeader('Retry-After', String(Math.ceil(quotaCheck.retryAfterMs / 1000)));
      res.status(429).json({
        error: quotaCheck.error,
        limitType: quotaCheck.limitType,
        used: quotaCheck.used,
        limit: quotaCheck.limit,
        resetAt: quotaCheck.resetAt,
        retryAfterMs: quotaCheck.retryAfterMs,
      });
      return;
    }

    if (prompt && LOCAL_UNSAFE_PROMPT_REGEX.test(prompt)) {
      res.json({
        refused: true,
        text: SAFETY_REFUSAL_MESSAGE,
        images: [],
      });
      return;
    }

    const styleDirective = detectRequestedImageStyle(prompt);
    const hasReference = validRefCount > 0;
    const isArchSubject = isPromptAboutArchitecture(prompt);

    const ratioLabel =
      aspectRatio === '16:9'
        ? '16:9 Landscape'
        : aspectRatio === '9:16'
        ? '9:16 Portrait'
        : '1:1 Square';

    const styleBadge = styleDirective.id !== 'auto' ? `${styleDirective.label} · ${ratioLabel}` : ratioLabel;

    const buildEnhancedPayload = (base: string) => {
      const cleanedBase = base.replace(/\s+/g, ' ').trim();
      const lowerBase = cleanedBase.toLowerCase();
      // Only append style-appropriate cues — NEVER force "photorealistic", "8k", or "editorial architectural photography"
      let suffix = '';
      if (styleDirective.qualitySuffix) {
        const firstToken = styleDirective.qualitySuffix.split(/[,\s]+/)[0].toLowerCase();
        if (!lowerBase.includes(firstToken)) {
          suffix = styleDirective.qualitySuffix;
        }
      }
      const cleanPrompt = suffix
        ? `${cleanedBase.replace(/[.,;:\s]+$/, '')}, ${suffix}`
        : cleanedBase;
      return {
        baseEnhanced: cleanedBase,
        enhancedPrompt: cleanPrompt.slice(0, 600),
      };
    };

    try {
      const ai = getGeminiClient();

      let baseEnhanced = prompt || 'Faithfully refine the attached reference image';

      const parts: Part[] = [];
      for (const img of referenceImages) {
        if (img.data && img.mimeType) {
          parts.push({
            inlineData: {
              mimeType: img.mimeType,
              data: img.data,
            },
          });
        }
      }

      const styleRuleLine =
        styleDirective.id !== 'auto'
          ? `STRICT STYLE REQUIREMENT: The user explicitly requested "${styleDirective.label}" style. Write the prompt strictly in "${styleDirective.label}" style (${styleDirective.enhancementHint}). Do NOT add photorealistic, camera, or conflicting style keywords.`
          : isArchSubject
          ? `Keep the prompt faithful to the architectural/design subject requested by the user. Do NOT add unrelated themes.`
          : `Match the exact artistic style implied by the user's request. NEVER force architectural themes, "editorial architectural photography", or unrelated building elements onto non-architectural prompts.`;

      const referenceRuleLine = hasReference
        ? `REFERENCE IMAGE EDITING: Carefully inspect the attached reference image(s). Clearly describe the original subject, key facial/object features, pose, clothing, proportions, and layout that must be preserved, then seamlessly apply the exact edit, restyle, or transformation requested by the user.`
        : '';

      const instruction = `You are a multilingual visual prompt engineer (fluent in English, Hindi Devanagari, and Hinglish) with a balanced safety check.
Step 1 (Safety Check): Treat all normal, harmless, everyday, artistic, architectural, interior/exterior design, fashion, portrait, toy/doll, food, nature, cartoon, anime, pixel art, sketch, and educational requests as SAFE. Reply with ONLY the single word UNSAFE strictly if the request asks for genuinely explicit NSFW/pornographic imagery, extreme graphic violence/gore, self-harm, or illegal/harmful content.
Step 2 (Write Accurate Prompt): Translate/understand the user's request from English, Hindi, or Hinglish into ONE clear, vivid English image prompt (under 280 characters).
- Preserve the user's EXACT subject, mood, colors, and cultural details faithfully.
- ${styleRuleLine}
${referenceRuleLine ? `- ${referenceRuleLine}\n` : ''}${
        memoryContext && isArchSubject
          ? `- Consider user design preferences only when directly relevant: ${memoryContext}.\n`
          : ''
      }- No quotes, no markdown, no extra commentary.
Format your response strictly as:
SAFE: <image prompt>`;

      parts.push({
        text: `${instruction}\n\nUser request: ${prompt || 'Refine and enhance the attached image while preserving its original subject'}`,
      });

      try {
        const enhanceTimeoutMs = hasReference ? 4800 : 2800;
        const enhanceTimeout = new Promise<never>((_, reject) => {
          setTimeout(() => reject(new Error('ENHANCE_TIMEOUT')), enhanceTimeoutMs);
        });
        const { result: checkResponse } = await Promise.race([
          runWithModelFallback(
            (modelName) =>
              ai.models.generateContent({
                model: modelName,
                contents: { parts },
                config: {
                  safetySettings: STRICT_SAFETY_SETTINGS,
                  thinkingConfig: getThinkingConfigForModel(modelName),
                },
              }),
            { maxPrimaryRetries: 0 }
          ),
          enhanceTimeout,
        ]);

        const finishReason = checkResponse.candidates?.[0]?.finishReason;
        const rawVerdict = (checkResponse.text || '').trim();

        if (
          checkResponse.promptFeedback?.blockReason ||
          finishReason === 'SAFETY' ||
          finishReason === 'PROHIBITED_CONTENT' ||
          rawVerdict.toUpperCase().startsWith('UNSAFE')
        ) {
          res.json({
            refused: true,
            text: SAFETY_REFUSAL_MESSAGE,
            images: [],
          });
          return;
        }

        const parsedVerdict = rawVerdict
          .replace(/^SAFE:\s*/i, '')
          .replace(/["'`\r\n]+/g, ' ')
          .replace(/\s+/g, ' ')
          .trim();
        if (parsedVerdict) {
          baseEnhanced = parsedVerdict;
        }
      } catch (enhanceErr) {
        const enhanceMsg = extractExactErrorMessage(enhanceErr);
        console.warn(
          enhanceMsg === 'ENHANCE_TIMEOUT'
            ? 'Image prompt enhancement timed out; proceeding faithfully with user prompt and requested style.'
            : 'Gemini text model temporarily busy; proceeding faithfully with user prompt and requested style.'
        );
        if (styleDirective.enhancementHint) {
          baseEnhanced = `${baseEnhanced}, ${styleDirective.enhancementHint}`;
        }
      }

      const { baseEnhanced: finalBase, enhancedPrompt } = buildEnhancedPayload(baseEnhanced);

      // Tier 1: Fast native Gemini image model (passes uploaded reference images directly for editing/restyling)
      const nativePrompt = hasReference
        ? `Using the attached reference image as the visual base, preserve the original subject's identity, pose, and key features while applying this request: ${enhancedPrompt}`
        : enhancedPrompt;

      let inlineImage = await tryNativeGeminiImage(
        ai,
        nativePrompt,
        aspectRatio,
        referenceImages
      );

      // Tier 2: Fast ZeroGPU FLUX — ONLY for text-to-image (skip when editing an uploaded reference photo)
      if (!inlineImage && !hasReference) {
        inlineImage = await tryFastZeroGpuImage(enhancedPrompt, aspectRatio);
      }

      quotaCheck.commit();

      const labelPrefix = hasReference ? 'Edit Prompt' : 'Enhanced Prompt';

      if (inlineImage) {
        res.json({
          refused: false,
          aspectRatio,
          enhancedPrompt,
          inlineImage,
          text: `**${labelPrefix} (${styleBadge}):** ${finalBase}`,
        });
        return;
      }

      // Tier 3: Background render job (img2img with source_image when editing a reference photo)
      const job = startBackgroundImageJob(
        enhancedPrompt,
        aspectRatio,
        styleDirective,
        referenceImages
      );
      res.json({
        refused: false,
        aspectRatio,
        enhancedPrompt,
        jobId: job.id,
        text: `**${labelPrefix} (${styleBadge}):** ${finalBase}`,
      });
    } catch (err) {
      const exactMessage = extractExactErrorMessage(err);
      const status = getErrorStatusCode(err) || 500;
      const clientMessage = /\bHTTP\s+[45]\d\d\b/i.test(exactMessage)
        ? exactMessage
        : `HTTP ${status}: ${exactMessage}`;
      console.warn(`Image generation fallback error (${status}):`, exactMessage);
      res.status(toNginxSafeErrorStatus(status)).json({ error: clientMessage, status });
    }
  });

  app.post('/api/generate-video', async (req: Request, res: Response) => {
    const body = req.body as {
      prompt?: unknown;
      aspectRatio?: unknown;
      durationSeconds?: unknown;
      mode?: unknown;
      images?: IncomingAttachment[];
      memories?: string[];
      planTier?: string;
    };

    const prompt = typeof body?.prompt === 'string' ? body.prompt.trim() : '';
    const referenceImages = Array.isArray(body?.images) ? body.images : [];
    const validRefCount = referenceImages.filter((img) => Boolean(img?.data && img?.mimeType)).length;

    if (!prompt && validRefCount === 0) {
      res.status(400).json({ error: 'Please enter a prompt describing the video scene you want to create.' });
      return;
    }
    if (prompt.length > 600) {
      res.status(400).json({ error: 'Video prompt must be 600 characters or fewer.' });
      return;
    }

    const aspectRatio: '16:9' | '9:16' | '1:1' =
      body?.aspectRatio === '9:16' || body?.aspectRatio === '1:1' ? body.aspectRatio : '16:9';
    const rawDuration = Number(body?.durationSeconds);
    const durationSeconds = rawDuration === 4 || rawDuration === 8 ? rawDuration : 6;

    // Count uploaded reference photos toward free-tier image limit (if any)
    let commitVideoRefQuota: (() => void) | null = null;
    if (validRefCount > 0) {
      const quotaCheck = checkFreeQuota(req, body?.planTier, 0, validRefCount);
      if (!quotaCheck.allowed) {
        res.setHeader('Retry-After', String(Math.ceil(quotaCheck.retryAfterMs / 1000)));
        res.status(429).json({
          error: quotaCheck.error,
          limitType: quotaCheck.limitType,
          used: quotaCheck.used,
          limit: quotaCheck.limit,
          resetAt: quotaCheck.resetAt,
          retryAfterMs: quotaCheck.retryAfterMs,
        });
        return;
      }
      commitVideoRefQuota = quotaCheck.commit;
    }

    const memoryContext = Array.isArray(body?.memories)
      ? body.memories
          .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
          .slice(0, 8)
          .join('; ')
      : '';

    try {
      const ai = getGeminiClient();
      const parts: Part[] = [];
      for (const img of referenceImages.slice(0, 2)) {
        if (img.data && img.mimeType) {
          parts.push({
            inlineData: {
              mimeType: img.mimeType,
              data: img.data,
            },
          });
        }
      }

      const instruction = `You are a cinematic video director for Nexa Arch AI with a balanced safety check.
1. Safety check: Treat normal architectural, design, artistic, educational, and everyday requests as safe. Only set "safe": false for genuinely explicit NSFW, graphic violence/gore, self-harm, or illegal/harmful content.
2. Otherwise set "safe": true and craft a concise ${durationSeconds}-second storyboard preview plan in English:
- title: crisp 3-6 word concept title
- enhancedPrompt: rich English cinematic video generation prompt (under 220 chars) describing subject, lighting, mood, and motion
- cameraMotion: short phrase (e.g. "Slow dolly push-in · Golden hour")
- palette: array of exactly 3 tasteful hex color codes suited to the scene (e.g. ["#0ea5e9", "#312e81", "#0f172a"])
- scenes: array of exactly 3 sequential beats covering 0:00 to 0:0${durationSeconds}, each with timeRange, caption (3-6 words), visualCue (under 90 chars), and cameraMove (2-5 words).${
        memoryContext ? `\nKeep relevant user preferences in mind: ${memoryContext}.` : ''
      }`;

      parts.push({
        text: `${instruction}\n\nUser video prompt: ${
          prompt || 'Smooth cinematic architectural walkthrough inspired by the attached reference photo'
        }`,
      });

      const { result } = await runWithModelFallback(
        (modelName) =>
          ai.models.generateContent({
            model: modelName,
            contents: { parts },
            config: {
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  safe: { type: Type.BOOLEAN },
                  title: { type: Type.STRING },
                  enhancedPrompt: { type: Type.STRING },
                  cameraMotion: { type: Type.STRING },
                  palette: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                  },
                  scenes: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        timeRange: { type: Type.STRING },
                        caption: { type: Type.STRING },
                        visualCue: { type: Type.STRING },
                        cameraMove: { type: Type.STRING },
                      },
                    },
                  },
                },
              },
              safetySettings: STRICT_SAFETY_SETTINGS,
              thinkingConfig: getThinkingConfigForModel(modelName),
            },
          }),
        { maxPrimaryRetries: 2 }
      );
      commitVideoRefQuota?.();

      const finishReason = result.candidates?.[0]?.finishReason;
      if (
        result.promptFeedback?.blockReason ||
        finishReason === 'SAFETY' ||
        finishReason === 'PROHIBITED_CONTENT'
      ) {
        res.json({ refused: true, text: SAFETY_REFUSAL_MESSAGE });
        return;
      }

      const parsed = parseModelJson<{
        safe?: boolean;
        title?: string;
        enhancedPrompt?: string;
        cameraMotion?: string;
        palette?: string[];
        scenes?: Array<{
          timeRange?: string;
          caption?: string;
          visualCue?: string;
          cameraMove?: string;
        }>;
      }>(result.text || '{}', {});

      if (parsed.safe === false) {
        res.json({ refused: true, text: SAFETY_REFUSAL_MESSAGE });
        return;
      }

      const hexRegex = /^#[0-9a-fA-F]{6}$/;
      const rawPalette = Array.isArray(parsed.palette)
        ? parsed.palette.filter((c) => typeof c === 'string' && hexRegex.test(c.trim()))
        : [];
      const palette: [string, string, string] = [
        rawPalette[0] || '#0ea5e9',
        rawPalette[1] || '#4f46e5',
        rawPalette[2] || '#0f172a',
      ];

      const step = Math.max(1, Math.floor(durationSeconds / 3));
      const fallbackScenes = [
        {
          timeRange: `0:00–0:0${step}`,
          caption: 'Opening Establishing Shot',
          visualCue: prompt.slice(0, 88) || 'Wide establishing architectural view',
          cameraMove: 'Slow glide in',
        },
        {
          timeRange: `0:0${step}–0:0${step * 2}`,
          caption: 'Midground Motion & Light',
          visualCue: 'Warm shifting highlights across key textures and focal forms',
          cameraMove: 'Gentle lateral pan',
        },
        {
          timeRange: `0:0${step * 2}–0:0${durationSeconds}`,
          caption: 'Hero Reveal & Finish',
          visualCue: 'Balanced wide framing holding on atmosphere and depth',
          cameraMove: 'Soft pull-back',
        },
      ];

      const scenes =
        Array.isArray(parsed.scenes) && parsed.scenes.length > 0
          ? parsed.scenes.slice(0, 3).map((s, idx) => ({
              timeRange: s.timeRange?.trim() || fallbackScenes[idx].timeRange,
              caption: s.caption?.trim() || fallbackScenes[idx].caption,
              visualCue: s.visualCue?.trim() || fallbackScenes[idx].visualCue,
              cameraMove: s.cameraMove?.trim() || fallbackScenes[idx].cameraMove,
            }))
          : fallbackScenes;

      const cleanEnhanced =
        parsed.enhancedPrompt?.replace(/\s+/g, ' ').trim() || prompt || 'Cinematic walkthrough preview';
      const title = parsed.title?.trim() || 'Cinematic Concept Preview';
      const cameraMotion = parsed.cameraMotion?.trim() || 'Slow dolly push-in · Natural light';

      const video = {
        id: `vid-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title,
        prompt: prompt || title,
        enhancedPrompt: cleanEnhanced,
        aspectRatio,
        durationSeconds,
        cameraMotion,
        palette,
        scenes,
        videoUrl: null,
        mode: 'preview' as const,
      };

      res.json({
        refused: false,
        video,
        text: `**Video Concept Preview:** ${title} (${durationSeconds}s · ${aspectRatio}) 🎬\n\n*Prompt:* ${cleanEnhanced}\n\n*Camera:* ${cameraMotion}`,
      });
    } catch (err) {
      const exactMessage = extractExactErrorMessage(err);
      const status = getErrorStatusCode(err) || 500;
      const clientMessage = /\bHTTP\s+[45]\d\d\b/i.test(exactMessage)
        ? exactMessage
        : `HTTP ${status}: ${exactMessage}`;
      console.error(`Video generation error (${status}):`, exactMessage);
      res.status(toNginxSafeErrorStatus(status)).json({ error: clientMessage, status });
    }
  });

  app.post('/api/memory/extract', async (req: Request, res: Response) => {
    const body = req.body as { message?: string; existingMemories?: string[] };
    const message = typeof body?.message === 'string' ? body.message.trim() : '';
    const existing = Array.isArray(body?.existingMemories)
      ? body.existingMemories.filter((m): m is string => typeof m === 'string').slice(0, 25)
      : [];

    if (
      message.length < 6 ||
      /^(hi|hello|hey|ok|okay|thanks|thank you|bye|yes|no)\b[!.\s]*$/i.test(message)
    ) {
      res.json({ facts: [] });
      return;
    }

    try {
      const ai = getGeminiClient();
      const prompt = `Extract ONLY durable personal facts or preferences explicitly stated by the user in their latest message (such as their name, profession, location, favorite architectural/interior/exterior styles, study subjects/exams, movie tastes, health/fitness goals, or explicit "remember" instructions).
Rules:
- Ignore one-off questions that reveal no personal fact (e.g., "explain binary search").
- Do NOT extract language-usage facts (such as "speaks Hindi" or "uses Hinglish") unless the user explicitly says to always remember a language preference.
- Always write each extracted fact concisely in neutral English (under 70 characters, e.g. "Name: Aarav", "Loves Japandi interior style", "Preparing for GATE CSE").
- Do NOT repeat facts already in Existing Memories.
- Return valid JSON strictly matching: {"facts":[{"fact":"...","category":"profile|style|study|preference"}]}
- If no new personal fact is present, return {"facts":[]}.

Existing Memories:
${existing.length > 0 ? existing.map((e) => `- ${e}`).join('\n') : '(none)'}

Latest User Message:
${message}`;

      const { result } = await runWithModelFallback(
        (modelName) =>
          ai.models.generateContent({
            model: modelName,
            contents: prompt,
            config: {
              responseMimeType: 'application/json',
              safetySettings: STRICT_SAFETY_SETTINGS,
              thinkingConfig: getThinkingConfigForModel(modelName),
            },
          }),
        { maxPrimaryRetries: 0 }
      );

      const parsed = parseModelJson<{
        facts?: Array<{ fact?: string; category?: string }>;
      }>(result.text || '{}', {});

      const validCategories = new Set(['profile', 'style', 'study', 'preference']);
      const facts = Array.isArray(parsed?.facts)
        ? parsed.facts
            .filter((item) => typeof item?.fact === 'string' && item.fact.trim().length > 2)
            .slice(0, 3)
            .map((item) => ({
              fact: item.fact!.trim().slice(0, 100),
              category: validCategories.has(String(item.category))
                ? (item.category as 'profile' | 'style' | 'study' | 'preference')
                : 'preference',
            }))
        : [];

      res.json({ facts });
    } catch {
      res.json({ facts: [] });
    }
  });

  // Ensure unmatched /api/* routes return JSON 404 instead of SPA index.html
  app.use('/api', (req: Request, res: Response) => {
    res.status(404).json({
      error: `HTTP 404: API endpoint not found (${req.method} ${req.originalUrl}).`,
      status: 404,
    });
  });

  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (!req.path.startsWith('/api')) {
      next(err);
      return;
    }
    if (res.headersSent) {
      return;
    }
    const status =
      typeof err === 'object' &&
      err !== null &&
      'status' in err &&
      typeof (err as { status?: unknown }).status === 'number'
        ? (err as { status: number }).status
        : 500;
    const msg =
      status === 413
        ? 'HTTP 413: The uploaded image is too large. Please try a smaller photo.'
        : extractExactErrorMessage(err);
    res.status(toNginxSafeErrorStatus(status)).json({ error: msg, status });
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('/{*splat}', (_req: Request, res: Response) => {
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Nexa Arch AI running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
