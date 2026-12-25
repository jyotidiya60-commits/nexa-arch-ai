export type PlanTierId = 'free' | 'pro' | 'advanced';
export type AssistantMode = 'arch' | 'general' | 'teacher';
export type MemoryCategory = 'profile' | 'style' | 'study' | 'preference';
export type MemorySource = 'chat' | 'manual' | 'profile';

export interface MemoryItem {
  id: string;
  fact: string;
  category: MemoryCategory;
  updatedAt: number;
  sessionId?: string;
  sessionIds?: string[];
  source?: MemorySource;
}

export interface UserProfile {
  uid?: string;
  name: string;
  email: string;
  specialty: string;
  photoUrl?: string;
  isSignedIn: boolean;
  cloudSynced?: boolean;
  planTier: PlanTierId;
  isVip?: boolean;
}

export interface AttachmentImage {
  id: string;
  name: string;
  mimeType: string;
  data: string; // base64 without data URL prefix
  previewUrl: string;
}

export type ImageAspectRatio = '1:1' | '16:9' | '9:16';

export interface GeneratedImage {
  id: string;
  mimeType: string;
  dataUrl: string;
  prompt: string;
  aspectRatio?: ImageAspectRatio;
}

export interface VideoSceneBeat {
  timeRange: string;
  caption: string;
  visualCue: string;
  cameraMove: string;
}

export interface GeneratedVideo {
  id: string;
  title: string;
  prompt: string;
  enhancedPrompt: string;
  aspectRatio: '16:9' | '9:16' | '1:1';
  durationSeconds: number;
  cameraMotion: string;
  palette: [string, string, string];
  scenes: VideoSceneBeat[];
  videoUrl?: string | null;
  referencePreviewUrl?: string;
  isRenderingKeyframe?: boolean;
  mode: 'preview' | 'rendered';
  providerNote?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  images?: AttachmentImage[];
  generatedImages?: GeneratedImage[];
  generatedVideo?: GeneratedVideo;
  isGeneratingImage?: boolean;
  isGeneratingVideo?: boolean;
  requestKind?: 'text' | 'image' | 'video';
  requestAspectRatio?: ImageAspectRatio;
  renderStatus?: string;
  createdAt: number;
  isError?: boolean;
  feedback?: 'like' | 'dislike' | null;
}

export interface ChatSession {
  id: string;
  title: string;
  messages: ChatMessage[];
  updatedAt: number;
}

export interface PricingTier {
  id: PlanTierId;
  name: string;
  priceInr: string;
  cadence: string;
  audience: string;
  summary: string;
  features: string[];
  highlighted?: boolean;
}

export const PRICING_TIERS: PricingTier[] = [
  {
    id: 'free',
    name: 'Free Plan',
    priceInr: 'Rs 0',
    cadence: '/mo',
    audience: 'For personal exploration & everyday queries',
    summary: '40 messages & 5 images per 12-hour window',
    features: [
      '40 text messages every 12 hours (rolling window)',
      '5 image generations or uploads every 12 hours',
      'General AI, Arch & Design, and Teacher Studio modes',
      'Saved local conversation history & Smart Memory',
    ],
  },
  {
    id: 'pro',
    name: 'Pro Plan',
    priceInr: 'Rs 199',
    cadence: '/mo',
    audience: 'For active homeowners, designers & creators',
    summary: 'Unlimited Architectural & Interior Renders/Prompts + Priority Speed',
    highlighted: true,
    features: [
      'Unlimited text messages, renders & photo uploads',
      'Priority Speed across multi-turn sessions',
      'Detailed material schedules & lighting layers',
      'High-resolution photo design breakdowns',
    ],
  },
  {
    id: 'advanced',
    name: 'Advanced Plan',
    priceInr: 'Rs 499',
    cadence: '/mo',
    audience: 'For architecture studios & commercial teams',
    summary: 'Full 3D Concept Blueprints, Commercial Design Suite & Early Access Features',
    features: [
      'Unlimited chats, image renders & video previews',
      'Full 3D Concept Blueprints & spatial zoning',
      'Commercial Design Suite for multi-unit projects',
      'Priority architectural specification tables',
    ],
  },
];

export interface QuickStartPrompt {
  id: string;
  title: string;
  subtitle: string;
  greeting: string;
  category:
    | 'student'
    | 'movies'
    | 'health'
    | 'startup'
    | 'cooking'
    | 'interior-exterior'
    | 'colour'
    | 'floorplan'
    | 'landscape'
    | 'poetry'
    | 'prose'
    | 'grammar'
    | 'science';
}

export const QUICK_START_PROMPTS_BY_MODE: Record<AssistantMode, QuickStartPrompt[]> = {
  general: [
    {
      id: 'student-portion',
      title: 'Student Portion',
      subtitle: 'Exam prep, smart study notes, coding & concept breakdowns',
      greeting: "What's on your mind to study today?",
      category: 'student',
    },
    {
      id: 'movies-series',
      title: 'Movies & Series',
      subtitle: 'Hidden gems, plot theories & personalized watchlist picks',
      greeting:
        "What mood are you in? Tell me what kind of movie or series you'd like to watch!",
      category: 'movies',
    },
    {
      id: 'medical-health-guide',
      title: 'Medical & Health Guide',
      subtitle: 'General health info, wellness tips, fitness & nutrition guidance',
      greeting: 'Are you okay today? What happened—how can I help you?',
      category: 'health',
    },
    {
      id: 'creative-startup-lab',
      title: 'Creative & Startup Lab',
      subtitle: 'Unique business ideas, content scripts & smart life hacks',
      greeting: 'What awesome idea or project are we brainstorming today?',
      category: 'startup',
    },
    {
      id: 'cooking-recipes',
      title: 'Cooking & Recipes',
      subtitle: 'Quick everyday meals, Indian & global dishes, swaps & kitchen tips',
      greeting:
        "Hungry or planning a meal? Tell me what ingredients you have or what dish you're craving, and let's cook something delicious! 🍳",
      category: 'cooking',
    },
  ],
  arch: [
    {
      id: 'interior-exterior-design',
      title: 'Interior & Exterior Design',
      subtitle: 'Modern villa facades, contemporary rooms, ambient lighting & curb appeal',
      greeting:
        'Which space are we designing today—an interior room, an exterior facade, or both? Tell me your preferred style! ✨',
      category: 'interior-exterior',
    },
    {
      id: 'colour-selection',
      title: 'Colour Selection',
      subtitle: 'Wall paint palettes, exterior colour combos, Vastu tones & material finishes',
      greeting:
        "Tell me about your room or building and its natural lighting—let's pick the perfect colour palette! 🎨",
      category: 'colour',
    },
    {
      id: '3d-floor-plans-vastu',
      title: '3D Floor Plans & Vastu',
      subtitle: 'Smart spatial layouts, room zoning & Vastu-aligned blueprints',
      greeting: "Share your plot size or room requirements, and let's plan your layout!",
      category: 'floorplan',
    },
    {
      id: 'landscape-lighting-concepts',
      title: 'Landscape & Lighting Concepts',
      subtitle: 'Courtyard gardens, rooftop terraces & architectural lighting',
      greeting: 'What outdoor space or lighting mood would you like to design?',
      category: 'landscape',
    },
  ],
  teacher: [
    {
      id: 'teacher-poetry',
      title: 'Poetry',
      subtitle: 'Poetic devices, meter analysis, stanza explanations & creative verse',
      greeting: 'Which poem, stanza, or poetic device are we teaching today?',
      category: 'poetry',
    },
    {
      id: 'teacher-prose-literature',
      title: 'Prose & Literature',
      subtitle: 'Chapter summaries, character analysis, themes & lesson plans',
      greeting: 'Which chapter or story would you like lesson notes for?',
      category: 'prose',
    },
    {
      id: 'teacher-grammar-writing',
      title: 'Grammar & Writing',
      subtitle: 'Grammar rules, worksheets, sentence correction & essay rubrics',
      greeting: 'Which grammar topic or worksheet are we preparing today?',
      category: 'grammar',
    },
    {
      id: 'teacher-science-lab',
      title: 'Science & Lab',
      subtitle: 'Concept explanations, diagrams, experiments & quiz questions',
      greeting: 'Which science topic, experiment, or question paper can I help you with?',
      category: 'science',
    },
  ],
};
