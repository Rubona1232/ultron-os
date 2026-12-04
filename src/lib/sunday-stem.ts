import { createSundayStemMockupSvg, type SundayStemMotif } from '@/lib/svg-forge';
import { PipelineItem, ROOM_IDS } from '@/types/ultron';

export const SUNDAY_STEM_BRAND = 'Sunday & Stem';
export const SUNDAY_STEM_TAGLINE = 'Little luxuries for your everyday rituals';
export const CONTRIBUTION_TARGET = 0.45;

export const SUNDAY_STEM_PALETTE = {
  warmCream: '#F5F0E7',
  softSage: '#A4AE99',
  espresso: '#3D302B',
  mutedTerracotta: '#B77965',
  washedBlack: '#30302E',
} as const;

export interface SundayStemProduct {
  id: string;
  name: string;
  shortLabel: string;
  retail: number;
  maxCostCeiling: number;
  motif: SundayStemMotif;
  matchers: string[];
}

export interface SundayStemConcept {
  productId: string;
  slogan: string;
  title: string;
  description: string;
  seoTags: string[];
  focal: string;
  motif: SundayStemMotif;
}

export const SUNDAY_STEM_CATALOG: SundayStemProduct[] = [
  {
    id: 'garment-dyed-tee',
    name: 'Garment-Dyed Tee (Comfort Colors 1717)',
    shortLabel: 'Comfort Colors Tee',
    retail: 42,
    maxCostCeiling: 20.49,
    motif: 'dog-chair',
    matchers: ['comfort colors', '1717', 'garment-dyed tee', 'garment dyed tee'],
  },
  {
    id: 'heavyweight-crewneck',
    name: 'Heavyweight Crewneck (Lane Seven LS14004)',
    shortLabel: 'Heavyweight Crewneck',
    retail: 72,
    maxCostCeiling: 35.34,
    motif: 'croissant-reformer',
    matchers: ['lane seven', 'ls14004', 'heavyweight crewneck', 'crewneck'],
  },
  {
    id: 'heavy-canvas-tote',
    name: 'Heavy Canvas Tote',
    shortLabel: 'Canvas Tote',
    retail: 38,
    maxCostCeiling: 18.5,
    motif: 'books-botanical',
    matchers: ['heavy canvas tote', 'canvas tote'],
  },
  {
    id: 'soy-candle-9oz',
    name: '9oz Soy Candle (Candlebuilders)',
    shortLabel: '9oz Soy Candle',
    retail: 44,
    maxCostCeiling: 21.48,
    motif: 'moon-label',
    matchers: ['candlebuilders', 'soy candle', '9oz soy'],
  },
  {
    id: 'iced-coffee-glass',
    name: '16oz Iced Coffee Glass (Printed Mint)',
    shortLabel: '16oz Iced Coffee Glass',
    retail: 44,
    maxCostCeiling: 21.48,
    motif: 'iced-drink',
    matchers: ['printed mint', 'iced coffee glass', 'iced coffee', 'coffee glass'],
  },
];

export const SUNDAY_STEM_DROP_ONE: SundayStemConcept[] = [
  {
    productId: 'garment-dyed-tee',
    slogan: 'My Dog Is My Plus One.',
    title: 'My Dog Is My Plus One. Comfort Colors Dog Mom Tee',
    description:
      'Garment-dyed Comfort Colors 1717 tee for the woman whose plus-one already has a leash and a favorite café chair. Espresso continuous-line dog on warm cream, vintage serif, nothing extra. Heavyweight cotton with a quiet hand-feel for patio mornings, errands, and the couch after. A little luxury for people who dress like the day is soft on purpose.',
    seoTags: [
      'dog mom shirt',
      'comfort colors dog tee',
      'plus one dog shirt',
      'minimalist dog lover gift',
      'sunday and stem tee',
      'cafe dog mom gift',
    ],
    focal: 'a tiny continuous-line dog seated beside a café chair',
    motif: 'dog-chair',
  },
  {
    productId: 'heavyweight-crewneck',
    slogan: 'Pilates, Then Pastries.',
    title: 'Pilates, Then Pastries. Heavyweight Crewneck Sweatshirt',
    description:
      'Heavyweight Lane Seven crewneck for the morning that starts on the reformer and ends with something flaky. One minimal croissant sits above a single curved line, espresso on cream. The fleece is substantial, the joke is soft, and it leaves the studio looking like it meant to. A quiet luxury for women who take their wellness and their pastry seriously.',
    seoTags: [
      'pilates sweatshirt',
      'wellness crewneck',
      'lane seven sweatshirt',
      'pastry lover gift',
      'minimalist pilates shirt',
      'sunday and stem crewneck',
    ],
    focal: 'a minimal croissant above a single curved reformer-inspired line',
    motif: 'croissant-reformer',
  },
  {
    productId: 'heavy-canvas-tote',
    slogan: 'My Weekend Is Fully Booked.',
    title: 'My Weekend Is Fully Booked. Bookish Canvas Tote',
    description:
      'Heavy canvas tote for the Saturday that was never going to be productive in the practical sense. Three uneven book spines and a tiny botanical sprig, printed in espresso on natural canvas. Roomy enough for the library stack, the market stems, and the novel you will finish on the couch. Witty, quiet, and meant to be carried all weekend.',
    seoTags: [
      'book lover tote bag',
      'reading canvas tote',
      'weekend book bag',
      'botanical book tote',
      'literary gift for her',
      'sunday and stem tote',
    ],
    focal: 'three uneven book spines with a tiny botanical sprig',
    motif: 'books-botanical',
  },
  {
    productId: 'soy-candle-9oz',
    slogan: 'Cancelled Plans, Excellent Evening.',
    title: 'Cancelled Plans, Excellent Evening. 9oz Soy Candle',
    description:
      'Nine-ounce soy candle poured for the night you stayed in on purpose. The apothecary label wears a fine double border and a tiny crescent moon, espresso on cream. A clean burn in an unfussy vessel that belongs beside the houseplant and the paperback. For cozy nights, cancelled plans, and the excellent evening that follows.',
    seoTags: [
      'cozy night candle',
      'soy candle gift',
      'apothecary candle label',
      'cancelled plans gift',
      'evening ritual candle',
      'sunday and stem candle',
    ],
    focal: 'an apothecary label with a fine double border and a tiny crescent moon',
    motif: 'moon-label',
  },
  {
    productId: 'iced-coffee-glass',
    slogan: 'A Small Daily Luxury.',
    title: 'A Small Daily Luxury. 16oz Iced Coffee Glass',
    description:
      'Sixteen-ounce iced coffee glass for the drink you make before anyone asks anything of you. A miniature iced cup and three delicate sparkles, lettered in espresso. Thick printed glass for cold brew, iced matcha, or whatever you are calling a ritual today. Small on purpose. Daily on purpose. A little luxury that lives by the sink.',
    seoTags: [
      'iced coffee glass',
      'matcha glass cup',
      'daily luxury glass',
      'printed coffee tumbler',
      'iced latte gift',
      'sunday and stem glass',
    ],
    focal: 'a miniature iced drink with three delicate sparkles',
    motif: 'iced-drink',
  },
];

const FORGE_PAIRS: Record<string, [SundayStemConcept, SundayStemConcept]> = {
  'garment-dyed-tee': [
    {
      productId: 'garment-dyed-tee',
      slogan: 'Dog Hair, Soft Heart.',
      title: 'Dog Hair, Soft Heart. Comfort Colors Everyday Tee',
      description:
        'Garment-dyed Comfort Colors tee for the woman who has made peace with dog hair on a good sweater. A tiny continuous-line dog waits beside an empty café chair, espresso ink on cream, set in vintage serif. Soft, heavyweight, and witty without shouting. Made for errands, iced coffee, and the kind of loyalty that sheds.',
      seoTags: [
        'dog hair shirt',
        'comfort colors tee',
        'soft heart dog mom',
        'minimal dog tee',
        'everyday ritual shirt',
        'sunday and stem',
      ],
      focal: 'a tiny continuous-line dog beside an empty café chair',
      motif: 'dog-chair',
    },
    {
      productId: 'garment-dyed-tee',
      slogan: 'Out With the Dog First.',
      title: 'Out With the Dog First. Minimalist Dog Mom Tee',
      description:
        'A Comfort Colors 1717 tee for mornings that do not officially start until the leash does. One small line-drawn dog, one café chair, espresso on warm cream. Vintage serif, plenty of quiet space, no clipart. The shirt you pull on for the walk, the matcha after, and the rest of an unhurried day.',
      seoTags: [
        'dog walk shirt',
        'dog mom minimalist tee',
        'comfort colors 1717',
        'morning ritual tee',
        'line art dog shirt',
        'gift for dog mom',
      ],
      focal: 'a small line-drawn dog next to a café chair',
      motif: 'dog-chair',
    },
  ],
  'heavyweight-crewneck': [
    {
      productId: 'heavyweight-crewneck',
      slogan: 'Reform, Then Rest.',
      title: 'Reform, Then Rest. Pilates Heavyweight Crewneck',
      description:
        'Lane Seven heavyweight crewneck for the hour after the reformer, when the only plan left is something warm. A single curved line and a small croissant, espresso on cream, vintage serif. Plush enough for the walk home and the couch that follows. Quiet wellness humor for women who earn the pastry.',
      seoTags: [
        'pilates crewneck',
        'wellness sweatshirt',
        'reformer sweatshirt',
        'heavyweight lane seven',
        'rest day pullover',
        'sunday and stem',
      ],
      focal: 'a small croissant over one curved reformer line',
      motif: 'croissant-reformer',
    },
    {
      productId: 'heavyweight-crewneck',
      slogan: 'Wellness, Then a Warm Drink.',
      title: 'Wellness, Then a Warm Drink. Cozy Crewneck',
      description:
        'Heavyweight crewneck for the woman who can hold a plank and still want the fancy coffee after. Minimal pastry line art in espresso, clean serif, no gym-bro noise. Lane Seven fleece with a boutique hand. For Pilates mornings, matcha afternoons, and the cozy night that closes the loop.',
      seoTags: [
        'wellness gift for her',
        'cozy crewneck women',
        'pilates and coffee',
        'heavyweight sweatshirt',
        'minimalist fitness gift',
        'sunday lifestyle pullover',
      ],
      focal: 'a delicate pastry above a single wellness curve',
      motif: 'croissant-reformer',
    },
  ],
  'heavy-canvas-tote': [
    {
      productId: 'heavy-canvas-tote',
      slogan: 'Currently Reading the Afternoon.',
      title: 'Currently Reading the Afternoon. Canvas Book Tote',
      description:
        'Heavy canvas tote for an afternoon that belongs to a paperback and not a group chat. Three uneven spines and a small botanical sprig, espresso on natural canvas. Structured enough for books, stems from the shop, and a sweater you might need later. A quiet literary carryall with vintage serif and room to breathe.',
      seoTags: [
        'reading tote bag',
        'canvas book tote',
        'afternoon reading gift',
        'botanical tote bag',
        'bookish gift for her',
        'sunday and stem tote',
      ],
      focal: 'three book spines and a small botanical sprig',
      motif: 'books-botanical',
    },
    {
      productId: 'heavy-canvas-tote',
      slogan: 'Leaves, Lists, and a Novel.',
      title: 'Leaves, Lists, and a Novel. Heavy Canvas Tote',
      description:
        'A heavy canvas tote for the errand that turns into the bookstore. Line-drawn spines, one tiny sprig, espresso ink, nothing cluttered. Built for houseplant runs, market lists, and the novel that lives in the side pocket. Minimal, witty, and sturdy enough to be the bag you actually grab.',
      seoTags: [
        'errand tote bag',
        'novel lover tote',
        'houseplant market bag',
        'heavy canvas tote',
        'minimalist book bag',
        'gift for readers',
      ],
      focal: 'uneven book spines with one botanical sprig',
      motif: 'books-botanical',
    },
  ],
  'soy-candle-9oz': [
    {
      productId: 'soy-candle-9oz',
      slogan: 'The Plant Is Thriving. So Am I.',
      title: 'The Plant Is Thriving. So Am I. Soy Candle',
      description:
        'Nine-ounce soy candle for the woman measuring her week by the pothos, not the calendar. Apothecary label, fine double border, a tiny moon, espresso on cream. Poured for houseplants, early nights, and the quiet flex of staying in. Vintage serif, uncluttered vessel, excellent company for a paperback.',
      seoTags: [
        'houseplant candle',
        'soy candle for her',
        'cozy evening candle',
        'apothecary soy candle',
        'plant lover gift',
        'sunday and stem candle',
      ],
      focal: 'a fine double-border apothecary label with a tiny crescent moon',
      motif: 'moon-label',
    },
    {
      productId: 'soy-candle-9oz',
      slogan: 'In Early, Lights Low.',
      title: 'In Early, Lights Low. 9oz Evening Soy Candle',
      description:
        'A 9oz soy candle for the excellent decision to be home before the street gets loud. Cream apothecary label, espresso type, one small crescent. Made for robes, a rinsed face, and the plant in the corner. Quiet luxury for cozy nights in, with none of the clutter of a novelty candle.',
      seoTags: [
        'evening routine candle',
        'cozy night in gift',
        'minimal soy candle',
        'lights low candle',
        'self care candle gift',
        'boutique soy candle',
      ],
      focal: 'a small crescent moon inside a fine double border label',
      motif: 'moon-label',
    },
  ],
  'iced-coffee-glass': [
    {
      productId: 'iced-coffee-glass',
      slogan: 'Iced, and Unbothered.',
      title: 'Iced, and Unbothered. 16oz Iced Coffee Glass',
      description:
        'Sixteen-ounce glass for the iced coffee that is a personality, not a phase. A miniature drink and three small sparkles, espresso lettering on clear glass. Built for cold brew, iced matcha, and the ten quiet minutes before the day starts asking questions. A small daily luxury with a wink.',
      seoTags: [
        'iced coffee cup',
        'unbothered coffee glass',
        '16oz beer can glass',
        'matcha glass gift',
        'daily coffee ritual',
        'sunday and stem glass',
      ],
      focal: 'a miniature iced drink with three delicate sparkles',
      motif: 'iced-drink',
    },
    {
      productId: 'iced-coffee-glass',
      slogan: 'Matcha Hour, Quietly.',
      title: 'Matcha Hour, Quietly. 16oz Ritual Glass',
      description:
        'A 16oz printed glass for the matcha you whisk before you are available to anyone. Tiny iced-drink line art, three delicate sparkles, vintage serif in espresso. Thick glass, clean artwork, no loud café branding. For women who treat the first cold drink of the day as a small luxury.',
      seoTags: [
        'matcha glass',
        'iced matcha cup',
        'quiet morning glass',
        'ritual coffee glass',
        'minimalist drinkware',
        'gift for matcha lover',
      ],
      focal: 'a miniature iced matcha glass with three delicate sparkles',
      motif: 'iced-drink',
    },
  ],
};

export interface MarginCheck {
  price: number;
  estimatedCost: number;
  maxCostCeiling: number;
  margin: number;
  contribution: number;
  pass: boolean;
  reason?: string;
}

function toCents(amount: number) {
  return Math.round(amount * 100);
}

function fromCents(cents: number) {
  return cents / 100;
}

export function formatRetail(amount: number) {
  return Number.isInteger(amount) ? `$${amount}` : `$${amount.toFixed(2)}`;
}

export function formatMoney(amount: number) {
  return `$${amount.toFixed(2)}`;
}

export function getSundayStemProduct(productId?: string | null) {
  return SUNDAY_STEM_CATALOG.find((product) => product.id === productId);
}

export function matchSundayStemProduct(
  hints: Array<string | undefined | null>
) {
  const haystack = hints.filter((hint): hint is string => Boolean(hint)).join('\n');
  const normalized = haystack.toLowerCase();
  if (!normalized.trim()) return undefined;

  const byId = SUNDAY_STEM_CATALOG.find((product) =>
    normalized.includes(product.id)
  );
  if (byId) return byId;

  let best: { product: SundayStemProduct; length: number } | undefined;
  for (const product of SUNDAY_STEM_CATALOG) {
    const keys = [product.name.toLowerCase(), ...product.matchers];
    for (const key of keys) {
      if (normalized.includes(key) && (!best || key.length > best.length)) {
        best = { product, length: key.length };
      }
    }
  }
  return best?.product;
}

export function readMoney(value: unknown) {
  const amount =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && value.trim()
        ? Number(value)
        : NaN;
  return Number.isFinite(amount) && amount > 0 ? amount : undefined;
}

export function evaluateSundayStemMargin(
  price: number,
  maxCostCeiling: number,
  estimatedCost?: number
): MarginCheck {
  const cost =
    estimatedCost != null && Number.isFinite(estimatedCost) && estimatedCost > 0
      ? estimatedCost
      : maxCostCeiling;
  const priceCents = toCents(price);
  const ceilingCents = toCents(maxCostCeiling);
  const costCents = toCents(cost);
  const marginCents = priceCents - costCents;
  const contribution = priceCents > 0 ? marginCents / priceCents : 0;
  const overCeiling = costCents > ceilingCents;
  const underTarget = contribution + 1e-9 < CONTRIBUTION_TARGET;
  let reason: string | undefined;
  if (!(priceCents > 0) || !(ceilingCents > 0)) {
    reason = 'Missing a Sunday & Stem retail price or max cost ceiling.';
  } else if (overCeiling) {
    reason = `Estimated cost ${formatMoney(fromCents(costCents))} is above the ${formatMoney(fromCents(ceilingCents))} max cost ceiling.`;
  } else if (underTarget) {
    reason = `Estimated contribution ${(contribution * 100).toFixed(1)}% is below the 45% contribution target.`;
  }

  return {
    price: fromCents(priceCents),
    estimatedCost: fromCents(costCents),
    maxCostCeiling: fromCents(ceilingCents),
    margin: fromCents(marginCents),
    contribution,
    pass: !reason,
    reason,
  };
}

export function formatMarginActivityMessage(input: {
  title: string;
  check?: MarginCheck;
  externalId?: string | null;
  blocked: boolean;
  detail?: string;
}) {
  if (!input.check) {
    return `Margin guardrail held "${input.title}". ${input.detail || 'No Sunday & Stem price or cost ceiling on file.'} Printify draft not created.`;
  }

  const price = formatMoney(input.check.price);
  const ceiling = formatMoney(input.check.maxCostCeiling);
  const contribution = `${(input.check.contribution * 100).toFixed(1)}%`;
  if (input.blocked) {
    const why = input.check.reason ? ` ${input.check.reason}` : '';
    return `Margin guardrail held "${input.title}" — price ${price}, target ceiling ${ceiling}, est. contribution ${contribution} vs 45% target.${why} Printify draft not created.`;
  }

  return `Pushed "${input.title}" after margin check — price ${price}, target ceiling ${ceiling}, est. margin ${formatMoney(input.check.margin)} (${contribution} vs 45% target). Printify draft ${input.externalId}.`;
}

export function defaultImagePrompt(
  slogan: string,
  focal: string,
  productName: string
) {
  return `Sunday & Stem print artwork for ${productName}. Flat graphic on Warm Cream (#F5F0E7). Limit the art to 1–2 inks, primarily Espresso (#3D302B), with at most one second ink chosen from Soft Sage (#A4AE99) or Muted Terracotta (#B77965). Washed Black (#30302E) may appear only as a hairline, never as a fill. One small understated focal illustration: ${focal}. Pair it with clean vintage serif typography set with the exact slogan "${slogan}". Generous negative space. No loud clipart, no cluttered graphics, no neon, no photorealistic scene, no lifestyle mockup.`;
}

export function enforceImagePrompt(input: {
  prompt?: string;
  slogan: string;
  focal: string;
  productName: string;
}) {
  const prompt = (input.prompt || '').trim();
  const required = ['#F5F0E7', '#3D302B'];
  const hasPalette = required.every((hex) =>
    prompt.toUpperCase().includes(hex.toUpperCase())
  );
  const hasRestraint = /1\s*[–-]\s*2|one or two ink|1 or 2 ink/i.test(prompt);
  if (prompt && hasPalette && hasRestraint) return prompt;
  const base = prompt ? `${prompt} ` : '';
  return `${base}${defaultImagePrompt(input.slogan, input.focal, input.productName)}`.trim();
}

export function catalogPromptBlock() {
  return SUNDAY_STEM_CATALOG.map(
    (product, index) =>
      `${index + 1}. ${product.name} — Retail: ${formatRetail(product.retail)} | Max Cost Ceiling: ${formatMoney(product.maxCostCeiling)} (product_id: ${product.id})`
  ).join('\n');
}

export function buildSundayStemItem(
  concept: SundayStemConcept,
  options?: {
    id?: string;
    createdAt?: string;
    conceptNote?: string;
    imagePrompt?: string;
    imageUrl?: string;
    edition?: string;
    imageModel?: string;
    imageQuality?: 'low' | 'medium' | 'high';
    imageBackground?: 'transparent' | 'opaque';
    imageSize?: string;
    artStyle?: string;
    artDirection?: string;
  }
): PipelineItem {
  const product =
    getSundayStemProduct(concept.productId) ?? SUNDAY_STEM_CATALOG[0];
  const check = evaluateSundayStemMargin(product.retail, product.maxCostCeiling);
  const slogan = concept.slogan.trim();
  const focal = concept.focal.trim();
  const imagePrompt =
    options?.imagePrompt?.trim() ||
    enforceImagePrompt({
      prompt: undefined,
      slogan,
      focal,
      productName: product.name,
    });

  return {
    id: options?.id || `stem-${product.id}-${Date.now()}`,
    room_id: ROOM_IDS['etsy-commerce'],
    niche: SUNDAY_STEM_BRAND,
    title: concept.title.trim().slice(0, 90),
    description: concept.description.trim(),
    seo_tags: concept.seoTags.filter((tag) => tag.trim()).slice(0, 8),
    image_url:
      options?.imageUrl ||
      createSundayStemMockupSvg({
        slogan,
        productName: product.name,
        motif: concept.motif,
        edition: options?.edition,
      }),
    external_id: null,
    status: 'needs_approval',
    metadata: {
      price: check.price,
      margin: check.margin,
      maxCostCeiling: check.maxCostCeiling,
      contribution: Number(check.contribution.toFixed(4)),
      blueprint: product.name,
      accent: SUNDAY_STEM_PALETTE.espresso,
      productId: product.id,
      slogan,
      motif: concept.motif,
      imagePrompt,
      ...(options?.imageModel ? { imageModel: options.imageModel } : {}),
      ...(options?.imageQuality ? { imageQuality: options.imageQuality } : {}),
      ...(options?.imageBackground ? { imageBackground: options.imageBackground } : {}),
      ...(options?.imageSize ? { imageSize: options.imageSize } : {}),
      ...(options?.artStyle ? { artStyle: options.artStyle } : {}),
      ...(options?.artDirection ? { artDirection: options.artDirection } : {}),
      ...(options?.conceptNote ? { conceptNote: options.conceptNote } : {}),
    },
    created_at: options?.createdAt || new Date().toISOString(),
  };
}

export function createSundayStemDrop() {
  const stamp = Date.now();
  return SUNDAY_STEM_DROP_ONE.map((concept, index) =>
    buildSundayStemItem(concept, {
      id: `stem-drop1-${stamp}-${index + 1}`,
      createdAt: new Date(stamp + index).toISOString(),
    })
  );
}

export function createSundayStemForge(productId?: string, conceptNote?: string) {
  const product = getSundayStemProduct(productId) ?? SUNDAY_STEM_CATALOG[0];
  const pair = FORGE_PAIRS[product.id] ?? FORGE_PAIRS['garment-dyed-tee'];
  const stamp = Date.now();
  return pair.map((concept, index) =>
    buildSundayStemItem(concept, {
      id: `stem-forge-${stamp}-${index + 1}`,
      createdAt: new Date(stamp + index).toISOString(),
      conceptNote: conceptNote?.trim() || undefined,
    })
  );
}
