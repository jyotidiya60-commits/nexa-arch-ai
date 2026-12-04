export type PlanTierId = 'free' | 'pro' | 'advanced';
export type AssistantMode = 'arch' | 'general' | 'teacher';
export type MemoryCategory = 'profile' | 'style' | 'study' | 'preference';

export interface MemoryItem {
  id: string;
  fact: string;
  category: MemoryCategory;
  updatedAt: number;
}

export interface UserProfile {
  name: string;
  email: string;
  specialty: string;
  isSignedIn: boolean;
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

export interface GeneratedImage {
  id: string;
  mimeType: string;
  dataUrl: string;
  prompt: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  images?: AttachmentImage[];
  generatedImages?: GeneratedImage[];
  isGeneratingImage?: boolean;
  renderStatus?: string;
  createdAt: number;
  isError?: boolean;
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
    summary: 'Basic AI Chats & Standard Design Tips',
    features: [
      'Basic AI Chats & Standard Design Tips',
      'Room & exterior photo critique uploads',
      'General coding, writing & daily Q&A',
      'Saved local conversation history',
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
      'Unlimited Architectural & Interior Renders/Prompts',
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
      'Full 3D Concept Blueprints & spatial zoning',
      'Commercial Design Suite for multi-unit projects',
      'Early Access Features & experimental workflows',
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
    | 'exterior'
    | 'interior'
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
  ],
  arch: [
    {
      id: 'luxury-exterior-design',
      title: 'Luxury Exterior Design',
      subtitle: 'Modern villa facades, glass-wood elevations & curb appeal',
      greeting:
        'Tell me about your building or plot—what kind of exterior style do you have in mind?',
      category: 'exterior',
    },
    {
      id: 'modern-interior-design',
      title: 'Modern Interior Design',
      subtitle: 'Contemporary living rooms, ambient lighting & luxury decor',
      greeting: 'Which room are we transforming today, and what vibe do you love?',
      category: 'interior',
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
