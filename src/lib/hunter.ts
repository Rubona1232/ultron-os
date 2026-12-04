import fs from 'node:fs';
import path from 'node:path';
import { logUpstreamFailure } from '@/lib/errors';

const ENV_LOCAL_NAME = '.env.local';
const ROLE_HINT =
  /operations|warehouse|logistics|supply chain|fulfillment|founder|chief executive|\bceo\b/i;

let hunterRateLimited = false;

/** Allow a new scout run to try Hunter once. A 429 inside that run still stops the rest. */
export function clearHunterRateLimit(): void {
  hunterRateLimited = false;
}

function markHunterRateLimited(): void {
  if (hunterRateLimited) return;
  hunterRateLimited = true;
  console.log('[Hunter] 429 quota/rate limit reached — stopping Hunter calls');
}

export interface HunterEmail {
  value?: string;
  position?: string | null;
  department?: string | null;
  confidence?: number;
  first_name?: string | null;
  last_name?: string | null;
  type?: string | null;
  verification?: { status?: string | null } | null;
  sources?: { uri?: string | null }[];
}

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
 * Last uncommented HUNTER_API_KEY in .env.local wins.
 * process.env is used only when that file does not exist.
 */
function readEnvLocalHunterKey(): { exists: boolean; key?: string } {
  const filePath = envLocalPath();
  if (!fs.existsSync(filePath)) return { exists: false };

  const text = fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '');
  let key: string | undefined;
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const match = line.match(/^(?:export\s+)?HUNTER_API_KEY\s*=\s*(.*)$/);
    if (!match) continue;
    const value = unquote(match[1] ?? '');
    key = value || undefined;
  }
  return { exists: true, key };
}

export function getHunterApiKey(): string | undefined {
  const fromFile = readEnvLocalHunterKey();
  if (fromFile.exists) return fromFile.key;
  const fromProcess = process.env.HUNTER_API_KEY?.trim();
  return fromProcess || undefined;
}

export function logHunterKeyStatus(): void {
  const key = getHunterApiKey() ?? '';
  if (!key) {
    console.log('[Hunter] No HUNTER_API_KEY found — skipping Hunter enrichment');
    return;
  }
  console.log(`[Hunter] Key loaded ending in ...${key.slice(-4)}`);
}

/** `https://www.dclcorp.com/contact` -> `dclcorp.com`. */
export function normalizeHunterDomain(websiteUrl: string): string | null {
  const cleaned = websiteUrl.trim().split(/\s+/)[0]?.replace(/[),.;]+$/, '') ?? '';
  if (!cleaned) return null;
  try {
    const withProtocol = /^https?:\/\//i.test(cleaned) ? cleaned : `https://${cleaned}`;
    const host = new URL(withProtocol).hostname
      .replace(/\.$/, '')
      .replace(/^www\./i, '')
      .toLowerCase();
    if (!host || host === 'localhost' || host.endsWith('.local') || !host.includes('.')) return null;
    if (!/^[a-z0-9.-]+$/.test(host)) return null;
    return host;
  } catch {
    return null;
  }
}

export function hunterSourceUrl(email: HunterEmail, websiteUrl: string): string {
  const uri = email.sources?.[0]?.uri?.trim();
  if (uri && /^https?:\/\//i.test(uri)) return uri;
  return websiteUrl;
}

export function rankHunterEmails(emails: HunterEmail[]): HunterEmail[] {
  return emails
    .filter((email) => email.verification?.status !== 'invalid')
    .filter((email) => typeof email.value === 'string' && email.value.includes('@'))
    .map((email) => {
      const roleText = `${email.position || ''} ${email.department || ''}`;
      const roleRank = ROLE_HINT.test(roleText) ? 0 : email.type === 'personal' ? 1 : 2;
      return { email, roleRank, confidence: Number(email.confidence) || 0 };
    })
    .sort((a, b) => a.roleRank - b.roleRank || b.confidence - a.confidence)
    .map((row) => row.email);
}

/**
 * 0-credit email-count first. domain-search runs only when Hunter already
 * indexes at least one address. Any failure returns [] and does not throw.
 */
export interface HunterCompany {
  name: string;
  domain: string;
  industry: string;
  description: string;
  personalEmails: number;
  totalEmails: number;
}

export type HunterDiscoverResult =
  | { ok: true; companies: HunterCompany[] }
  | { ok: false; status: number; body: string; code: string };

function hunterErrorCode(body: unknown): string {
  if (!body || typeof body !== 'object') return '';
  const record = body as {
    error?: unknown;
    errors?: { id?: string; details?: string; code?: number }[];
  };
  const first = Array.isArray(record.errors) ? record.errors[0] : undefined;
  if (typeof first?.id === 'string' && first.id.trim()) return first.id.trim();
  if (typeof first?.details === 'string' && first.details.trim()) return first.details.trim();
  if (typeof record.error === 'string' && record.error.trim()) return record.error.trim();
  return '';
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : null;
}

function parseDiscoverCompanies(body: unknown): HunterCompany[] {
  const root = asRecord(body);
  const data = root?.data;
  const rows = Array.isArray(data)
    ? data
    : Array.isArray(asRecord(data)?.companies)
      ? (asRecord(data)?.companies as unknown[])
      : Array.isArray(asRecord(data)?.results)
        ? (asRecord(data)?.results as unknown[])
        : [];
  return rows.flatMap((row) => {
    const record = asRecord(row);
    if (!record) return [];
    const domain = normalizeHunterDomain(String(record.domain || record.website || ''));
    const name = String(record.organization || record.name || record.company || '').trim();
    if (!domain || !name) return [];
    const counts = asRecord(record.emails_count);
    return [
      {
        name,
        domain,
        industry: String(record.industry || '').trim(),
        description: String(record.description || record.industry || '').trim(),
        personalEmails: Number(counts?.personal) || 0,
        totalEmails: Number(counts?.total) || 0,
      },
    ];
  });
}

/** Primary company finder. Does not throw. */
export async function discoverHunterCompanies(
  niche: string,
  location: string
): Promise<HunterDiscoverResult> {
  const key = getHunterApiKey();
  if (!key) return { ok: false, status: 0, body: 'missing HUNTER_API_KEY', code: 'missing_key' };
  if (hunterRateLimited) {
    return { ok: false, status: 429, body: 'rate limited', code: '429' };
  }
  try {
    const response = await fetch('https://api.hunter.io/v2/discover', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'X-API-KEY': key,
      },
      body: JSON.stringify({
        query: `${niche} companies in ${location}`,
        limit: 25,
      }),
      signal: AbortSignal.timeout(15000),
      cache: 'no-store',
    });
    const text = await response.text();
    let json: unknown = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
    if (!response.ok) {
      const code = hunterErrorCode(json);
      logUpstreamFailure('Hunter', response.status, 'api.hunter.io', text);
      console.log(`[Hunter Discover] status=${response.status} code=${code || 'none'}`);
      if (response.status === 429) markHunterRateLimited();
      return { ok: false, status: response.status, body: text.slice(0, 800), code };
    }
    const companies = parseDiscoverCompanies(json);
    const withEmails = companies.filter((company) => company.totalEmails > 0).length;
    console.log(`[Hunter Discover] Found ${companies.length} companies (${withEmails} with indexed emails)`);
    return { ok: true, companies };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'request failed';
    console.log(`[Stage 1 Discover] ${message}`);
    return { ok: false, status: 0, body: message, code: 'network' };
  }
}

export interface HunterDomainSearch {
  emails: HunterEmail[];
  status: number;
}

/** Domain search after Discover already confirmed indexed emails. Does not throw. */
export async function searchHunterDomain(domain: string): Promise<HunterDomainSearch> {
  try {
    const key = getHunterApiKey();
    if (!key || !normalizeHunterDomain(domain)) return { emails: [], status: 0 };
    if (hunterRateLimited) return { emails: [], status: 429 };
    const response = await fetch(
      `https://api.hunter.io/v2/domain-search?domain=${encodeURIComponent(domain)}&limit=5`,
      {
        headers: { Accept: 'application/json', 'X-API-KEY': key },
        signal: AbortSignal.timeout(6000),
        cache: 'no-store',
      }
    );
    const body = (await response.json().catch(() => null)) as { data?: { emails?: HunterEmail[] } } | null;
    const emails = Array.isArray(body?.data?.emails) ? body.data.emails : [];
    const ranked = rankHunterEmails(emails);
    const creditsUsed = response.headers.get('x-credits-used') || '0';
    console.log(
      `[Hunter] ${domain}: status=${response.status}, creditsUsed=${creditsUsed}, emailsFound=${ranked.length}`
    );
    if (response.status >= 500) logUpstreamFailure('Hunter', response.status, 'api.hunter.io', '');
    if (response.status === 429) markHunterRateLimited();
    return { emails: response.ok ? ranked : [], status: response.status };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'request failed';
    console.log(`[Stage 2 domain-search] ${domain} failed: ${message}`);
    return { emails: [], status: 0 };
  }
}

export async function lookupHunterEmails(websiteUrl: string): Promise<HunterEmail[]> {
  try {
    const key = getHunterApiKey();
    if (!key) return [];
    const domain = normalizeHunterDomain(websiteUrl);
    if (!domain) return [];
    if (hunterRateLimited) return [];

    const countResponse = await fetch(
      `https://api.hunter.io/v2/email-count?domain=${encodeURIComponent(domain)}`,
      {
        headers: { Accept: 'application/json', 'X-API-KEY': key },
        signal: AbortSignal.timeout(5000),
        cache: 'no-store',
      }
    );
    const countBody = countResponse.ok
      ? ((await countResponse.json().catch(() => null)) as { data?: { total?: number } } | null)
      : null;
    const total = Number(countBody?.data?.total);
    if (!countResponse.ok) {
      if (countResponse.status === 429) markHunterRateLimited();
      console.log(`[Hunter] Skipped ${domain} (email-count status ${countResponse.status} — 0 credits used)`);
      return [];
    }
    if (!Number.isFinite(total) || total <= 0) {
      console.log(`[Hunter] Skipped ${domain} (0 indexed emails — 0 credits used)`);
      return [];
    }

    const searchResponse = await fetch(
      `https://api.hunter.io/v2/domain-search?domain=${encodeURIComponent(domain)}&limit=5`,
      {
        headers: {
          Accept: 'application/json',
          'X-API-KEY': key,
        },
        signal: AbortSignal.timeout(6000),
        cache: 'no-store',
      }
    );
    const searchBody = (await searchResponse.json().catch(() => null)) as {
      data?: { emails?: HunterEmail[] };
    } | null;
    const emails = Array.isArray(searchBody?.data?.emails) ? searchBody.data.emails : [];
    const ranked = rankHunterEmails(emails);
    const creditsUsed = searchResponse.headers.get('x-credits-used') || '0';
    console.log(
      `[Hunter] ${domain}: status=${searchResponse.status}, creditsUsed=${creditsUsed}, emailsFound=${ranked.length}`
    );
    if (searchResponse.status >= 500) {
      logUpstreamFailure('Hunter', searchResponse.status, 'api.hunter.io', '');
    }
    if (searchResponse.status === 429) {
      markHunterRateLimited();
      return [];
    }
    return searchResponse.ok ? ranked : [];
  } catch (error) {
    const message = error instanceof Error ? error.message : 'request failed';
    console.log(`[Hunter] Lookup failed (${message}) — continuing without Hunter`);
    return [];
  }
}
