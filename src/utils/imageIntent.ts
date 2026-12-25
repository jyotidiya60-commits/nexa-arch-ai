import type { ImageAspectRatio } from '../types/chat';

export interface DetectedImageIntent {
  isImageRequest: boolean;
  isEditRequest?: boolean;
  suggestedAspectRatio?: ImageAspectRatio;
}

export interface ImageIntentOptions {
  hasAttachments?: boolean;
}

const QUESTION_HOW_WHAT_EXCLUDE_REGEX =
  /^\s*(?:how\s+(?:do|can|to|should|would|is|are)|what\s+(?:is|are|makes|does|kind|type|software|app|tool|ai)|why\s+(?:do|does|is|are|should)|which\s+(?:app|tool|software|ai|model|is|are)|when\s+(?:to|should|do)|where\s+(?:can|do|to)|who\s+(?:made|created|painted|drew|designed)|tell\s+me\s+(?:about|how|what)|explain\s+(?:how|what|why|the|this)|describe\s+(?:how|what|why|this)|analyze\s+|analyse\s+|review\s+|critique\s+|read\s+(?:this|the)|solve\s+|check\s+(?:if|this)|tips\s+(?:for|to|on)|guide\s+(?:to|for|on)|steps\s+(?:to|for)|best\s+(?:way|app|tool|software|prompt)|difference\s+between|can\s+you\s+explain|could\s+you\s+explain|compare\s+|list\s+(?:some|the|of)|give\s+me\s+(?:tips|ideas|examples|a\s+list|steps|advice|notes|suggestions|prompts))\b/i;

const NON_VISUAL_TASK_EXCLUDE_REGEX =
  /\b(?:code|coding|program|script|function|class|component|api|endpoint|backend|frontend|database|schema|sql|query|regex|algorithm|html|css|javascript|typescript|python|java|c\+\+|react|nextjs|node\.?js|website|web\s*app|webapp|mobile\s*app|app|software|bot|chatbot|json|xml|csv|yaml|markdown|email|mail|letter|essay|article|blog|post|caption|bio|story|novel|poem|poetry|song|lyrics|rap|joke|speech|script|dialogue|paragraph|sentence|summary|notes?|study\s*notes?|revision\s*notes?|cheat\s*sheet|flashcards?|quiz|mcqs?|questions?|answers?|worksheet|assignment|homework|lesson\s*plan|syllabus|curriculum|rubric|timetable|schedule|calendar|routine|plan|roadmap|strategy|proposal|pitch|presentation|slides?|ppt|pdf|document|doc|report|resume|cv|cover\s*letter|invoice|budget|spreadsheet|excel|table|checklist|to[\s-]?do|list|outline|ideas?|names?|titles?|slogans?|taglines?|hashtags?|password|prompt|prompts|translation|translate|grammar|math|equation|proof|formula|calculation|experiment|conclusion|comparison|attention|interest|money|income|profit|business|startup|marketing|career|workout|diet|meal\s*plan|video|animation|reel|movie|audio|music|voice|podcast)\b/i;

const FOOD_RECIPE_EXCLUDE_REGEX =
  /\b(?:recipe|recipes|cook|cooking|bake|baking|roast|fry|grill|boil|simmer|steam|saute|sauté|marinate|ingredients?|biryani|pulao|paneer|dal|daal|roti|chapati|naan|paratha|dosa|idli|sambar|chutney|samosa|pakora|chaat|chole|rajma|tikka|masala|korma|curry|gravy|pasta|pizza|burger|sandwich|noodles|ramen|fried\s*rice|momos|maggi|soup|salad|omelette|omelet|pancake|cake|brownie|cookie|cookies|cheesecake|pudding|ice\s*cream|halwa|kheer|gulab\s*jamun|ladoo|jalebi|lassi|chai|tea|coffee|smoothie|shake|dish|meal|breakfast|lunch|dinner|snack|dessert|sabzi|khichdi|poha|upma)\b/i;

const EXPLICIT_VISUAL_NOUN_REGEX =
  /\b(?:images?|pics?|pictures?|photos?|photographs?|renders?|visuals?|visualizations?|visualisations?|illustrations?|drawings?|sketches?|paintings?|artworks?|art\s+piece|digital\s+art|concept\s+art|line\s+art|pixel\s+art|3d\s+(?:model|render|view|visual|design|scene|illustration)|portraits?|selfies?|wallpapers?|posters?|logos?|icons?|avatars?|banners?|thumbnails?|flyers?|brochures?|stickers?|emojis?|cartoons?|anime|comics?|infographics?|diagrams?|blueprints?|elevations?|facades?|floor\s*plans?|mockups?|collages?|graphics?|scenes?|landscapes?|cityscapes?|doll|dolls)\b/i;

const VISUAL_ACTION_VERB_REGEX =
  /\b(?:create|generate|gen|make|draw|sketch|paint|render|design|illustrate|visualize|visualise|craft|produce|build|show|give|send|need|want|turn\s+this\s+into|imagine|depict|pic\s+of|convert|transform|restyle|edit|remix)\b/i;

// Unmistakably visual drawing/rendering verbs at the start of a request (even with arbitrary subjects)
const STRONG_ART_VERB_START_REGEX =
  /^\s*(?:(?:please|plz|pls|hey|hi|nexa|can\s+you|could\s+you|will\s+you|would\s+you|i\s+want\s+you\s+to|i'?d\s+like\s+you\s+to|just)\s+)*(?:draw|sketch|paint|render|illustrate|visualize|visualise|generate\s+(?:an?\s+|me\s+an?\s+)?(?:image|pic|picture|photo|render|visual|drawing|illustration|artwork|painting|portrait|wallpaper|poster|logo|icon|avatar|diagram|scene|doll))\b/i;

// Explicit verb + visual noun anywhere in a short/medium prompt
const VERB_WITH_VISUAL_NOUN_REGEX =
  /\b(?:create|generate|make|draw|sketch|paint|render|design|illustrate|visualize|visualise|produce|craft|show\s+me|give\s+me|send\s+me|i\s+want|i\s+need|build)\b[\s\S]{0,42}\b(?:images?|pics?|pictures?|photos?|photographs?|renders?|visuals?|visualizations?|visualisations?|illustrations?|drawings?|sketches?|paintings?|artworks?|art\s+piece|digital\s+art|concept\s+art|3d\s+(?:render|view|visual|house|villa|room|interior|exterior|building|model|scene)|portraits?|wallpapers?|posters?|logos?|icons?|avatars?|banners?|thumbnails?|flyers?|stickers?|cartoons?|infographics?|diagrams?|blueprints?|elevations?|floor\s*plans?|mockups?|collages?|graphics?|scenes?|doll|dolls)\b/i;

// Reverse order: "modern villa image generate", "cute cat picture please"
const VISUAL_NOUN_WITH_ACTION_REGEX =
  /\b(?:images?|pics?|pictures?|photos?|renders?|visuals?|illustrations?|drawings?|sketches?|paintings?|artworks?|wallpapers?|posters?|logos?|icons?|avatars?|banners?|thumbnails?|diagrams?|doll|dolls)\b[\s\S]{0,28}\b(?:create|generate|make|draw|sketch|paint|render|design|banao|bana\s*do|bana\s*de|karo|kar\s*do)\b/i;

// Direct visual phrase requests like "create a cute puppy for me", "make me a realistic dragon"
const CREATE_SHORT_SUBJECT_REGEX =
  /^\s*(?:(?:please|plz|pls|hey|can\s+you|could\s+you)\s+)*(?:make|create|generate|build)\s+(?:me\s+)?(?:a|an)\s+(?!(?:list|table|chart|plan|note|notes|quiz|test|summary|poem|story|song|code|script|app|website|site|program|email|letter|resume|cv|report|essay|sentence|paragraph|recipe|cake|meal|dish|breakfast|lunch|dinner|drink|tea|coffee|chai|idea|name|title|bio|caption|speech|presentation|slide|schedule|routine|timetable|roadmap|guide|guidebook|tutorial|budget|password|formula|proof|function|class|api|database|bot|game|file|folder|zip|link|copy|draft|prompt|reply|message|response|joke|riddle|question|answer|explanation|comparison|difference|review|checklist|workout|diet|account|profile|mistake|decision|choice|habit|friend|wish|call|move|living|promise|deal|bet|guess|point|effort|excuse|exception|appointment|change|difference|suggestion|goal|memory|balance|team|group|meeting|folder|channel|server|project)\b)[a-z0-9\s,'"-]{2,70}(?:\s+for\s+me|\s+of\s+[a-z0-9\s,'"-]{2,40})?$/i;

const VISUAL_OBJECT_OR_FOR_ME_CUE_REGEX =
  /\b(?:for\s+me|cute|realistic|photorealistic|pixel\s*art|8[\s-]*bit|16[\s-]*bit|3d|minimalist|luxury|futuristic|modern|vintage|cartoon|anime|manga|ghibli|aesthetic|colorful|colourful|cozy|beautiful|cyberpunk|fantasy|watercolor|watercolour|oil\s+painting|pencil|sketch|digital|neon|pastel|minimal|concept|cinematic|hd|4k|8k|house|home|villa|room|bedroom|kitchen|castle|car|cat|dog|puppy|kitten|robot|dragon|flower|flowers|tree|mountain|sunset|city|doll|toy|character|dress|outfit|poster|logo|card|wallpaper|portrait|banner|icon|avatar)\b|\b(?:make|create)\s+me\s+an?\b/i;

// Architectural/interior/product design phrases when user asks to "design a <physical space/item>"
const DESIGN_PHYSICAL_OBJECT_REGEX =
  /^\s*(?:(?:please|plz|pls|hey|can\s+you|could\s+you)\s+)*design\s+(?:me\s+)?(?:a|an|my|the)\s+[\w\s,'"-]{0,35}\b(?:villa|house|home|building|facade|elevation|exterior|interior|bedroom|living\s*room|kitchen|bathroom|office|studio|room|balcony|terrace|garden|courtyard|patio|cafe|restaurant|shop|store|hotel|lobby|logo|poster|banner|flyer|card|invite|invitation|cover|thumbnail|t-?shirt|hoodie|dress|outfit|shoe|watch|chair|sofa|dining\s+table|coffee\s+table|study\s+table|lamp|car|bike|robot|character|mascot|doll|toy|castle|bridge|park|temple)\b/i;

// Hindi / Hinglish visual creation patterns (supports pixel art, anime, cartoon, sketch, etc.)
const HINDI_HINGLISH_IMAGE_REGEX =
  /(?:\b(?:image|photo|pic|picture|tasveer|tasvir|chitra|drawing|sketch|poster|logo|wallpaper|render|doll|ghar|villa|room|scene|anime|cartoon|pixel\s*art|painting|portrait|avatar)\b[\s\S]{0,32}\b(?:banao|bana\s*do|bana\s*de|banaye|banayen|generate\s*karo|draw\s*karo|dikhao|dikha\s*do|create\s*karo|badal\s*do|kar\s*do|karo)\b)|(?:(?:इमेज|फोटो|फ़ोटो|तस्वीर|चित्र|पिक्चर|ड्राइंग|स्केच|पोस्टर|लोगो|वॉलपेपर|गुड़िया|एनीमे|कार्टून|पेंटिंग|पिक्सेल)[\s\S]{0,24}(?:बनाओ|बना\s*दो|बना\s*दे|बनाएं|बनाएँ|दिखाओ|दिखा\s*दो|जेनरेट\s*करो|बदलो|बदल\s*दो|कर\s*दो))/i;

// Natural edit / restyle / transform patterns when an image IS attached
const ATTACHMENT_EDIT_INTENT_REGEX =
  /\b(?:edit|restyle|transform|convert|turn\s+(?:this|it)|change\s+(?:the|its|this|my|her|his|background|bg|color|colour|hair|eyes?|dress|outfit|shirt|clothes|sky|lighting|style|wall|walls|floor|mood|weather|outfit)|replace\s+(?:the|this|background|bg|sky)|remove\s+(?:the|this|background|bg)|add\s+(?:a|an|some|the)|put\s+(?:a|an|some)|swap\s+(?:the|this)|colorize|colourise|recolor|recolour|repaint|renovate|redesign|enhance\s+(?:this|the)\s*(?:photo|image|pic|picture|lighting|quality)?|upscale|blur\s+(?:the\s+)?background|in\s+(?:anime|cartoon|pixel\s*art|8[\s-]*bit|16[\s-]*bit|sketch|pencil|watercolor|watercolour|oil\s+painting|3d|realistic|ghibli|cyberpunk|vintage|noir|minimalist|vector|ink)\s*(?:style)?|make\s+(?:this|it)\s+(?:look\s+)?(?:like\s+|into\s+|more\s+)?(?:anime|cartoon|pixel|sketch|realistic|3d|vintage|brighter|darker|cinematic|modern|colorful|colourful|painted|watercolor|charcoal|minimal|cleaner|sharper|ghibli|black\s+and\s+white|b&w)|make\s+(?:the|her|his|my|its)\s+(?:hair|eyes?|skin|dress|shirt|jacket|clothes|outfit|shoes?|car|wall|walls|floor|sky|background|bg|lighting|flowers?|room)\s+[\w\s]{1,20}|isko|isse|is\s+photo|is\s+image|background\s+(?:change|badlo|hatao|remove)|rang\s+(?:badlo|change))\b|इसे|इसको|इस\s*फोटो|इस\s*इमेज|बदलो|बदल\s*दो|हटाओ|हटा\s*दो|जोड़ो|लगाओ|रंग\s*बदलो/i;

// Explicit text/analysis questions about an attached image stay in regular text chat
const ATTACHMENT_ANALYSIS_EXCLUDE_REGEX =
  /^\s*(?:what|where|when|who|why|how|which|is\s+this|are\s+these|can\s+you\s+(?:explain|tell|read|solve|describe|analyze|analyse|identify|translate|summarize|list|check|grade)|could\s+you\s+(?:explain|tell|read|solve|describe|analyze|analyse)|please\s+(?:explain|read|solve|describe|analyze|analyse|identify|translate|summarize)|explain|describe|analyze|analyse|identify|translate|summarize|read|solve|tell\s+me|check\s+this|rate\s+this|critique|review|what's)\b/i;

// Avoid triggering auto-image on very specific text-only intents like "design a logo palette" or "make a photo caption"
const TEXT_ABOUT_VISUAL_EXCLUDE_REGEX =
  /\b(?:caption|captions|hashtag|hashtags|alt\s*text|description\s+for|prompt\s+for|prompts\s+for|ideas?\s+for|color\s+codes?|hex\s+codes?|colour\s+names?|palette\s+names?|tips\s+for|how\s+to|tutorial|cost\s+of|price\s+of|meaning\s+of|size\s+of|dimensions?\s+of)\b/i;

export function detectAspectRatioFromPrompt(text: string): ImageAspectRatio | undefined {
  const lower = text.toLowerCase();
  if (
    /\b(?:16\s*:\s*9|widescreen|wide[\s-]*screen|landscape|youtube\s+thumbnail|desktop\s+wallpaper|banner|header\s+image|panoramic)\b/.test(
      lower
    )
  ) {
    return '16:9';
  }
  if (
    /\b(?:9\s*:\s*16|portrait|vertical|mobile\s+wallpaper|phone\s+wallpaper|story\s+image|instagram\s+story|reel\s+cover)\b/.test(
      lower
    )
  ) {
    return '9:16';
  }
  if (/\b(?:1\s*:\s*1|square|profile\s+pic|profile\s+picture|avatar|app\s+icon)\b/.test(lower)) {
    return '1:1';
  }
  return undefined;
}

/**
 * Detects whether a natural-language chat prompt (English, Hindi, or Hinglish)
 * is asking to generate, draw, design, render, edit, or restyle an image directly.
 */
export function detectImageGenerationIntent(
  rawText: string,
  options?: ImageIntentOptions
): DetectedImageIntent {
  const text = rawText.replace(/\s+/g, ' ').trim();
  if (!text || text.length < 4) {
    return { isImageRequest: false };
  }

  // Never intercept very long multi-paragraph prompts (usually study notes, code specs, or essays)
  if (text.length > 360 || rawText.split('\n').length > 4) {
    return { isImageRequest: false };
  }

  const hasAttachments = Boolean(options?.hasAttachments);

  // If the user explicitly asks to "write a prompt for an image" or "give me captions for a photo"
  if (TEXT_ABOUT_VISUAL_EXCLUDE_REGEX.test(text)) {
    return { isImageRequest: false };
  }

  // When an image is attached, detect natural edit / restyle / transform intents first
  if (hasAttachments) {
    if (
      !ATTACHMENT_ANALYSIS_EXCLUDE_REGEX.test(text) &&
      (ATTACHMENT_EDIT_INTENT_REGEX.test(text) ||
        HINDI_HINGLISH_IMAGE_REGEX.test(text) ||
        STRONG_ART_VERB_START_REGEX.test(text))
    ) {
      return {
        isImageRequest: true,
        isEditRequest: true,
        suggestedAspectRatio: detectAspectRatioFromPrompt(text),
      };
    }
  }

  // Explicit questions ("how to draw...", "what is a render...") stay in text chat
  if (QUESTION_HOW_WHAT_EXCLUDE_REGEX.test(text)) {
    return { isImageRequest: false };
  }

  // Always check explicit Hindi/Hinglish image generation patterns
  if (HINDI_HINGLISH_IMAGE_REGEX.test(text) && !FOOD_RECIPE_EXCLUDE_REGEX.test(text)) {
    return {
      isImageRequest: true,
      isEditRequest: hasAttachments || undefined,
      suggestedAspectRatio: detectAspectRatioFromPrompt(text),
    };
  }

  // Avoid matching "draw a conclusion", "draw attention", "draw a comparison", "draw a line between"
  if (
    /^\s*(?:please\s+)?draw\s+(?:a\s+|an\s+)?(?:conclusion|conclusions|comparison|comparisons|distinction|parallel|attention|blank|line\s+between|breath|inspiration)\b/i.test(
      text
    )
  ) {
    return { isImageRequest: false };
  }

  const hasExplicitVisualNoun = EXPLICIT_VISUAL_NOUN_REGEX.test(text);

  // Exclude cooking/recipe prompts unless user explicitly asks for an image/photo/render of the dish
  if (FOOD_RECIPE_EXCLUDE_REGEX.test(text) && !hasExplicitVisualNoun) {
    return { isImageRequest: false };
  }

  // Allow furniture design prompts like "design a modern dining table" before generic "table" exclusion
  if (DESIGN_PHYSICAL_OBJECT_REGEX.test(text)) {
    return {
      isImageRequest: true,
      isEditRequest: hasAttachments || undefined,
      suggestedAspectRatio: detectAspectRatioFromPrompt(text),
    };
  }

  // Exclude code/writing/study/business tasks unless user explicitly asks for a diagram/poster/logo/image/render
  if (NON_VISUAL_TASK_EXCLUDE_REGEX.test(text) && !hasExplicitVisualNoun) {
    return { isImageRequest: false };
  }

  const matched =
    VERB_WITH_VISUAL_NOUN_REGEX.test(text) ||
    VISUAL_NOUN_WITH_ACTION_REGEX.test(text) ||
    STRONG_ART_VERB_START_REGEX.test(text) ||
    (hasExplicitVisualNoun && VISUAL_ACTION_VERB_REGEX.test(text)) ||
    (CREATE_SHORT_SUBJECT_REGEX.test(text) && VISUAL_OBJECT_OR_FOR_ME_CUE_REGEX.test(text));

  if (!matched) {
    return { isImageRequest: false };
  }

  return {
    isImageRequest: true,
    isEditRequest: hasAttachments || undefined,
    suggestedAspectRatio: detectAspectRatioFromPrompt(text),
  };
}
