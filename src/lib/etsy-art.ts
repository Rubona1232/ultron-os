export const ART_STYLE_PRESETS = [
  {
    id: 'editorial-botanical',
    label: 'Editorial Botanical (Sunday & Stem)',
    direction:
      'Editorial botanical illustration for Sunday & Stem. Quiet luxury for an everyday ritual. One plant, stem, or small still-life motif drawn in fine ink. Palette limited to Warm Cream #F5F0E7, Espresso #3D302B, Soft Sage #A4AE99, and Muted Terracotta #B77965. Use one or two inks only. Crisp edges, a faint paper tooth, and a large empty field.',
  },
  {
    id: 'vintage-linocut',
    label: 'Vintage Linocut / Block Print',
    direction:
      'Vintage linocut and block print. Carved shapes, slight ink misregistration, and knife-cut edges. Two inks at most. Bold but refined, never a digital airbrush. Cream paper when the ground is opaque; isolated ink shapes when the ground is transparent.',
  },
  {
    id: 'minimalist-serif',
    label: 'Minimalist Fine-Line & Serif',
    direction:
      'Minimalist fine-line illustration. One consistent line weight, almost no fill, and a large untouched field. Refined serif lettering only when an exact quote is specified. No textures, no shadows, no decoration beyond the single motif.',
  },
  {
    id: 'retro-70s',
    label: 'Retro 70s Poster / Graphic',
    direction:
      'Retro 1970s graphic language reduced to print-ready shapes. Flat earth pigments, hard edges, simple suns or arches only if they serve the subject. No airbrush gradients, no photography, no glossy 3D.',
  },
  {
    id: 'custom',
    label: 'Custom Style',
    direction: '',
  },
] as const;

export type ArtStyleId = (typeof ART_STYLE_PRESETS)[number]['id'];
export type ImageQuality = 'low' | 'medium' | 'high';
export type ImageModelChoice = 'flare' | 'sunburst';
export type ArtworkFamily = 'apparel' | 'tote' | 'mug' | 'sticker' | 'poster';
export type ImageBackground = 'transparent' | 'opaque';
export type ImageSize = '1024x1024' | '1024x1536';

export interface MerchArtSettings {
  styleId: ArtStyleId;
  artDirection: string;
  quality: ImageQuality;
  model: ImageModelChoice;
  transparent: boolean;
}

const FRAMING: Record<ArtworkFamily, string> = {
  apparel:
    'Apparel graphic. Center one isolated design in the square with generous negative space on every side so it can be screen-printed or DTG-printed on a shirt. Crisp edges. Screen-print, editorial botanical linocut, or refined minimalist illustration. The design must stand alone.',
  tote:
    'Tote graphic. Center one isolated design with generous negative space and crisp edges, sized for the front of a canvas tote. Screen-print or editorial botanical linocut. Do not draw the bag.',
  mug:
    'Mug or drinkware graphic. A bold die-cut-friendly silhouette with one clear outer contour, centered, with padding from the canvas edge so it can wrap a mug or glass. Do not draw a cup, handle, or liquid.',
  sticker:
    'Sticker or label graphic. A bold die-cut-friendly silhouette with one clear outer contour and padding from the canvas edge. Flat ink that stays readable at a small size. Do not draw a sticker sheet or backing paper.',
  poster:
    'Wall-art poster. Gallery-grade editorial print composition, vertical, designed as the print itself. Strong hierarchy and intentional inner margins. Do not draw a frame, wall, or room.',
};

export const NEGATIVE_GUARDRAIL =
  'Render flat print-ready artwork ONLY. Do not show a t-shirt, hoodie, tote bag, mug, glass, candle, sticker sheet, frame, hanger, mannequin, hands, person, room, table, wall, lifestyle scene, product mockup, watermark, logo lockup, blurry gradient, photorealistic render, or 3D product. Do not invent extra words. Do not misspell the specified quote.';

export function isArtStyleId(value: unknown): value is ArtStyleId {
  return ART_STYLE_PRESETS.some((preset) => preset.id === value);
}

export function artworkFamily(product: { id: string; name: string }): ArtworkFamily {
  const text = `${product.id} ${product.name}`.toLowerCase();
  if (/poster|wall art|art print/.test(text)) return 'poster';
  if (/tote|bag/.test(text)) return 'tote';
  if (/mug|glass|tumbler|cup/.test(text)) return 'mug';
  if (/sticker|label|candle/.test(text)) return 'sticker';
  return 'apparel';
}

export function artworkSize(family: ArtworkFamily): ImageSize {
  return family === 'poster' ? '1024x1536' : '1024x1024';
}

export function defaultTransparent(family: ArtworkFamily): boolean {
  return family !== 'poster';
}

export function styleDirection(styleId: ArtStyleId, artDirection: string): string {
  if (styleId === 'custom') {
    const custom = artDirection.trim();
    return custom
      ? `Custom style: ${custom}`
      : 'Custom style: refined minimalist illustration with one focal motif and large empty space.';
  }
  const preset = ART_STYLE_PRESETS.find((entry) => entry.id === styleId);
  return preset?.direction || ART_STYLE_PRESETS[0].direction;
}

export function buildMerchArtPrompt(input: {
  productName: string;
  family: ArtworkFamily;
  styleId: ArtStyleId;
  artDirection?: string;
  slogan?: string;
  focal?: string;
  niche?: string;
}): string {
  const quote = input.slogan?.trim()
    ? `The only text allowed is this exact quote, spelled exactly: "${input.slogan.trim()}".`
    : 'Do not render any text, letters, or numbers.';
  const extra =
    input.styleId !== 'custom' && input.artDirection?.trim()
      ? `Operator note: ${input.artDirection.trim()}.`
      : '';
  return [
    `Print-ready artwork for ${input.productName}.`,
    FRAMING[input.family],
    styleDirection(input.styleId, input.artDirection || ''),
    input.focal?.trim() ? `Subject to illustrate: ${input.focal.trim()}.` : '',
    input.niche?.trim() ? `Ritual theme: ${input.niche.trim()}.` : '',
    extra,
    quote,
    NEGATIVE_GUARDRAIL,
  ]
    .filter(Boolean)
    .join('\n');
}

export function readMerchArtSettings(
  body: Record<string, unknown>,
  product: { id: string; name: string }
): MerchArtSettings & {
  family: ArtworkFamily;
  size: ImageSize;
  background: ImageBackground;
} {
  const family = artworkFamily(product);
  const styleId = isArtStyleId(body.styleId) ? body.styleId : 'editorial-botanical';
  const quality: ImageQuality =
    body.quality === 'low' || body.quality === 'high' ? body.quality : 'medium';
  const model: ImageModelChoice = body.model === 'sunburst' ? 'sunburst' : 'flare';
  const transparent =
    typeof body.transparent === 'boolean' ? body.transparent : defaultTransparent(family);
  return {
    styleId,
    artDirection: typeof body.artDirection === 'string' ? body.artDirection.trim() : '',
    quality,
    model,
    transparent,
    family,
    size: artworkSize(family),
    background: transparent ? 'transparent' : 'opaque',
  };
}
