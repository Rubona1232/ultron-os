import fs from 'node:fs';
import path from 'node:path';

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
  const detail = printablePrintifyBody(body);
  if (detail) return `Printify ${status}: ${detail}`;
  return `Printify returned HTTP ${status}.`;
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
    return { ok: false, status: res.status, body, error: formatPrintifyError(body, res.status) };
  }
  return { ok: true, status: res.status, body };
}
