export type ImageStyleId =
  | 'pixel_art'
  | 'anime'
  | 'cartoon'
  | 'sketch'
  | 'watercolor'
  | 'oil_painting'
  | '3d_render'
  | 'logo_vector'
  | 'realistic'
  | 'auto';

export interface ImageStyleDirective {
  id: ImageStyleId;
  label: string;
  enhancementHint: string;
  qualitySuffix: string;
  negativePrompt: string;
  denoisingStrength: number;
  hordePreferredRegex?: RegExp;
}

const STYLE_PATTERNS: Array<{ id: ImageStyleId; regex: RegExp }> = [
  {
    id: 'pixel_art',
    regex: /\b(?:pixel\s*art|pixelated|pixel[\s-]*style|8[\s-]*bit|16[\s-]*bit|32[\s-]*bit|retro\s+(?:game\s+)?sprite|voxel\s+pixel)\b|पिक्सेल\s*आर्ट|पिक्सेल/i,
  },
  {
    id: 'anime',
    regex: /\b(?:anime|manga|ghibli|studio\s+ghibli|chibi|japanese\s+animation|cel[\s-]*shaded)\b|एनीमे|एनिमे|मांगा/i,
  },
  {
    id: 'cartoon',
    regex: /\b(?:cartoon|cartoonish|comic\s+book|comic\s+style|caricature|pixar(?:\s+style)?|disney(?:\s+style)?|toon|animated\s+style)\b|कार्टून|कॉमिक/i,
  },
  {
    id: 'sketch',
    regex: /\b(?:pencil\s+sketch|charcoal\s+(?:sketch|drawing)|graphite\s+(?:sketch|drawing)|ink\s+drawing|line\s+art|hand[\s-]*drawn|doodle|sketch|drawing)\b|पेंसिल\s*स्केच|स्केच|रेखाचित्र|पेंसिल/i,
  },
  {
    id: 'watercolor',
    regex: /\b(?:watercolor|watercolour|aquarelle|gouache)\b|वॉटरकलर|जल\s*रंग/i,
  },
  {
    id: 'oil_painting',
    regex: /\b(?:oil\s+painting|acrylic\s+painting|canvas\s+painting|oil\s+paint|impasto|impressionist\s+painting|painting)\b|ऑयल\s*पेंटिंग|पेंटिंग/i,
  },
  {
    id: 'logo_vector',
    regex: /\b(?:logo|flat\s+vector|vector\s+art|vector\s+illustration|app\s+icon|minimalist\s+icon|emblem|monogram|badge\s+design)\b|लोगो|वेक्टर/i,
  },
  {
    id: '3d_render',
    regex: /\b(?:3d\s+render|3d\s+model|3d\s+style|3d\s+art|3d\s+illustration|isometric\s+3d|clay\s+render|low[\s-]*poly|blender|octane\s+render|unreal\s+engine|cgi|3d)\b|3डी|थ्रीडी/i,
  },
  {
    id: 'realistic',
    regex: /\b(?:photorealistic|hyperrealistic|ultra[\s-]*realistic|realistic|real[\s-]*life|dslr|raw\s+photo|asli\s+photo|real\s+photo|photograph)\b|रियलिस्टिक|फोटोरियलिस्टिक|असली\s*फोटो/i,
  },
];

const STYLE_DIRECTIVES: Record<ImageStyleId, ImageStyleDirective> = {
  pixel_art: {
    id: 'pixel_art',
    label: 'Pixel Art',
    enhancementHint:
      'crisp retro pixel art, distinct visible square pixels, clean pixel edges, limited cohesive color palette, classic 16-bit game art style',
    qualitySuffix: 'pixel art, sharp crisp pixels, clean sprite composition',
    negativePrompt:
      'photorealistic, photograph, realistic photo, smooth airbrushed gradients, anti-aliased blur, 3d cgi, watermark, signature, low quality',
    denoisingStrength: 0.68,
    hordePreferredRegex: /(pixel|dreamshaper|rev|anime|majic|deliberate)/i,
  },
  anime: {
    id: 'anime',
    label: 'Anime',
    enhancementHint:
      'high-quality anime illustration, crisp clean lineart, expressive cel shading, vibrant harmonious colors, detailed stylized backgrounds',
    qualitySuffix: 'anime style, clean lineart, cel shading',
    negativePrompt:
      'photorealistic, real photo, live action, 3d render, blurry, deformed, bad anatomy, watermark, text, logo',
    denoisingStrength: 0.66,
    hordePreferredRegex: /(anime|counterfeit|anything|majic|dreamshaper|pastel|meina|ghostmix|abyss)/i,
  },
  cartoon: {
    id: 'cartoon',
    label: 'Cartoon',
    enhancementHint:
      'charming polished cartoon illustration, bold clean outlines, expressive shapes, playful vibrant colors, crisp stylized shading',
    qualitySuffix: 'cartoon style, clean outlines, vibrant stylized illustration',
    negativePrompt:
      'photorealistic, photograph, gritty realism, blurry, distorted, bad anatomy, watermark, text, logo',
    denoisingStrength: 0.66,
    hordePreferredRegex: /(dreamshaper|cartoon|disney|pixar|revanimated|majic|deliberate)/i,
  },
  sketch: {
    id: 'sketch',
    label: 'Pencil Sketch',
    enhancementHint:
      'hand-drawn pencil sketch on textured off-white paper, delicate graphite linework, natural cross-hatching shadows, artistic monochrome shading',
    qualitySuffix: 'pencil sketch, clean graphite linework, textured paper',
    negativePrompt:
      'photograph, photorealistic, glossy 3d render, neon colors, blurry, messy smudge, watermark, text, logo',
    denoisingStrength: 0.68,
    hordePreferredRegex: /(deliberate|dreamshaper|sketch|ink|rev|sdxl|albedobase)/i,
  },
  watercolor: {
    id: 'watercolor',
    label: 'Watercolor',
    enhancementHint:
      'expressive watercolor painting on cold-press cotton paper, soft translucent washes, delicate pigment bleeds, gentle painterly brushwork',
    qualitySuffix: 'watercolor painting, soft pigment washes, textured paper',
    negativePrompt:
      'photograph, photorealistic, harsh plastic 3d, flat digital vector, blurry, watermark, text, logo',
    denoisingStrength: 0.66,
    hordePreferredRegex: /(dreamshaper|deliberate|watercolor|pastel|albedobase|sdxl)/i,
  },
  oil_painting: {
    id: 'oil_painting',
    label: 'Oil Painting',
    enhancementHint:
      'classic oil painting on woven canvas, rich visible brushstrokes, layered painterly texture, warm atmospheric depth and color harmony',
    qualitySuffix: 'oil painting, textured brushstrokes, rich canvas detail',
    negativePrompt:
      'photograph, flat digital vector, cartoon, blurry, plastic look, watermark, text, logo',
    denoisingStrength: 0.66,
    hordePreferredRegex: /(dreamshaper|deliberate|juggernaut|albedobase|sdxl)/i,
  },
  logo_vector: {
    id: 'logo_vector',
    label: 'Vector / Logo',
    enhancementHint:
      'clean minimalist flat vector graphic design, crisp geometric shapes, balanced negative space, solid cohesive colors on a clean background',
    qualitySuffix: 'flat vector design, crisp clean edges, minimal uncluttered composition',
    negativePrompt:
      'photorealistic, photograph, noisy texture, messy background, blurry, deformed, extra text artifacts, watermark',
    denoisingStrength: 0.68,
    hordePreferredRegex: /(vector|flat|albedobase|sdxl|dreamshaper|deliberate)/i,
  },
  '3d_render': {
    id: '3d_render',
    label: '3D Render',
    enhancementHint:
      'polished 3D CGI render, physically based materials, clean soft studio global illumination, crisp depth and smooth sculpted geometry',
    qualitySuffix: '3D render, global illumination, detailed materials, sharp focus',
    negativePrompt:
      'flat 2d sketch, blurry, lowres, jpeg artifacts, distorted, deformed, watermark, text, logo',
    denoisingStrength: 0.65,
    hordePreferredRegex: /(dreamshaper|revanimated|juggernaut|albedobase|sdxl|deliberate)/i,
  },
  realistic: {
    id: 'realistic',
    label: 'Realistic',
    enhancementHint:
      'authentic realistic photography, natural lighting, true-to-life textures and proportions, balanced exposure, sharp camera focus',
    qualitySuffix: 'realistic, natural lighting, crisp focus, rich authentic texture',
    negativePrompt:
      'cartoon, anime, illustration, drawing, painting, blurry, lowres, distorted, deformed, bad anatomy, watermark, text, logo',
    denoisingStrength: 0.52,
    hordePreferredRegex: /(realistic|epicrealism|juggernaut|cyberrealistic|albedobase|icbinp|photon|realvis)/i,
  },
  auto: {
    id: 'auto',
    label: 'Auto',
    enhancementHint: '',
    qualitySuffix: '',
    negativePrompt:
      'blurry, low quality, lowres, jpeg artifacts, distorted, deformed, watermark, signature',
    denoisingStrength: 0.56,
  },
};

export function detectRequestedImageStyle(prompt: string): ImageStyleDirective {
  const cleaned = (prompt || '').trim();
  if (!cleaned) return STYLE_DIRECTIVES.auto;

  // Match explicitly requested styles strictly in priority order
  for (const entry of STYLE_PATTERNS) {
    if (entry.regex.test(cleaned)) {
      return STYLE_DIRECTIVES[entry.id];
    }
  }
  return STYLE_DIRECTIVES.auto;
}

const ARCH_SUBJECT_REGEX =
  /\b(?:architecture|architectural|building|house|home|villa|bungalow|mansion|apartment|flat|room|bedroom|living\s*room|kitchen|bathroom|washroom|office|lobby|balcony|terrace|garden|courtyard|patio|facade|elevation|exterior|interior|floor\s*plan|bunglow|ghar|makaan|kamra|rasoi|mandir)\b|घर|मकान|कमरा|विला|इंटीरियर|एक्सटीरियर|रसोई/i;

export function isPromptAboutArchitecture(prompt: string): boolean {
  return ARCH_SUBJECT_REGEX.test(prompt || '');
}
