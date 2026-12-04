import fs from 'node:fs';
import path from 'node:path';
import { formatErrorMessage, logUpstreamFailure } from '@/lib/errors';

const ENV_LOCAL_NAME = '.env.local';
const PRINTIFY_API = 'https://api.printify.com/v1';

function envLocalPath(): string {
  return path.join(process.cwd(), ENV_LOCAL_NAME);
}

function unquote(value: string): string {
  const trimmed = value.trim();
  if (
    trimmed.length >= 2 &&
    ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'")))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

/**
 * Last uncommented assignment in .env.local wins.
 * When the file exists, process.env is ignored so a stale shell cannot override it.
 */
function readEnvLocalAssignments(): { exists: boolean; values: Record<string, string> } {
  const filePath = envLocalPath();
  if (!fs.existsSync(filePath)) {
    return { exists: false, values: {} };
  }

  const text = fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '');
  const values: Record<string, string> = {};
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const match = line.match(/^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!match) continue;
    values[match[1]] = unquote(match[2] ?? '');
  }
  return { exists: true, values };
}

function fromProcess(name: string): string | undefined {
  const value = process.env[name]?.trim();
  return value || undefined;
}

/**
 * PRINTIFY_API_TOKEN is the canonical name. PRINTIFY_API_KEY is accepted
 * because existing .env.local files used that name for the same Bearer token.
 */
export function getPrintifyApiToken(): string | undefined {
  const fromFile = readEnvLocalAssignments();
  if (fromFile.exists) {
    return fromFile.values.PRINTIFY_API_TOKEN || fromFile.values.PRINTIFY_API_KEY || undefined;
  }
  return fromProcess('PRINTIFY_API_TOKEN') || fromProcess('PRINTIFY_API_KEY');
}

export function getPrintifyShopId(): string | undefined {
  const fromFile = readEnvLocalAssignments();
  if (fromFile.exists) {
    return fromFile.values.PRINTIFY_SHOP_ID || undefined;
  }
  return fromProcess('PRINTIFY_SHOP_ID');
}

export function logPrintifyCredentialSource(): void {
  const fromFile = readEnvLocalAssignments();
  const token = getPrintifyApiToken() ?? '';
  const shopId = getPrintifyShopId() ?? 'missing';
  const tail = token.length >= 4 ? token.slice(-4) : 'none';
  const source = fromFile.exists ? '.env.local' : 'process.env';
  console.log(`[Printify] Using token from ${source} ending in ...${tail}; shop ${shopId}`);
}

export interface PrintifyShop {
  id: string;
  title: string;
  sales_channel: string;
}

export function printifyDraftUrl(productId: string): string {
  return `https://printify.com/app/store/products/${encodeURIComponent(productId)}`;
}

export function formatPrintifyError(body: unknown, status: number): string {
  const raw =
    typeof body === 'string' ? body.trim() : body ? JSON.stringify(body) : '';
  const detail = printablePrintifyBody(body);
  const exact = raw.length > 1800 ? `${raw.slice(0, 1800)}…` : raw;
  const shown = detail && exact && detail !== exact ? `${detail} — ${exact}` : detail || exact;
  if (shown) return formatErrorMessage(`Printify ${status}: ${shown}`, 'Printify');
  return formatErrorMessage(`Printify returned HTTP ${status}.`, 'Printify');
}

function notePrintifyResponse(res: Response, body: unknown) {
  if (res.ok) return;
  const text = typeof body === 'string' ? body : JSON.stringify(body ?? '');
  logUpstreamFailure('Printify', res.status, 'api.printify.com', text);
}

function printablePrintifyBody(body: unknown): string {
  if (typeof body === 'string') return body.trim();
  if (!body || typeof body !== 'object') return '';
  const record = body as Record<string, unknown>;
  const parts: string[] = [];
  if (typeof record.message === 'string' && record.message.trim()) {
    parts.push(record.message.trim());
  }
  if (typeof record.error === 'string' && record.error.trim() && record.error !== record.message) {
    parts.push(record.error.trim());
  }
  if (record.errors && typeof record.errors === 'object') {
    for (const [field, value] of Object.entries(record.errors as Record<string, unknown>)) {
      if (Array.isArray(value)) {
        parts.push(`${field}: ${value.map((entry) => String(entry)).join(', ')}`);
      } else if (typeof value === 'string' && value.trim()) {
        parts.push(`${field}: ${value.trim()}`);
      }
    }
  }
  return parts.join(' — ');
}

export function formatShopList(shops: PrintifyShop[]): string {
  if (shops.length === 0) {
    return 'This Printify account has no shops. Create a shop, then set PRINTIFY_SHOP_ID in .env.local.';
  }
  const lines = shops.map(
    (shop) => `- ${shop.id} — ${shop.title} (sales_channel: ${shop.sales_channel || 'unknown'})`
  );
  return `Available Printify shops:\n${lines.join('\n')}`;
}

export function shopMismatchError(configuredId: string | undefined, shops: PrintifyShop[]): string {
  const header = configuredId
    ? `PRINTIFY_SHOP_ID "${configuredId}" does not match any shop on this Printify account.`
    : 'PRINTIFY_SHOP_ID is missing.';
  return `${header}\n${formatShopList(shops)}\nCopy the exact shop id into PRINTIFY_SHOP_ID in .env.local.`;
}

async function readBody(res: Response): Promise<unknown> {
  const text = await res.text();
  if (!text.trim()) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

export async function listPrintifyShops(token: string): Promise<{
  ok: boolean;
  status: number;
  shops: PrintifyShop[];
  error?: string;
}> {
  const res = await fetch(`${PRINTIFY_API}/shops.json`, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
      'User-Agent': 'ULTRON-OS',
    },
    cache: 'no-store',
  });
  const body = await readBody(res);
  if (!res.ok) notePrintifyResponse(res, body);
  if (res.status === 401 || res.status === 403) {
    return {
      ok: false,
      status: res.status,
      shops: [],
      error: formatPrintifyError(body, res.status) || 'PRINTIFY_API_TOKEN is invalid.',
    };
  }
  if (!res.ok) {
    return {
      ok: false,
      status: res.status,
      shops: [],
      error: formatPrintifyError(body, res.status),
    };
  }

  const rows = Array.isArray(body)
    ? body
    : body && typeof body === 'object' && Array.isArray((body as { data?: unknown }).data)
      ? (body as { data: unknown[] }).data
      : [];

  const shops = rows
    .map((row) => {
      if (!row || typeof row !== 'object') return null;
      const shop = row as Record<string, unknown>;
      const id = shop.id == null ? '' : String(shop.id).trim();
      if (!id) return null;
      return {
        id,
        title: typeof shop.title === 'string' && shop.title.trim() ? shop.title.trim() : `Shop ${id}`,
        sales_channel:
          typeof shop.sales_channel === 'string' && shop.sales_channel.trim()
            ? shop.sales_channel.trim()
            : 'unknown',
      };
    })
    .filter((shop): shop is PrintifyShop => Boolean(shop));

  return { ok: true, status: res.status, shops };
}

const CATALOG_TTL_MS = 60 * 60 * 1000;

export interface PrintifyBlueprint {
  id: number;
  title: string;
  brand: string;
  model: string;
}

export interface PrintifyDraftSetup {
  blueprintId: number;
  blueprintTitle: string;
  printProviderId: number;
  printProviderTitle: string;
  position: string;
  variants: { id: number; price: number; is_enabled: true }[];
}

interface CatalogCache {
  expiresAt: number;
  blueprints: PrintifyBlueprint[];
}

let catalogCache: CatalogCache | null = null;
let catalogRequest: Promise<PrintifyBlueprint[]> | null = null;

interface KeywordGroup {
  family: string;
  phrases: string[];
  weight: number;
}

const KEYWORD_GROUPS: KeywordGroup[] = [
  { family: 'candle', phrases: ['soy candle'], weight: 40 },
  { family: 'candle', phrases: ['candle'], weight: 14 },
  { family: 'tote', phrases: ['canvas tote'], weight: 36 },
  { family: 'tote', phrases: ['tote'], weight: 14 },
  { family: 'sweatshirt', phrases: ['crewneck'], weight: 32 },
  { family: 'sweatshirt', phrases: ['sweatshirt', 'hoodie'], weight: 18 },
  { family: 'glass', phrases: ['iced coffee glass', 'can shaped glass', 'can glass'], weight: 40 },
  { family: 'glass', phrases: ['glass', 'tumbler'], weight: 10 },
  { family: 'mug', phrases: ['mug'], weight: 28 },
  { family: 'tee', phrases: ['t shirt', 'tshirt', 'tee'], weight: 24 },
  { family: 'poster', phrases: ['poster'], weight: 28 },
  { family: 'poster', phrases: ['print'], weight: 8 },
  { family: 'sticker', phrases: ['sticker'], weight: 28 },
];

const FAMILY_ORDER = ['sticker', 'mug', 'candle', 'tote', 'sweatshirt', 'glass', 'poster', 'tee'];

function normalize(value: string): string {
  return value
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function compact(value: string): string {
  return normalize(value).replace(/ /g, '');
}

function parentheticalNotes(productType: string): string[] {
  return [...productType.matchAll(/\(([^)]*)\)/g)]
    .map((match) => match[1]?.trim() || '')
    .filter(Boolean);
}

function coreProductText(productType: string): string {
  return normalize(productType.replace(/\([^)]*\)/g, ' '));
}

function includesPhrase(haystack: string, phrase: string): boolean {
  if (!phrase) return false;
  if (haystack.includes(phrase)) return true;
  const plural = phrase.endsWith('s') ? phrase : `${phrase}s`;
  return haystack.includes(plural);
}

function phraseHits(text: string, phrases: string[]): boolean {
  return phrases.some((phrase) => includesPhrase(text, phrase));
}

function productFamily(text: string): string | null {
  const normalized = normalize(text);
  for (const family of FAMILY_ORDER) {
    const groups = KEYWORD_GROUPS.filter((group) => group.family === family);
    if (groups.some((group) => phraseHits(normalized, group.phrases))) return family;
  }
  return null;
}

function sizeTokens(text: string): string[] {
  return normalize(text)
    .split(' ')
    .filter((token) => /^\d+oz$/.test(token));
}

function modelTokens(text: string): string[] {
  return normalize(text)
    .split(' ')
    .filter((token) => /^\d{4,}$/.test(token) || (/[a-z]/.test(token) && /\d{2,}/.test(token)));
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function asArray(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  const record = asRecord(value);
  if (Array.isArray(record?.data)) return record.data;
  if (Array.isArray(record?.blueprints)) return record.blueprints;
  if (Array.isArray(record?.variants)) return record.variants;
  return [];
}

function numberId(value: unknown): number | null {
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

export function isPrintifyResourceId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f0-9]{24}$/i.test(value.trim());
}

export function retailPriceCents(productType: string, cardPrice?: number): number {
  if (typeof cardPrice === 'number' && Number.isFinite(cardPrice) && cardPrice > 0) {
    return Math.round(cardPrice * 100);
  }
  const normalized = normalize(productType);
  if (normalized.includes('crewneck') || normalized.includes('sweatshirt')) return 4800;
  return 2800;
}

function scoreBlueprint(productType: string, blueprint: PrintifyBlueprint): number {
  const requestedFamily = productFamily(productType);
  const blueprintText = normalize(`${blueprint.title} ${blueprint.brand} ${blueprint.model}`);
  const blueprintFamily = productFamily(`${blueprint.title} ${blueprint.brand}`);
  if (!requestedFamily || blueprintFamily !== requestedFamily) return 0;

  let score = 0;
  const groups = KEYWORD_GROUPS.filter((group) => group.family === requestedFamily).sort(
    (a, b) => b.weight - a.weight
  );
  const productText = normalize(productType);
  for (const group of groups) {
    const requested = phraseHits(productText, group.phrases);
    const offered = phraseHits(blueprintText, group.phrases);
    if (requested && offered) {
      score += group.weight;
      break;
    }
  }
  if (score === 0) return 0;

  const brandHaystack = compact(`${blueprint.brand} ${blueprint.model} ${blueprint.title}`);
  const brandCompact = compact(blueprint.brand);
  for (const note of parentheticalNotes(productType)) {
    const hint = compact(note);
    if (!hint) continue;
    const brandHit =
      brandHaystack.includes(hint) ||
      (brandCompact.length >= 4 && hint.includes(brandCompact));
    if (brandHit) score += 70;
  }

  const blueprintModels = new Set(modelTokens(`${blueprint.brand} ${blueprint.model} ${blueprint.title}`));
  for (const code of modelTokens(productType)) {
    if (blueprintModels.has(code)) score += 80;
  }

  const blueprintSizes = new Set(sizeTokens(blueprint.title));
  for (const size of sizeTokens(productType)) {
    if (blueprintSizes.has(size)) score += 15;
  }

  const coreWords = coreProductText(productType)
    .split(' ')
    .filter((word) => word.length >= 4 && !['with', 'from', 'unisex'].includes(word));
  for (const word of coreWords) {
    if (blueprintText.includes(word)) score += 3;
  }
  return score;
}

export function selectPrintifyBlueprint(
  productType: string,
  blueprints: PrintifyBlueprint[]
): PrintifyBlueprint | null {
  let best: { blueprint: PrintifyBlueprint; score: number } | null = null;
  for (const blueprint of blueprints) {
    const score = scoreBlueprint(productType, blueprint);
    if (score <= 0) continue;
    if (
      !best ||
      score > best.score ||
      (score === best.score && blueprint.id < best.blueprint.id)
    ) {
      best = { blueprint, score };
    }
  }
  return best?.blueprint ?? null;
}

async function printifyGet(
  token: string,
  path: string
): Promise<{ ok: boolean; status: number; body: unknown; error?: string }> {
  const res = await fetch(`${PRINTIFY_API}${path}`, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
      'User-Agent': 'ULTRON-OS',
    },
    cache: 'no-store',
  });
  const body = await readBody(res);
  if (!res.ok) {
    notePrintifyResponse(res, body);
    return { ok: false, status: res.status, body, error: formatPrintifyError(body, res.status) };
  }
  return { ok: true, status: res.status, body };
}

function parseBlueprints(body: unknown): PrintifyBlueprint[] {
  return asArray(body).flatMap((row) => {
    const record = asRecord(row);
    const id = numberId(record?.id);
    const title = typeof record?.title === 'string' ? record.title.trim() : '';
    if (!record || !id || !title) return [];
    return [
      {
        id,
        title,
        brand: typeof record.brand === 'string' ? record.brand.trim() : '',
        model: typeof record.model === 'string' ? record.model.trim() : '',
      },
    ];
  });
}

async function loadPrintifyCatalog(token: string): Promise<PrintifyBlueprint[]> {
  if (catalogCache && catalogCache.expiresAt > Date.now()) return catalogCache.blueprints;
  if (catalogRequest) return catalogRequest;
  catalogRequest = (async () => {
    const result = await printifyGet(token, '/catalog/blueprints.json');
    if (!result.ok) {
      throw new Error(result.error || 'Printify catalog lookup failed.');
    }
    const blueprints = parseBlueprints(result.body);
    if (blueprints.length === 0) {
      throw new Error('Printify catalog returned no blueprints.');
    }
    catalogCache = { expiresAt: Date.now() + CATALOG_TTL_MS, blueprints };
    return blueprints;
  })().finally(() => {
    catalogRequest = null;
  });
  return catalogRequest;
}

export async function resolvePrintifyBlueprint(productType: string): Promise<PrintifyBlueprint> {
  const requested = productType.trim();
  if (!requested) {
    throw new Error('No Printify blueprint is mapped for an empty product type.');
  }
  const token = getPrintifyApiToken();
  if (!token) {
    throw new Error('PRINTIFY_API_TOKEN is missing or empty.');
  }
  const blueprints = await loadPrintifyCatalog(token);
  const match = selectPrintifyBlueprint(requested, blueprints);
  if (!match) {
    throw new Error(`No Printify blueprint is mapped for "${requested}"`);
  }
  console.log(`[Printify] Matched "${requested}" -> Blueprint #${match.id} ("${match.title}")`);
  return match;
}

interface PrintifyProvider {
  id: number;
  title: string;
  country: string;
}

function parseProviders(body: unknown): PrintifyProvider[] {
  return asArray(body).flatMap((row) => {
    const record = asRecord(row);
    const id = numberId(record?.id);
    if (!record || !id) return [];
    const location = asRecord(record.location);
    const country = typeof location?.country === 'string' ? location.country : '';
    const title =
      typeof record.title === 'string' && record.title.trim() ? record.title.trim() : `Provider ${id}`;
    return [{ id, title, country }];
  });
}

function providerMatchesHint(provider: PrintifyProvider, notes: string[]): boolean {
  const providerName = compact(provider.title);
  if (providerName.length < 6) return false;
  return notes.some((note) => {
    const hint = compact(note);
    if (hint.length < 6) return false;
    return providerName.includes(hint) || hint.includes(providerName);
  });
}

function isUsCountry(country: string): boolean {
  const normalized = normalize(country);
  return normalized === 'us' || normalized === 'usa' || normalized === 'united states';
}

function placeholderPosition(value: unknown): string | null {
  const record = asRecord(value);
  const position = record?.position;
  return typeof position === 'string' && position.trim() ? position.trim() : null;
}

interface CatalogVariant {
  id: number;
  position: string | null;
}

function parseVariants(body: unknown): CatalogVariant[] {
  const root = asRecord(body);
  const shared = placeholderPosition(asArray(root?.placeholders)[0]);
  const rows = asArray(root?.variants ?? body);
  return rows.flatMap((row) => {
    const record = asRecord(row);
    const id = numberId(record?.id);
    if (!record || !id) return [];
    if (record.is_enabled === false || record.is_available === false) return [];
    const own = placeholderPosition(asArray(record.placeholders)[0]);
    return [{ id, position: own || shared }];
  });
}

export async function resolvePrintifyDraftSetup(
  productType: string,
  priceCents: number
): Promise<PrintifyDraftSetup> {
  const blueprint = await resolvePrintifyBlueprint(productType);
  const token = getPrintifyApiToken();
  if (!token) throw new Error('PRINTIFY_API_TOKEN is missing or empty.');

  const providersResult = await printifyGet(
    token,
    `/catalog/blueprints/${blueprint.id}/print_providers.json`
  );
  if (!providersResult.ok) {
    throw new Error(providersResult.error || 'Printify print provider lookup failed.');
  }
  const providers = parseProviders(providersResult.body);
  const notes = parentheticalNotes(productType);
  const provider =
    providers.find((entry) => providerMatchesHint(entry, notes)) ||
    providers.find((entry) => isUsCountry(entry.country)) ||
    providers[0];
  if (!provider) {
    throw new Error(`Printify blueprint #${blueprint.id} has no print providers.`);
  }

  const variantsResult = await printifyGet(
    token,
    `/catalog/blueprints/${blueprint.id}/print_providers/${provider.id}/variants.json`
  );
  if (!variantsResult.ok) {
    throw new Error(variantsResult.error || 'Printify variant lookup failed.');
  }
  const available = parseVariants(variantsResult.body).filter((variant) => variant.position);
  const position = available[0]?.position;
  const chosen = available.filter((variant) => variant.position === position).slice(0, 6);
  if (!position || chosen.length === 0) {
    throw new Error(
      `Printify blueprint #${blueprint.id} from ${provider.title} has no printable variants.`
    );
  }

  const price = Number.isFinite(priceCents) && priceCents > 0 ? Math.round(priceCents) : 2800;
  console.log(
    `[Printify] Provider #${provider.id} ("${provider.title}") position ${position}, ${chosen.length} variants`
  );
  return {
    blueprintId: blueprint.id,
    blueprintTitle: blueprint.title,
    printProviderId: provider.id,
    printProviderTitle: provider.title,
    position,
    variants: chosen.map((variant) => ({ id: variant.id, price, is_enabled: true as const })),
  };
}

export function buildPrintifyImageUpload(
  imageUrl: string,
  itemId: string
): { file_name: string; contents?: string; url?: string } {
  if (imageUrl.startsWith('data:')) {
    const payload = imageUrl.split(',')[1] || '';
    const decoded = decodeURIComponent(payload);
    const contents = imageUrl.includes(';base64') ? decoded : Buffer.from(decoded).toString('base64');
    const extension = imageUrl.includes('svg') ? 'svg' : 'png';
    return { file_name: `sunday-stem-${itemId}.${extension}`, contents };
  }
  if (/^https?:\/\//i.test(imageUrl)) {
    return { file_name: `sunday-stem-${itemId}.png`, url: imageUrl };
  }
  if (fs.existsSync(imageUrl)) {
    const extension = path.extname(imageUrl).replace('.', '') || 'png';
    return {
      file_name: `sunday-stem-${itemId}.${extension}`,
      contents: fs.readFileSync(imageUrl).toString('base64'),
    };
  }
  return { file_name: `sunday-stem-${itemId}.png`, url: imageUrl };
}

export async function printifyJson(
  token: string,
  path: string,
  init: { method: 'POST'; body: unknown }
): Promise<{ ok: boolean; status: number; body: unknown; error?: string }> {
  const res = await fetch(`${PRINTIFY_API}${path}`, {
    method: init.method,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'User-Agent': 'ULTRON-OS',
    },
    body: JSON.stringify(init.body),
    cache: 'no-store',
  });
  const body = await readBody(res);
  const success = res.status === 200 || res.status === 201;
  if (!success) {
    notePrintifyResponse(res, body);
    return { ok: false, status: res.status, body, error: formatPrintifyError(body, res.status) };
  }
  return { ok: true, status: res.status, body };
}
