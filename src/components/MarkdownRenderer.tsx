import { useEffect, useMemo, useState, type ComponentProps, type ReactNode } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import 'katex/dist/katex.min.css';
import {
  Check,
  ChefHat,
  Copy,
  Expand,
  Lightbulb,
  UtensilsCrossed,
  X,
} from 'lucide-react';

interface CodeBlockProps {
  language?: string;
  children: string;
}

function CodeBlock({ language, children }: CodeBlockProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(children);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API unavailable
    }
  };

  return (
    <div className="my-4 overflow-hidden rounded-xl border border-slate-200 bg-slate-100/90 dark:border-slate-700/70 dark:bg-[#090E1C]">
      <div className="flex items-center justify-between border-b border-slate-200 bg-slate-200/65 px-4 py-2 dark:border-slate-800/90 dark:bg-slate-900/75">
        <span className="font-mono text-xs text-slate-600 dark:text-slate-400">
          {language ? language : 'code'}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-300/60 hover:text-sky-700 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-sky-300 whitespace-nowrap shrink-0 cursor-pointer"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
              <span>Copied</span>
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" />
              <span>Copy code</span>
            </>
          )}
        </button>
      </div>
      <pre className="overflow-x-auto p-4 font-mono text-[13px] leading-relaxed text-slate-800 dark:text-slate-200">
        <code>{children}</code>
      </pre>
    </div>
  );
}

interface FoodPhotoToken {
  kind: 'dish' | 'step';
  query: string;
  caption: string;
  variant: number;
}

const FOOD_TOKEN_REGEX = /\{\{food:(dish|step)\|([^|}\n]+)(?:\|([^}\n]*))?\}\}/gi;
const PARTIAL_FOOD_TOKEN_TAIL = /\{\{(?:f(?:o(?:o(?:d(?::[^}]*)?)?)?)?)?$/i;

function buildFoodImageParams(token: FoodPhotoToken): string {
  const params = new URLSearchParams({
    q: token.query,
    kind: token.kind,
  });
  if (token.variant > 0) {
    params.set('v', String(token.variant));
  }
  return params.toString();
}

function buildFoodImageUrl(token: FoodPhotoToken): string {
  return `/api/food-image?${buildFoodImageParams(token)}`;
}

function buildFoodMetaUrl(token: FoodPhotoToken): string {
  return `/api/food-image/meta?${buildFoodImageParams(token)}`;
}

function FoodHeroPreview({
  token,
  onZoom,
}: {
  token: FoodPhotoToken;
  onZoom: (src: string, caption: string) => void;
}) {
  const [status, setStatus] = useState<'probing' | 'ready' | 'loaded' | 'error'>('probing');
  const src = useMemo(() => buildFoodImageUrl(token), [token]);
  const metaUrl = useMemo(() => buildFoodMetaUrl(token), [token]);

  useEffect(() => {
    const controller = new AbortController();
    setStatus('probing');
    fetch(metaUrl, { signal: controller.signal })
      .then(async (resp) => {
        if (!resp.ok) return false;
        const data = (await resp.json()) as { found?: boolean };
        return data?.found === true;
      })
      .then((found) => {
        if (!controller.signal.aborted) {
          setStatus(found ? 'ready' : 'error');
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setStatus('error');
        }
      });
    return () => controller.abort();
  }, [metaUrl]);

  if (status === 'error') return null;

  return (
    <figure className="my-4 overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 shadow-xs dark:border-slate-800 dark:bg-[#0f1626]">
      <button
        type="button"
        onClick={() => status === 'loaded' && onZoom(src, token.caption || token.query)}
        className="group relative block h-48 w-full overflow-hidden text-left sm:h-56 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
        aria-label={`View larger photo of ${token.caption || token.query}`}
      >
        {(status === 'probing' || status === 'ready') && (
          <div className="absolute inset-0 animate-pulse bg-slate-200 dark:bg-slate-800/80" />
        )}
        {(status === 'ready' || status === 'loaded') && (
          <img
            src={src}
            alt={token.caption || token.query}
            loading="lazy"
            decoding="async"
            onLoad={() => setStatus('loaded')}
            onError={() => setStatus('error')}
            className={`h-full w-full object-cover transition-all duration-500 group-hover:scale-[1.03] ${
              status === 'loaded' ? 'opacity-100' : 'opacity-0'
            }`}
          />
        )}
        {status === 'loaded' && (
          <>
            <div
              className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-slate-950/75 via-slate-950/25 to-transparent"
              aria-hidden="true"
            />
            <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <span className="inline-flex items-center gap-1.5 text-sm font-medium text-white drop-shadow-xs">
                  <ChefHat className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                  <span className="truncate">{token.caption || token.query}</span>
                </span>
              </div>
              <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-950/55 text-white/90 opacity-0 backdrop-blur-xs transition-opacity group-hover:opacity-100">
                <Expand className="h-3.5 w-3.5" />
              </span>
            </div>
          </>
        )}
      </button>
    </figure>
  );
}

function FoodStepThumbnail({
  token,
  onZoom,
}: {
  token: FoodPhotoToken;
  onZoom: (src: string, caption: string) => void;
}) {
  const [status, setStatus] = useState<'probing' | 'ready' | 'loaded' | 'error'>('probing');
  const src = useMemo(() => buildFoodImageUrl(token), [token]);
  const metaUrl = useMemo(() => buildFoodMetaUrl(token), [token]);

  useEffect(() => {
    const controller = new AbortController();
    setStatus('probing');
    fetch(metaUrl, { signal: controller.signal })
      .then(async (resp) => {
        if (!resp.ok) return false;
        const data = (await resp.json()) as { found?: boolean };
        return data?.found === true;
      })
      .then((found) => {
        if (!controller.signal.aborted) {
          setStatus(found ? 'ready' : 'error');
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setStatus('error');
        }
      });
    return () => controller.abort();
  }, [metaUrl]);

  if (status === 'error') return null;

  return (
    <figure className="w-24 shrink-0 sm:w-32">
      <button
        type="button"
        onClick={() => status === 'loaded' && onZoom(src, token.caption || token.query)}
        className="group relative block h-18 w-24 overflow-hidden rounded-xl border border-slate-200 bg-slate-100 shadow-xs transition-colors hover:border-amber-400/70 sm:h-22 sm:w-32 dark:border-slate-700/80 dark:bg-[#11192b] dark:hover:border-amber-400/60 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
        title={token.caption || token.query}
        aria-label={`Preview step photo: ${token.caption || token.query}`}
      >
        {(status === 'probing' || status === 'ready') && (
          <div className="absolute inset-0 animate-pulse bg-slate-200 dark:bg-slate-800/80" />
        )}
        {(status === 'ready' || status === 'loaded') && (
          <img
            src={src}
            alt={token.caption || token.query}
            loading="lazy"
            decoding="async"
            onLoad={() => setStatus('loaded')}
            onError={() => setStatus('error')}
            className={`h-full w-full object-cover transition-all duration-300 group-hover:scale-105 ${
              status === 'loaded' ? 'opacity-100' : 'opacity-0'
            }`}
          />
        )}
        {status === 'loaded' && (
          <span className="absolute right-1.5 top-1.5 inline-flex h-5 w-5 items-center justify-center rounded-md bg-slate-950/60 text-white opacity-0 transition-opacity group-hover:opacity-100">
            <Expand className="h-3 w-3" />
          </span>
        )}
      </button>
      {status === 'loaded' && token.caption && (
        <figcaption className="mt-1 truncate text-center text-[11px] leading-tight text-slate-500 dark:text-slate-400">
          {token.caption}
        </figcaption>
      )}
    </figure>
  );
}

type RecipeSectionKind = 'general' | 'ingredients' | 'instructions' | 'tips' | 'serving';

function classifyRecipeHeading(text: string): RecipeSectionKind {
  const lower = text.toLowerCase();
  if (
    /\b(ingredient|ingredients|samagri|saamagri|chahiye|ingredientes|ingrédients)\b|सामग्री|आवश्यक\s*सामग्री/i.test(
      lower
    )
  ) {
    return 'ingredients';
  }
  if (
    /\b(instruction|instructions|method|directions|steps|preparation|how to make|banane ki vidhi|vidhi|tarika|preparación|préparation)\b|विधि|बनाने\s*का\s*तरीका|निर्देश/i.test(
      lower
    )
  ) {
    return 'instructions';
  }
  if (
    /\b(tip|tips|pro tip|chef'?s tip|secret|note|notes|sujhav|consejos|astuces)\b|टिप्स|सुझाव|खास\s*बातें/i.test(
      lower
    )
  ) {
    return 'tips';
  }
  if (
    /\b(serving|serve|pairing|pairings|garnish|parosne|parose)\b|परोसने|सर्विंग/i.test(lower)
  ) {
    return 'serving';
  }
  return 'general';
}

type RecipeBlock =
  | { type: 'markdown'; text: string }
  | { type: 'meta'; parts: string[] }
  | { type: 'hero'; token: FoodPhotoToken }
  | {
      type: 'ingredients';
      heading: string;
      entries: Array<{ kind: 'group'; text: string } | { kind: 'item'; text: string }>;
    }
  | {
      type: 'instructions';
      heading: string;
      steps: Array<{ num: string; text: string; photo?: FoodPhotoToken }>;
    }
  | {
      type: 'callout';
      variant: 'tips' | 'serving';
      heading: string;
      items: string[];
    };

function extractTokensFromLine(
  line: string,
  seenCounts: Map<string, number>
): { clean: string; tokens: FoodPhotoToken[] } {
  const tokens: FoodPhotoToken[] = [];
  const clean = line
    .replace(FOOD_TOKEN_REGEX, (_match, rawKind: string, rawQuery: string, rawCaption?: string) => {
      const kind: 'dish' | 'step' = rawKind.toLowerCase() === 'dish' ? 'dish' : 'step';
      const query = rawQuery.replace(/\s+/g, ' ').trim();
      const caption = (rawCaption || '').replace(/\s+/g, ' ').trim();
      if (query) {
        const key = `${kind}:${query.toLowerCase()}`;
        const variant = seenCounts.get(key) ?? 0;
        seenCounts.set(key, variant + 1);
        tokens.push({ kind, query, caption, variant });
      }
      return '';
    })
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
  return { clean, tokens };
}

function parseVisualRecipe(rawText: string): RecipeBlock[] {
  const lines = rawText.split(/\r?\n/);
  const blocks: RecipeBlock[] = [];
  const seenCounts = new Map<string, number>();

  let mdBuffer: string[] = [];
  let section: RecipeSectionKind = 'general';
  let currentIngredients: Extract<RecipeBlock, { type: 'ingredients' }> | null = null;
  let currentInstructions: Extract<RecipeBlock, { type: 'instructions' }> | null = null;
  let currentCallout: Extract<RecipeBlock, { type: 'callout' }> | null = null;

  const flushMd = () => {
    const joined = mdBuffer.join('\n').trim();
    if (joined) {
      blocks.push({ type: 'markdown', text: joined });
    }
    mdBuffer = [];
  };

  const flushActiveSection = () => {
    if (currentIngredients) {
      if (currentIngredients.entries.length > 0) {
        blocks.push(currentIngredients);
      } else {
        blocks.push({ type: 'markdown', text: `## ${currentIngredients.heading}` });
      }
      currentIngredients = null;
    }
    if (currentInstructions) {
      if (currentInstructions.steps.length > 0) {
        blocks.push(currentInstructions);
      } else {
        blocks.push({ type: 'markdown', text: `## ${currentInstructions.heading}` });
      }
      currentInstructions = null;
    }
    if (currentCallout) {
      if (currentCallout.items.length > 0) {
        blocks.push(currentCallout);
      } else {
        blocks.push({ type: 'markdown', text: `## ${currentCallout.heading}` });
      }
      currentCallout = null;
    }
  };

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const trimmed = line.trim();

    // Detect ## or ### headings
    const headingMatch = trimmed.match(/^(#{2,3})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const { clean: headingText } = extractTokensFromLine(headingMatch[2], seenCounts);
      const nextKind = classifyRecipeHeading(headingText);

      // Inside ingredients, ### subheadings become clean group labels
      if (section === 'ingredients' && currentIngredients && level === 3 && nextKind === 'general') {
        currentIngredients.entries.push({ kind: 'group', text: headingText });
        continue;
      }

      flushMd();
      flushActiveSection();
      section = nextKind;

      if (nextKind === 'ingredients') {
        currentIngredients = { type: 'ingredients', heading: headingText, entries: [] };
      } else if (nextKind === 'instructions') {
        currentInstructions = { type: 'instructions', heading: headingText, steps: [] };
      } else if (nextKind === 'tips' || nextKind === 'serving') {
        currentCallout = {
          type: 'callout',
          variant: nextKind,
          heading: headingText,
          items: [],
        };
      } else {
        mdBuffer.push(`${headingMatch[1]} ${headingText}`);
      }
      continue;
    }

    // Standalone dish/step photo token line
    if (/^\{\{food:(dish|step)\|[^}\n]+\}\}$/i.test(trimmed)) {
      const { tokens } = extractTokensFromLine(trimmed, seenCounts);
      const tok = tokens[0];
      if (!tok) continue;

      if (
        tok.kind === 'step' &&
        currentInstructions &&
        currentInstructions.steps.length > 0 &&
        !currentInstructions.steps[currentInstructions.steps.length - 1].photo
      ) {
        currentInstructions.steps[currentInstructions.steps.length - 1].photo = tok;
      } else {
        flushMd();
        flushActiveSection();
        blocks.push({ type: 'hero', token: tok });
      }
      continue;
    }

    // Compact metadata line in overview (e.g. Prep: **15 min** · Cook: **20 min** · Serves: **4**)
    if (section === 'general' && trimmed.includes('·') && !trimmed.startsWith('-') && !trimmed.startsWith('*')) {
      const parts = trimmed
        .split('·')
        .map((p) => p.trim())
        .filter(Boolean);
      if (parts.length >= 2 && parts.length <= 5 && parts.every((p) => p.includes(':') && p.length < 48)) {
        flushMd();
        blocks.push({ type: 'meta', parts });
        continue;
      }
    }

    // Ingredients entries
    if (section === 'ingredients' && currentIngredients) {
      if (!trimmed) continue;
      const bulletMatch = trimmed.match(/^[-*•]\s+(.+)$/);
      if (bulletMatch) {
        const { clean } = extractTokensFromLine(bulletMatch[1], seenCounts);
        if (clean) currentIngredients.entries.push({ kind: 'item', text: clean });
        continue;
      }
      const groupMatch = trimmed.match(/^\*\*(.+?)\*\*:?$/);
      if (groupMatch) {
        currentIngredients.entries.push({ kind: 'group', text: groupMatch[1].replace(/:$/, '') });
        continue;
      }
      // Standalone short label ending with colon
      if (trimmed.length <= 55 && trimmed.endsWith(':')) {
        currentIngredients.entries.push({ kind: 'group', text: trimmed.replace(/\*\*/g, '').replace(/:$/, '') });
        continue;
      }
      const { clean } = extractTokensFromLine(trimmed, seenCounts);
      if (clean) currentIngredients.entries.push({ kind: 'item', text: clean });
      continue;
    }

    // Step-by-step instructions entries
    if (section === 'instructions' && currentInstructions) {
      if (!trimmed) continue;
      const stepMatch = trimmed.match(/^(\d+)[.)]\s+(.+)$/);
      if (stepMatch) {
        const { clean, tokens } = extractTokensFromLine(stepMatch[2], seenCounts);
        const stepPhoto = tokens.find((t) => t.kind === 'step') || tokens[0];
        currentInstructions.steps.push({
          num: stepMatch[1],
          text: clean,
          photo: stepPhoto,
        });
        continue;
      }
      // Continuation line for the previous step
      if (currentInstructions.steps.length > 0) {
        const prev = currentInstructions.steps[currentInstructions.steps.length - 1];
        const { clean, tokens } = extractTokensFromLine(trimmed, seenCounts);
        if (tokens[0] && !prev.photo) {
          prev.photo = tokens[0];
        }
        if (clean) {
          prev.text = prev.text ? `${prev.text}\n\n${clean}` : clean;
        }
        continue;
      }
      const { clean, tokens } = extractTokensFromLine(trimmed, seenCounts);
      if (clean) {
        currentInstructions.steps.push({
          num: String(currentInstructions.steps.length + 1),
          text: clean,
          photo: tokens[0],
        });
      }
      continue;
    }

    // Tips / Serving callout entries
    if ((section === 'tips' || section === 'serving') && currentCallout) {
      if (!trimmed) continue;
      const bulletMatch = trimmed.match(/^(?:[-*•]|\d+[.)])\s+(.+)$/);
      const rawItem = bulletMatch ? bulletMatch[1] : trimmed;
      const { clean, tokens } = extractTokensFromLine(rawItem, seenCounts);
      if (clean) {
        currentCallout.items.push(clean);
      }
      if (tokens[0]) {
        flushActiveSection();
        blocks.push({ type: 'hero', token: tokens[0] });
        section = 'general';
      }
      continue;
    }

    // Regular markdown line that may contain an inline token
    if (/\{\{food:/i.test(line)) {
      const { clean, tokens } = extractTokensFromLine(line, seenCounts);
      if (clean) mdBuffer.push(clean);
      for (const tok of tokens) {
        flushMd();
        blocks.push({ type: 'hero', token: tok });
      }
      continue;
    }

    mdBuffer.push(line);
  }

  flushMd();
  flushActiveSection();
  return blocks;
}

const REMARK_PLUGINS: ComponentProps<typeof ReactMarkdown>['remarkPlugins'] = [
  remarkGfm,
  remarkMath,
];
const REHYPE_PLUGINS: ComponentProps<typeof ReactMarkdown>['rehypePlugins'] = [
  [rehypeKatex, { throwOnError: false, strict: 'ignore' }],
];

const UNICODE_SUBSCRIPTS: Record<string, string> = {
  '0': '₀',
  '1': '₁',
  '2': '₂',
  '3': '₃',
  '4': '₄',
  '5': '₅',
  '6': '₆',
  '7': '₇',
  '8': '₈',
  '9': '₉',
  '+': '₊',
  '-': '₋',
  '=': '₌',
  '(': '₍',
  ')': '₎',
};

const UNICODE_SUPERSCRIPTS: Record<string, string> = {
  '0': '⁰',
  '1': '¹',
  '2': '²',
  '3': '³',
  '4': '⁴',
  '5': '⁵',
  '6': '⁶',
  '7': '⁷',
  '8': '⁸',
  '9': '⁹',
  '+': '⁺',
  '-': '⁻',
  '=': '⁼',
  '(': '⁽',
  ')': '⁾',
  n: 'ⁿ',
};

function toSubscript(str: string): string {
  return [...str].map((ch) => UNICODE_SUBSCRIPTS[ch] ?? ch).join('');
}

function toSuperscript(str: string): string {
  return [...str].map((ch) => UNICODE_SUPERSCRIPTS[ch] ?? ch).join('');
}

function convertMhchemToUnicode(expr: string): string {
  return expr
    .replace(/<=>|<->/g, '⇌')
    .replace(/->/g, '→')
    .replace(/<-/g, '←')
    .replace(/\^\{([0-9+\-n=()]+)\}/g, (_m, s: string) => toSuperscript(s))
    .replace(/\^([0-9]*[+\-])(?![A-Za-z0-9])/g, (_m, s: string) => toSuperscript(s))
    .replace(/_\{([0-9+\-=()]+)\}/g, (_m, s: string) => toSubscript(s))
    .replace(/([A-Za-z)\]])(\d+)/g, (_m, lead: string, digits: string) => `${lead}${toSubscript(digits)}`)
    .trim();
}

function replaceBareLatexSymbols(text: string): string {
  return text
    .replace(/\\ce\{([^{}]+)\}/g, (_m, inner: string) => convertMhchemToUnicode(inner))
    .replace(/\\rightleftharpoons\b/g, '⇌')
    .replace(/\\Longleftrightarrow\b|\\Leftrightarrow\b/g, '⇔')
    .replace(/\\longleftrightarrow\b|\\leftrightarrow\b/g, '↔')
    .replace(/\\Longrightarrow\b|\\Rightarrow\b/g, '⇒')
    .replace(/\\longrightarrow\b|\\rightarrow\b|\\to\b/g, '→')
    .replace(/\\longleftarrow\b|\\leftarrow\b/g, '←')
    .replace(/\\uparrow\b/g, '↑')
    .replace(/\\downarrow\b/g, '↓')
    .replace(/\\Delta\b/g, 'Δ')
    .replace(/\\pm\b/g, '±')
    .replace(/\\times\b/g, '×')
    .replace(/\\div\b/g, '÷')
    .replace(/\\cdot\b/g, '·')
    .replace(/\\leq\b|\\le\b/g, '≤')
    .replace(/\\geq\b|\\ge\b/g, '≥')
    .replace(/\\neq\b|\\ne\b/g, '≠')
    .replace(/\\approx\b/g, '≈')
    .replace(/\\infty\b/g, '∞')
    .replace(/\\degree\b|\\circ\b/g, '°')
    .replace(/\\alpha\b/g, 'α')
    .replace(/\\beta\b/g, 'β')
    .replace(/\\gamma\b/g, 'γ')
    .replace(/\\theta\b/g, 'θ')
    .replace(/\\lambda\b/g, 'λ')
    .replace(/\\mu\b/g, 'μ')
    .replace(/\\pi\b/g, 'π')
    .replace(/\\sigma\b/g, 'σ')
    .replace(/\\omega\b/g, 'ω');
}

/**
 * Normalizes LaTeX delimiters (\(...\), \[...\]), converts \ce{...} chemistry macros,
 * and replaces any stray bare LaTeX symbol commands outside code spans so formulas
 * always render cleanly via KaTeX or Unicode without raw backslashes or dollar signs.
 */
function normalizeMathDelimiters(text: string): string {
  if (!text) return text;
  if (!text.includes('\\') && !text.includes('$')) {
    return text;
  }
  const codeSegments = text.split(/(```[\s\S]*?```|`[^`\n]+`)/g);
  return codeSegments
    .map((seg, idx) => {
      if (idx % 2 === 1) return seg;

      // 1. Convert \[...\] and \(...\) to $$...$$ and $...$
      const withDollarDelimiters = seg
        .replace(/\\\[([\s\S]*?)\\\]/g, (_m, inner: string) => `$$\n${inner.trim()}\n$$`)
        .replace(/\\\(([^()\n]*(?:\([^()\n]*\)[^()\n]*)*?)\\\)/g, (_m, inner: string) => {
          const trimmed = inner.trim();
          return trimmed ? `$${trimmed}$` : '';
        })
        // Also expand \ce{...} inside math spans so KaTeX never prints a red unknown \ce macro
        .replace(/\$\$\s*\\ce\{([^{}]+)\}\s*\$\$/g, (_m, inner: string) =>
          convertMhchemToUnicode(inner)
        )
        .replace(/\$\s*\\ce\{([^{}]+)\}\s*\$/g, (_m, inner: string) =>
          convertMhchemToUnicode(inner)
        );

      // 2. Outside valid $$...$$ and $...$ math blocks, convert stray bare LaTeX commands to Unicode
      const mathSegments = withDollarDelimiters.split(/(\$\$[\s\S]+?\$\$|\$[^$\n]+?\$)/g);
      return mathSegments
        .map((part, mIdx) => {
          if (mIdx % 2 === 1) {
            return part.replace(/\\ce\{([^{}]+)\}/g, (_m, inner: string) =>
              `\\text{${convertMhchemToUnicode(inner)}}`
            );
          }
          return replaceBareLatexSymbols(part);
        })
        .join('');
    })
    .join('');
}

function BaseMarkdown({ content }: { content: string }) {
  const prepared = useMemo(() => normalizeMathDelimiters(content), [content]);
  return (
    <ReactMarkdown
      remarkPlugins={REMARK_PLUGINS}
      rehypePlugins={REHYPE_PLUGINS}
      components={{
        code({ className, children, ...props }) {
          const match = /language-(\w+)/.exec(className || '');
          const text = String(children).replace(/\n$/, '');
          const isBlock = Boolean(match) || text.includes('\n');

          if (isBlock) {
            return <CodeBlock language={match?.[1]}>{text}</CodeBlock>;
          }

          return (
            <code
              className="rounded border border-slate-200 bg-slate-200/70 px-1.5 py-0.5 font-mono text-[0.86em] text-sky-700 dark:border-slate-700/60 dark:bg-slate-800/90 dark:text-sky-300"
              {...props}
            >
              {children}
            </code>
          );
        },
        pre({ children }: { children?: ReactNode }) {
          return <>{children}</>;
        },
        table({ children }: { children?: ReactNode }) {
          return (
            <div className="my-4 overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
              <table>{children}</table>
            </div>
          );
        },
      }}
    >
      {prepared}
    </ReactMarkdown>
  );
}

function InlineMarkdown({ content }: { content: string }) {
  const prepared = useMemo(() => normalizeMathDelimiters(content), [content]);
  return (
    <ReactMarkdown
      remarkPlugins={REMARK_PLUGINS}
      rehypePlugins={REHYPE_PLUGINS}
      components={{
        p({ children }) {
          return <>{children}</>;
        },
      }}
    >
      {prepared}
    </ReactMarkdown>
  );
}

interface MarkdownRendererProps {
  content: string;
  isStreaming?: boolean;
}

export function MarkdownRenderer({ content, isStreaming = false }: MarkdownRendererProps) {
  const [checkedIngredients, setCheckedIngredients] = useState<Record<string, boolean>>({});
  const [lightbox, setLightbox] = useState<{ src: string; caption: string } | null>(null);

  useEffect(() => {
    if (!lightbox) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightbox(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightbox]);

  const displayContent = useMemo(() => {
    if (!content) return '';
    return isStreaming ? content.replace(PARTIAL_FOOD_TOKEN_TAIL, '') : content;
  }, [content, isStreaming]);

  const hasFoodTokens = useMemo(
    () => /\{\{food:(dish|step)\|[^|}\n]+/i.test(displayContent),
    [displayContent]
  );

  const recipeBlocks = useMemo(() => {
    if (!hasFoodTokens) return null;
    return parseVisualRecipe(displayContent);
  }, [displayContent, hasFoodTokens]);

  if (!recipeBlocks) {
    return (
      <div className="nexa-markdown">
        <BaseMarkdown content={displayContent} />
      </div>
    );
  }

  const toggleIngredient = (key: string) => {
    setCheckedIngredients((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <div className="nexa-markdown space-y-4">
      {recipeBlocks.map((block, bIdx) => {
        if (block.type === 'markdown') {
          return (
            <div key={`md-${bIdx}`}>
              <BaseMarkdown content={block.text} />
            </div>
          );
        }

        if (block.type === 'meta') {
          return (
            <div
              key={`meta-${bIdx}`}
              className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-y border-slate-200 py-2.5 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-300 tabular-nums"
            >
              {block.parts.map((part, pIdx) => (
                <span key={pIdx} className="inline-flex items-center gap-1.5">
                  {pIdx > 0 && (
                    <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                      ·
                    </span>
                  )}
                  <InlineMarkdown content={part} />
                </span>
              ))}
            </div>
          );
        }

        if (block.type === 'hero') {
          return (
            <FoodHeroPreview
              key={`hero-${bIdx}-${block.token.query}-${block.token.variant}`}
              token={block.token}
              onZoom={(src, caption) => setLightbox({ src, caption })}
            />
          );
        }

        if (block.type === 'ingredients') {
          return (
            <section
              key={`ing-${bIdx}`}
              className="rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:p-5 dark:border-slate-800 dark:bg-[#0f1626]"
            >
              <div className="mb-3 flex items-center justify-between gap-2 border-b border-slate-200/80 pb-2.5 dark:border-slate-800">
                <h2 className="!m-0 !border-0 !p-0 text-base font-semibold text-slate-900 dark:text-slate-50">
                  {block.heading}
                </h2>
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Tap to check off
                </span>
              </div>
              <div className="space-y-1.5">
                {block.entries.map((entry, eIdx) => {
                  if (entry.kind === 'group') {
                    return (
                      <p
                        key={`grp-${eIdx}`}
                        className="!mb-1 !mt-3 first:!mt-0 text-xs font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-400"
                      >
                        {entry.text}
                      </p>
                    );
                  }
                  const itemKey = `${bIdx}-${eIdx}`;
                  const isChecked = Boolean(checkedIngredients[itemKey]);
                  return (
                    <label
                      key={itemKey}
                      className="flex cursor-pointer items-start gap-2.5 rounded-lg px-1.5 py-1 text-sm leading-relaxed transition-colors hover:bg-slate-200/50 dark:hover:bg-white/5"
                    >
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => toggleIngredient(itemKey)}
                        className="sr-only"
                      />
                      <span
                        className={`mt-1 flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors ${
                          isChecked
                            ? 'border-emerald-600 bg-emerald-600 text-white dark:border-emerald-500 dark:bg-emerald-500'
                            : 'border-slate-300 bg-white dark:border-slate-600 dark:bg-slate-900'
                        }`}
                        aria-hidden="true"
                      >
                        {isChecked && <Check className="h-2.5 w-2.5 stroke-[3]" />}
                      </span>
                      <span
                        className={`flex-1 transition-colors ${
                          isChecked
                            ? 'text-slate-400 line-through dark:text-slate-500'
                            : 'text-slate-800 dark:text-slate-200'
                        }`}
                      >
                        <InlineMarkdown content={entry.text} />
                      </span>
                    </label>
                  );
                })}
              </div>
            </section>
          );
        }

        if (block.type === 'instructions') {
          return (
            <section key={`steps-${bIdx}`} className="pt-1">
              <h2 className="!mt-2 !mb-3.5">{block.heading}</h2>
              <ol className="!m-0 !list-none !p-0 divide-y divide-slate-200/80 dark:divide-slate-800/80">
                {block.steps.map((step, sIdx) => (
                  <li
                    key={`step-${sIdx}`}
                    className="!m-0 flex items-start gap-3.5 py-3.5 first:pt-1 last:pb-1"
                  >
                    <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-amber-100 text-xs font-semibold text-amber-800 tabular-nums dark:bg-amber-500/20 dark:text-amber-300">
                      {step.num}
                    </span>
                    <div className="min-w-0 flex-1 text-[0.95rem] leading-relaxed text-slate-800 dark:text-slate-200">
                      <BaseMarkdown content={step.text} />
                    </div>
                    {step.photo && (
                      <FoodStepThumbnail
                        token={step.photo}
                        onZoom={(src, caption) => setLightbox({ src, caption })}
                      />
                    )}
                  </li>
                ))}
              </ol>
            </section>
          );
        }

        const isTips = block.variant === 'tips';
        return (
          <section
            key={`call-${bIdx}`}
            className={`rounded-2xl border p-4 sm:p-5 ${
              isTips
                ? 'border-amber-200/90 bg-amber-50/75 dark:border-amber-500/25 dark:bg-[#191610]'
                : 'border-sky-200/90 bg-sky-50/75 dark:border-sky-500/25 dark:bg-[#0d1726]'
            }`}
          >
            <div className="mb-2.5 flex items-center gap-2">
              {isTips ? (
                <Lightbulb className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              ) : (
                <UtensilsCrossed className="h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
              )}
              <h2 className="!m-0 !border-0 !p-0 text-sm font-semibold text-slate-900 dark:text-slate-100">
                {block.heading}
              </h2>
            </div>
            <ul className="!m-0 space-y-1.5 !pl-5 text-sm leading-relaxed text-slate-700 dark:text-slate-200">
              {block.items.map((item, iIdx) => (
                <li key={iIdx} className="!m-0">
                  <InlineMarkdown content={item} />
                </li>
              ))}
            </ul>
          </section>
        );
      })}

      {lightbox && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label={lightbox.caption}
          onClick={() => setLightbox(null)}
        >
          <div
            className="relative w-full max-w-2xl overflow-hidden rounded-2xl border border-slate-700/80 bg-[#0b1120] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setLightbox(null)}
              aria-label="Close photo preview"
              className="absolute right-3 top-3 z-10 inline-flex h-9 w-9 items-center justify-center rounded-xl bg-slate-950/70 text-white transition-colors hover:bg-slate-900 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
            <img
              src={lightbox.src}
              alt={lightbox.caption}
              className="max-h-[75vh] w-full object-contain bg-slate-950"
            />
            {lightbox.caption && (
              <div className="border-t border-slate-800 px-4 py-3 text-sm font-medium text-slate-100">
                {lightbox.caption}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
