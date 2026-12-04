export function createEtsyMockupSvg(
  title: string,
  subtitle: string,
  accentColor = '#00ff66',
  variant: 'tee' | 'deskmat' | 'poster' = 'tee'
): string {
  const safeTitle = title
    .replace(/[<>&"']/g, '')
    .toUpperCase()
    .slice(0, 28);
  const safeSub = subtitle
    .replace(/[<>&"']/g, '')
    .toUpperCase()
    .slice(0, 36);

  const badge =
    variant === 'tee'
      ? 'HEAVYWEIGHT GARMENT // 100% RINGSPUN'
      : variant === 'deskmat'
        ? 'XL DESK MAT // 900x400MM'
        : 'ARCHIVAL MATTE // MUSEUM GRADE';

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 360" width="480" height="360">
    <defs>
      <pattern id="grid" width="20" height="20" patternUnits="userSpaceOnUse">
        <path d="M 20 0 L 0 0 0 20" fill="none" stroke="${accentColor}" stroke-opacity="0.12" stroke-width="1"/>
      </pattern>
      <linearGradient id="glow" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${accentColor}" stop-opacity="0.28"/>
        <stop offset="100%" stop-color="#050a05" stop-opacity="0.95"/>
      </linearGradient>
    </defs>
    <rect width="480" height="360" fill="#050a05"/>
    <rect width="480" height="360" fill="url(#grid)"/>
    <rect x="16" y="16" width="448" height="328" fill="none" stroke="${accentColor}" stroke-opacity="0.45" stroke-width="2"/>
    <rect x="24" y="24" width="432" height="312" fill="url(#glow)" stroke="${accentColor}" stroke-opacity="0.2" stroke-width="1"/>

    <!-- Garment / Product Silhouette -->
    <g transform="translate(115, 48)">
      ${
        variant === 'tee'
          ? `<path d="M55,15 L95,15 C102,32 148,32 155,15 L195,15 L238,58 L210,92 L185,74 L185,228 L65,228 L65,74 L40,92 L12,58 Z"
               fill="#0a120d" stroke="${accentColor}" stroke-width="2.5"/>`
          : `<rect x="10" y="32" width="230" height="168" rx="8" fill="#0a120d" stroke="${accentColor}" stroke-width="2.5"/>`
      }
      <!-- Inner Vector Graphic Print -->
      <rect x="82" y="68" width="86" height="96" fill="#050a05" stroke="${accentColor}" stroke-width="1.5"/>
      <polygon points="125,78 156,130 94,130" fill="none" stroke="${accentColor}" stroke-width="2"/>
      <circle cx="125" cy="112" r="11" fill="${accentColor}" fill-opacity="0.3" stroke="${accentColor}" stroke-width="1.5"/>
      <line x1="90" y1="142" x2="160" y2="142" stroke="${accentColor}" stroke-width="2"/>
      <line x1="98" y1="150" x2="152" y2="150" stroke="${accentColor}" stroke-opacity="0.6" stroke-width="1.5"/>
    </g>

    <!-- HUD Telemetry Corners -->
    <text x="34" y="44" fill="${accentColor}" font-family="monospace" font-size="10" font-weight="bold">ULTRON // DESIGN-FORGE v4</text>
    <text x="34" y="302" fill="#e5ffe5" font-family="monospace" font-size="13" font-weight="bold">${safeTitle}</text>
    <text x="34" y="320" fill="${accentColor}" font-family="monospace" font-size="10">${safeSub} // ${badge}</text>
  </svg>`;

  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export type SundayStemMotif =
  | 'dog-chair'
  | 'croissant-reformer'
  | 'books-botanical'
  | 'moon-label'
  | 'iced-drink'
  | 'botanical';

const STEM_CREAM = '#F5F0E7';
const STEM_SAGE = '#A4AE99';
const STEM_ESPRESSO = '#3D302B';
const STEM_TERRACOTTA = '#B77965';

function escapeXml(value: string) {
  return value.replace(/[&<>"']/g, (ch) => {
    switch (ch) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      default:
        return '&apos;';
    }
  });
}

function wrapWords(value: string, maxChars: number, maxLines: number) {
  const words = value.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (next.length > maxChars && line) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines.slice(0, maxLines);
}

function sundayStemMotif(motif: SundayStemMotif) {
  const ink = `fill="none" stroke="${STEM_ESPRESSO}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"`;
  switch (motif) {
    case 'dog-chair':
      return `<g ${ink}>
        <path d="M6 92 V34 H48 V92"/>
        <path d="M6 58 H48"/>
        <path d="M16 92 V106 M38 92 V106"/>
        <path d="M64 96 C64 74 82 66 90 78 C100 64 122 70 118 92 C128 96 128 108 114 110 H70 C58 108 56 98 64 96"/>
        <path d="M84 78 C82 62 96 58 98 70"/>
        <path d="M100 84 h2"/>
      </g>`;
    case 'croissant-reformer':
      return `<g ${ink}>
        <path d="M8 112 C46 112 86 96 112 72"/>
        <path d="M28 58 C48 34 92 34 114 58 C92 52 58 58 36 82 C26 70 26 62 28 58 Z"/>
        <path d="M46 62 C66 72 88 68 104 54"/>
      </g>`;
    case 'books-botanical':
      return `<g fill="none" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
        <path d="M8 102 V46 H40 V102 Z" stroke="${STEM_ESPRESSO}"/>
        <path d="M48 108 V36 H78 V108 Z" stroke="${STEM_ESPRESSO}"/>
        <path d="M86 100 V50 H118 V100 Z" stroke="${STEM_ESPRESSO}"/>
        <path d="M126 96 C134 72 144 62 154 44" stroke="${STEM_SAGE}"/>
        <path d="M138 70 C148 66 154 56 150 48" stroke="${STEM_SAGE}"/>
        <path d="M132 82 C122 76 120 66 126 58" stroke="${STEM_SAGE}"/>
      </g>`;
    case 'moon-label':
      return `<g ${ink}>
        <rect x="10" y="28" width="132" height="90"/>
        <rect x="18" y="36" width="116" height="74"/>
        <path d="M98 48 A20 20 0 1 0 98 88 A13 13 0 1 1 98 48"/>
      </g>`;
    case 'iced-drink':
      return `<g fill="none" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
        <path d="M36 46 H108 L98 112 H46 Z" stroke="${STEM_ESPRESSO}"/>
        <path d="M30 46 H114" stroke="${STEM_ESPRESSO}"/>
        <path d="M52 64 H96 M50 80 H94" stroke="${STEM_ESPRESSO}"/>
        <path d="M122 34 L128 24 M128 42 L138 34 M116 50 L126 46" stroke="${STEM_TERRACOTTA}"/>
      </g>`;
    default:
      return `<g fill="none" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
        <path d="M76 112 C76 78 76 62 76 36" stroke="${STEM_ESPRESSO}"/>
        <path d="M76 74 C56 68 42 52 46 36 C62 44 72 60 76 74" stroke="${STEM_SAGE}"/>
        <path d="M76 88 C98 80 116 60 110 40 C92 50 82 70 76 88" stroke="${STEM_SAGE}"/>
        <path d="M76 56 C92 46 102 34 98 22" stroke="${STEM_SAGE}"/>
      </g>`;
  }
}

export function createSundayStemMockupSvg(options: {
  slogan: string;
  productName: string;
  motif: SundayStemMotif;
  edition?: string;
}): string {
  const lines = wrapWords(options.slogan, 28, 3);
  const sloganSpans = lines
    .map(
      (line, index) =>
        `<tspan x="240" dy="${index === 0 ? 0 : 22}">${escapeXml(line)}</tspan>`
    )
    .join('');
  const product = escapeXml(options.productName.slice(0, 52));
  const edition = options.edition
    ? `<text x="446" y="36" fill="${STEM_ESPRESSO}" font-family="Georgia, Palatino, serif" font-size="10" text-anchor="end">${escapeXml(options.edition.slice(0, 16))}</text>`
    : '';

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 360" width="480" height="360">
    <rect width="480" height="360" fill="${STEM_CREAM}"/>
    <rect x="18" y="18" width="444" height="324" fill="none" stroke="${STEM_ESPRESSO}" stroke-width="1"/>
    <text x="34" y="40" fill="${STEM_ESPRESSO}" font-family="Georgia, Palatino, 'Times New Roman', serif" font-size="13" letter-spacing="3">SUNDAY &amp; STEM</text>
    ${edition}
    <text x="34" y="58" fill="${STEM_ESPRESSO}" fill-opacity="0.72" font-family="Georgia, Palatino, serif" font-size="11">Little luxuries for your everyday rituals</text>
    <g transform="translate(164, 78)">
      ${sundayStemMotif(options.motif)}
    </g>
    <text x="240" y="252" fill="${STEM_ESPRESSO}" font-family="Georgia, Palatino, 'Times New Roman', serif" font-size="20" text-anchor="middle">${sloganSpans}</text>
    <text x="240" y="322" fill="${STEM_ESPRESSO}" fill-opacity="0.7" font-family="Georgia, Palatino, serif" font-size="11" text-anchor="middle" letter-spacing="1.5">${product}</text>
  </svg>`;

  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export function createViralClipSvg(
  hookText: string,
  score: number,
  accentColor = '#ffb000'
): string {
  const safeHook = hookText
    .replace(/[<>&"']/g, '')
    .toUpperCase()
    .slice(0, 34);

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 360" width="480" height="360">
    <rect width="480" height="360" fill="#080602"/>
    <rect x="14" y="14" width="452" height="332" fill="none" stroke="${accentColor}" stroke-opacity="0.45" stroke-width="2"/>
    <!-- 9:16 Vertical Phone Preview Frame -->
    <rect x="165" y="28" width="150" height="268" rx="14" fill="#120d04" stroke="${accentColor}" stroke-width="2.5"/>
    <rect x="175" y="46" width="130" height="196" fill="#050a05" stroke="${accentColor}" stroke-opacity="0.35" stroke-width="1"/>
    <!-- Isometric 3D Warehouse Graphic Inside Frame -->
    <polygon points="240,76 285,98 240,120 195,98" fill="${accentColor}" fill-opacity="0.22" stroke="${accentColor}" stroke-width="1.5"/>
    <polygon points="195,98 240,120 240,162 195,140" fill="#00e5ff" fill-opacity="0.2" stroke="#00e5ff" stroke-width="1.5"/>
    <polygon points="285,98 240,120 240,162 285,140" fill="${accentColor}" fill-opacity="0.35" stroke="${accentColor}" stroke-width="1.5"/>
    <!-- Waveform -->
    <g stroke="${accentColor}" stroke-width="3">
      <line x1="188" y1="215" x2="188" y2="195"/>
      <line x1="200" y1="220" x2="200" y2="184"/>
      <line x1="212" y1="212" x2="212" y2="198"/>
      <line x1="224" y1="224" x2="224" y2="176"/>
      <line x1="236" y1="218" x2="236" y2="188"/>
      <line x1="248" y1="225" x2="248" y2="174"/>
      <line x1="260" y1="215" x2="260" y2="192"/>
      <line x1="272" y1="220" x2="272" y2="185"/>
      <line x1="284" y1="212" x2="284" y2="196"/>
    </g>
    <text x="28" y="46" fill="${accentColor}" font-family="monospace" font-size="11" font-weight="bold">RETENTION SCORE: ${score}/100</text>
    <text x="28" y="324" fill="#fff4d6" font-family="monospace" font-size="12" font-weight="bold">${safeHook}</text>
  </svg>`;

  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}
