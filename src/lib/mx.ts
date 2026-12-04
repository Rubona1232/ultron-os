const CACHE_TTL_MS = 10 * 60 * 1000;

export interface MxLookupResult {
  ok: boolean;
  records: string[];
  error?: string;
}

interface DnsAnswer {
  type?: number;
  data?: string;
}

interface DnsJson {
  Status?: number;
  Answer?: DnsAnswer[];
}

interface CacheEntry {
  expiresAt: number;
  result: MxLookupResult;
}

const cache = new Map<string, CacheEntry>();
const inflight = new Map<string, Promise<MxLookupResult>>();

function normalizeDomain(domain: string): string {
  return domain.trim().toLowerCase().replace(/\.+$/, '');
}

function mxExchange(data: string): string {
  const parts = data.trim().split(/\s+/);
  const exchange =
    parts.length >= 2 && /^\d+$/.test(parts[0]) ? parts.slice(1).join(' ') : parts[0] || '';
  return exchange.trim().toLowerCase().replace(/\.+$/, '');
}

function mxRecords(answer: DnsAnswer[] | undefined): string[] {
  if (!Array.isArray(answer)) return [];
  const records: string[] = [];
  for (const row of answer) {
    if (row?.type !== 15 || typeof row.data !== 'string') continue;
    const target = mxExchange(row.data);
    if (!target || target === '.' || target === 'localhost') continue;
    records.push(target);
  }
  return records;
}

function interpretDns(body: DnsJson): MxLookupResult {
  const records = mxRecords(body.Answer);
  if (body.Status === 3 || (body.Status === 0 && records.length === 0)) {
    return { ok: false, records: [], error: 'No MX records' };
  }
  if (body.Status === 0) {
    return { ok: true, records };
  }
  return { ok: false, records: [], error: `DNS status ${body.Status ?? 'unknown'}` };
}

async function queryDns(url: string): Promise<MxLookupResult> {
  const response = await fetch(url, {
    headers: { Accept: 'application/dns-json' },
    signal: AbortSignal.timeout(5000),
    cache: 'no-store',
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  return interpretDns((await response.json()) as DnsJson);
}

async function lookupMx(domain: string): Promise<MxLookupResult> {
  const cloudflare = `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(domain)}&type=MX`;
  try {
    return await queryDns(cloudflare);
  } catch {
    const google = `https://dns.google/resolve?name=${encodeURIComponent(domain)}&type=MX`;
    return queryDns(google);
  }
}

function remember(domain: string, result: MxLookupResult): MxLookupResult {
  cache.set(domain, { expiresAt: Date.now() + CACHE_TTL_MS, result });
  if (result.ok) {
    console.log(`[MX] ${domain}: ok (${result.records.length} records)`);
  } else {
    console.log(`[MX] ${domain}: failed (${result.error || 'lookup failed'})`);
  }
  return result;
}

export async function hasValidMx(domain: string): Promise<MxLookupResult> {
  const normalized = normalizeDomain(domain);
  if (!normalized || normalized === 'localhost' || !normalized.includes('.')) {
    return { ok: false, records: [], error: 'No MX records' };
  }

  const cached = cache.get(normalized);
  if (cached && cached.expiresAt > Date.now()) return cached.result;
  if (cached) cache.delete(normalized);

  const pending = inflight.get(normalized);
  if (pending) return pending;

  const request = lookupMx(normalized)
    .then((result) => remember(normalized, result))
    .catch((error: unknown) => {
      const message = error instanceof Error && error.message.trim() ? error.message : 'lookup failed';
      return remember(normalized, { ok: false, records: [], error: message });
    })
    .finally(() => {
      inflight.delete(normalized);
    });

  inflight.set(normalized, request);
  return request;
}
