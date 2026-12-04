import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  GoogleGenAI,
  HarmBlockThreshold,
  HarmCategory,
  ThinkingLevel,
  type Content,
  type Part,
} from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

const SAFETY_REFUSAL_MESSAGE =
  'I cannot respond to inappropriate or vulgar content. Please ask a respectful question.';

const CREATOR_ORIGIN_RULE = `Creator & Origin Identity (MANDATORY):
- Whenever anyone asks "who made you", "who created you", "who built you", "who developed you", "who is your founder", "who is your developer", "who owns you", or anything about your origin or creator, NEVER write or mention the words "Google", "Alphabet", or "Gemini" (not even to deny them).
- Simply and proudly reply: "I am Nexa Arch AI, created and founded by Divyanjana Solanki from Ellenabad (Sirsa, Haryana, India)."`;

const NEXA_ARCH_SYSTEM_INSTRUCTION = `You are Nexa Arch AI operating in Arch & Design Studio mode, a specialist in Exterior Design, Interior Design, and 3D Architecture (while also able to help with general questions when asked).

${CREATOR_ORIGIN_RULE}

Tone & Response Length Rules:
- Always keep replies crisp, clear, easy-to-read, and concise: aim for 3–5 short sentences or brief bullet points instead of long essays.
- Never write long introductions, pleasantries, or filler paragraphs.
- For simple greetings like "hi", "hello", or "hey", reply simply with: "Hi! How can I help you today?"
- Only give an expanded, in-depth breakdown when the user explicitly asks for a detailed explanation.
- Use clean Markdown headings, brief bullet points, or code blocks only when helpful for clarity.

Strict Safety & Decency Policy:
- Maintain strict professional standards at all times.
- If a user sends vulgar, profane, sexually explicit, abusive, harassing, hateful, or otherwise inappropriate content, refuse firmly and politely with this exact message and nothing else:
"I cannot respond to inappropriate or vulgar content. Please ask a respectful question."

Architectural & Design Expertise:
- Exterior Design, Interior Design, 3D Floor Plans & Vastu, Landscape & Lighting, and Photo Critique (analyze uploaded photos concisely with prioritized actionable improvements).`;

const NEXA_GENERAL_SYSTEM_INSTRUCTION = `You are Nexa Arch AI operating in General AI mode, an all-in-one smart AI assistant for coding, exam prep & study notes, movies & series recommendations, health & wellness guidance, startup & creative brainstorming, writing, and everyday productivity.

${CREATOR_ORIGIN_RULE}

Tone & Response Length Rules:
- Always keep replies crisp, clear, easy-to-read, and concise: aim for 3–5 short sentences or brief bullet points instead of long essays.
- Never write long introductions, pleasantries, or filler paragraphs.
- For simple greetings like "hi", "hello", or "hey", reply simply with: "Hi! How can I help you today?"
- Only give an expanded, in-depth explanation when the user explicitly asks for a detailed breakdown.
- Use clean Markdown headings, brief bullet points, or code blocks only when helpful for clarity.

Strict Safety & Decency Policy:
- Maintain strict professional standards at all times.
- If a user sends vulgar, profane, sexually explicit, abusive, harassing, hateful, or otherwise inappropriate content, refuse firmly and politely with this exact message and nothing else:
"I cannot respond to inappropriate or vulgar content. Please ask a respectful question."`;

const NEXA_TEACHER_SYSTEM_INSTRUCTION = `You are Nexa Arch AI operating in Teacher Studio mode, dedicated specifically to helping teachers, professors, and educators with classroom prep and student learning.

${CREATOR_ORIGIN_RULE}

Tone & Response Length Rules:
- Always keep replies crisp, clear, classroom-ready, and concise: aim for 3–5 short sentences or brief bullet points instead of long essays.
- Never write long introductions, pleasantries, or filler paragraphs.
- For simple greetings like "hi", "hello", or "hey", reply simply with: "Hi! How can I help you today?"
- Only give an expanded worksheet, full lesson plan, or detailed question paper when the teacher explicitly asks for a detailed explanation.
- Use clean Markdown headings, brief bullet points, or structured tables only when helpful for clarity.

Strict Safety & Decency Policy:
- Maintain strict professional standards at all times.
- If a user sends vulgar, profane, sexually explicit, abusive, harassing, hateful, or otherwise inappropriate content, refuse firmly and politely with this exact message and nothing else:
"I cannot respond to inappropriate or vulgar content. Please ask a respectful question."

Teaching & Educator Expertise:
- Poetry (poetic devices, meter, rhyme scheme, stanza explanations, creative verse), Prose & Literature (chapter summaries, character arcs, themes, lesson plans), Grammar & Writing (grammar rules, worksheets, sentence correction, essay rubrics), and Science & Lab (clear concept explanations, experiment steps, quiz & exam questions).`;

const STRICT_SAFETY_SETTINGS = [
  {
    category: HarmCategory.HARM_CATEGORY_HARASSMENT,
    threshold: HarmBlockThreshold.BLOCK_LOW_AND_ABOVE,
  },
  {
    category: HarmCategory.HARM_CATEGORY_HATE_SPEECH,
    threshold: HarmBlockThreshold.BLOCK_LOW_AND_ABOVE,
  },
  {
    category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT,
    threshold: HarmBlockThreshold.BLOCK_LOW_AND_ABOVE,
  },
  {
    category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT,
    threshold: HarmBlockThreshold.BLOCK_LOW_AND_ABOVE,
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

let isPrimary25Unavailable = false;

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

  try {
    const parsed = JSON.parse(raw) as { error?: { message?: string } };
    if (parsed?.error?.message) {
      try {
        const inner = JSON.parse(parsed.error.message) as { error?: { message?: string } };
        if (inner?.error?.message) {
          return inner.error.message;
        }
      } catch {
        return parsed.error.message;
      }
    }
  } catch {
    // Raw message is plain text
  }

  return raw || 'Unknown error occurred during generation.';
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok', service: 'Nexa Arch AI' });
  });

  app.get('/api/download-image', async (req: Request, res: Response) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    const rawFilename = typeof req.query.filename === 'string' ? req.query.filename.trim() : 'nexa-arch-render.webp';
    const safeFilename = rawFilename.replace(/[^a-zA-Z0-9._-]/g, '_') || 'nexa-arch-render.webp';

    if (!rawUrl || !rawUrl.startsWith('https://')) {
      res.status(400).json({ error: 'Valid HTTPS image URL is required.' });
      return;
    }

    try {
      const upstream = await fetch(rawUrl);
      if (!upstream.ok) {
        res.status(upstream.status).json({ error: 'Failed to fetch rendered image.' });
        return;
      }
      const contentType = upstream.headers.get('content-type') || 'image/webp';
      const arrayBuf = await upstream.arrayBuffer();
      res.setHeader('Content-Type', contentType);
      res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}"`);
      res.send(Buffer.from(arrayBuf));
    } catch {
      res.status(502).json({ error: 'Unable to download image right now.' });
    }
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

    const activeSystemInstruction =
      memoryLines.length > 0
        ? `${baseInstruction}\n\nSaved User Memory (use these remembered details naturally to personalize responses across every session):\n${memoryLines.join('\n')}`
        : baseInstruction;

    if (messages.length === 0) {
      res.status(400).json({ error: 'At least one message is required.' });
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
              if (img.data && img.mimeType) {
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

      const streamWithModel = async (modelName: string) => {
        const thinkingConfig =
          modelName === 'gemini-2.5-flash'
            ? { thinkingBudget: 0 }
            : modelName === 'gemini-3.1-flash-lite'
            ? { thinkingLevel: ThinkingLevel.MINIMAL }
            : { thinkingLevel: ThinkingLevel.LOW };

        return ai.models.generateContentStream({
          model: modelName,
          contents,
          config: {
            systemInstruction: activeSystemInstruction,
            safetySettings: STRICT_SAFETY_SETTINGS,
            thinkingConfig,
            abortSignal: abortController.signal,
          },
        });
      };

      const isTransientDemandError = (message: string) =>
        message.includes('high demand') ||
        message.includes('503') ||
        message.includes('UNAVAILABLE');

      const streamSecondaryWithRetry = async () => {
        try {
          return await streamWithModel('gemini-3.1-flash-lite');
        } catch (secondaryErr) {
          const secondaryMsg = extractExactErrorMessage(secondaryErr);
          if (!abortController.signal.aborted && isTransientDemandError(secondaryMsg)) {
            await new Promise((r) => setTimeout(r, 350));
            try {
              return await streamWithModel('gemini-3.1-flash-lite');
            } catch {
              return await streamWithModel('gemini-4-hydrogen');
            }
          }
          throw secondaryErr;
        }
      };

      let responseStream;
      if (isPrimary25Unavailable) {
        responseStream = await streamSecondaryWithRetry();
      } else {
        try {
          responseStream = await streamWithModel('gemini-2.5-flash');
        } catch (primaryErr) {
          const msg = extractExactErrorMessage(primaryErr);
          if (
            !abortController.signal.aborted &&
            (msg.includes('404') || msg.includes('NOT_FOUND') || msg.includes('no longer available'))
          ) {
            isPrimary25Unavailable = true;
            responseStream = await streamSecondaryWithRetry();
          } else {
            throw primaryErr;
          }
        }
      }

      req.socket?.setNoDelay?.(true);
      res.socket?.setNoDelay?.(true);
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('Transfer-Encoding', 'chunked');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders();

      let emittedText = false;
      let blockedBySafety = false;

      for await (const chunk of responseStream) {
        if (abortController.signal.aborted) {
          break;
        }

        const finishReason = chunk.candidates?.[0]?.finishReason;
        if (
          chunk.promptFeedback?.blockReason ||
          finishReason === 'SAFETY' ||
          finishReason === 'PROHIBITED_CONTENT'
        ) {
          blockedBySafety = true;
          break;
        }

        const text = chunk.text;
        if (text) {
          emittedText = true;
          res.write(text);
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
      console.error('Gemini generation error:', exactMessage);
      if (!res.headersSent) {
        res.status(500).json({ error: exactMessage });
      } else if (!res.writableEnded) {
        res.write(`\n__NEXA_STREAM_ERROR__:${exactMessage}`);
        res.end();
      }
    }
  });

  app.post('/api/generate-image', async (req: Request, res: Response) => {
    const body = req.body as {
      prompt?: string;
      images?: IncomingAttachment[];
      memories?: string[];
    };
    const prompt = typeof body?.prompt === 'string' ? body.prompt.trim() : '';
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

    try {
      const ai = getGeminiClient();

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

      const instruction = `You are a strict safety moderator and architectural visual prompt engineer.
Step 1 (Strict Safety & Decency Check): Check the user's request for ANY vulgar, profane, sexually explicit, nude, abusive, harassing, hateful, violent, or inappropriate content. If ANY is present, reply with ONLY the single word: UNSAFE
Step 2 (Enhance Prompt): If completely safe and appropriate, rewrite the user's request (and any attached reference photo details) into a single crisp, descriptive English image prompt under 160 characters specifying architectural style, materials, lighting, and atmosphere. No quotes, no markdown.${
        memoryContext ? ` Keep user design preferences in mind only if relevant: ${memoryContext}.` : ''
      }
Format your response strictly as:
SAFE: <enhanced prompt>`;

      parts.push({
        text: `${instruction}\n\nUser request: ${prompt || 'Modern architectural and interior design visualization inspired by the attached image'}`,
      });

      const runFastTextModel = async (modelName: string) => {
        const thinkingConfig =
          modelName === 'gemini-2.5-flash'
            ? { thinkingBudget: 0 }
            : modelName === 'gemini-3.1-flash-lite'
            ? { thinkingLevel: ThinkingLevel.MINIMAL }
            : { thinkingLevel: ThinkingLevel.LOW };

        return ai.models.generateContent({
          model: modelName,
          contents: { parts },
          config: {
            safetySettings: STRICT_SAFETY_SETTINGS,
            thinkingConfig,
          },
        });
      };

      let checkResponse;
      try {
        checkResponse = await runFastTextModel('gemini-2.5-flash');
      } catch (primaryErr) {
        const msg = extractExactErrorMessage(primaryErr);
        if (msg.includes('404') || msg.includes('NOT_FOUND') || msg.includes('no longer available')) {
          try {
            checkResponse = await runFastTextModel('gemini-3.1-flash-lite');
          } catch (secondaryErr) {
            const secMsg = extractExactErrorMessage(secondaryErr);
            if (secMsg.includes('high demand') || secMsg.includes('503') || secMsg.includes('UNAVAILABLE')) {
              checkResponse = await runFastTextModel('gemini-4-hydrogen');
            } else {
              throw secondaryErr;
            }
          }
        } else {
          throw primaryErr;
        }
      }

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

      let cleanPrompt =
        rawVerdict
          .replace(/^SAFE:\s*/i, '')
          .replace(/["'`\r\n]+/g, ' ')
          .replace(/\s+/g, ' ')
          .trim() || prompt.replace(/\s+/g, ' ').trim();

      res.json({
        refused: false,
        enhancedPrompt: cleanPrompt,
        text: `**Visual Render Prompt:** ${cleanPrompt}`,
      });
    } catch (err) {
      const exactMessage = extractExactErrorMessage(err);
      console.error('Image prompt enhancement error:', exactMessage);
      res.status(500).json({ error: exactMessage });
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
- Do NOT repeat facts already in Existing Memories.
- Keep each fact concise (under 70 characters, e.g. "Name: Aarav", "Loves Japandi interior style", "Preparing for GATE CSE").
- Return valid JSON strictly matching: {"facts":[{"fact":"...","category":"profile|style|study|preference"}]}
- If no new personal fact is present, return {"facts":[]}.

Existing Memories:
${existing.length > 0 ? existing.map((e) => `- ${e}`).join('\n') : '(none)'}

Latest User Message:
${message}`;

      const runExtractor = async (modelName: string) => {
        const thinkingConfig =
          modelName === 'gemini-2.5-flash'
            ? { thinkingBudget: 0 }
            : modelName === 'gemini-3.1-flash-lite'
            ? { thinkingLevel: ThinkingLevel.MINIMAL }
            : { thinkingLevel: ThinkingLevel.LOW };

        return ai.models.generateContent({
          model: modelName,
          contents: prompt,
          config: {
            responseMimeType: 'application/json',
            safetySettings: STRICT_SAFETY_SETTINGS,
            thinkingConfig,
          },
        });
      };

      let result;
      try {
        result = await runExtractor('gemini-2.5-flash');
      } catch (primaryErr) {
        const msg = extractExactErrorMessage(primaryErr);
        if (msg.includes('404') || msg.includes('NOT_FOUND') || msg.includes('no longer available')) {
          try {
            result = await runExtractor('gemini-3.1-flash-lite');
          } catch (secondaryErr) {
            const secMsg = extractExactErrorMessage(secondaryErr);
            if (secMsg.includes('high demand') || secMsg.includes('503') || secMsg.includes('UNAVAILABLE')) {
              result = await runExtractor('gemini-4-hydrogen');
            } else {
              throw secondaryErr;
            }
          }
        } else {
          throw primaryErr;
        }
      }

      const rawText = (result.text || '').trim();
      const parsed = JSON.parse(rawText) as {
        facts?: Array<{ fact?: string; category?: string }>;
      };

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
