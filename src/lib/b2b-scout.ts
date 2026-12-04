import { promises as dns } from 'node:dns';
import { isEmailShape } from '@/lib/b2b';
import { hunterSourceUrl, lookupHunterEmails, type HunterEmail } from '@/lib/hunter';
import { logUpstreamFailure } from '@/lib/errors';
import { hasValidMx } from '@/lib/mx';

const PAGE_TIMEOUT_MS = 6000;
const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const EMAIL_PATTERN = /[a-z0-9][a-z0-9._%+-]{0,63}@[a-z0-9][a-z0-9.-]*\.[a-z]{2,24}/gi;
const JUNK_EMAIL =
  /sentry|wixpress|example\.(com|org|net)|noreply|no-reply|donotreply|do-not-reply|wix\.com|godaddy|squarespace|schema\.org|sentry\.io|webpack|cloudflare|\.(png|jpe?g|gif|svg|webp|css|js)\b/i;
const GENERIC_LOCAL = /^(info|hello|contact|sales|support|admin|office|team|enquiries|inquiries|mail)$/i;
const ROLE_HINT = /operations|warehouse|logistics|founder|owner|chief executive|\bceo\b|president|director|plant|fulfillment/i;

export interface DiscoveredCompany {
  company_name: string;
  website_url: string;
  contact_page_url: string;
  industry_summary: string;
  decision_maker_name: string;
  found_email: string;
  email_source_url: string;
}

export interface FoundEmail {
  email: string;
  sourceUrl: string;
  emailSource: 'Website Scrape' | 'Hunter.io' | 'Web Search';
  contactName: string;
  contactRole: string;
}

export function hostnameOf(value: string): string | null {
  try {
    const url = new URL(value);
    return url.hostname.replace(/^www\./i, '').toLowerCase();
  } catch {
    return null;
  }
}

function isPrivateAddress(address: string): boolean {
  const normalized = address.toLowerCase().replace(/^\[|\]$/g, '');
  if (normalized === '::1' || normalized.startsWith('fe80:') || normalized.startsWith('fc') || normalized.startsWith('fd')) {
    return true;
  }
  const parts = normalized.split('.').map((part) => Number(part));
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) {
    return false;
  }
  const [a, b] = parts;
  if (a === 10 || a === 127 || a === 0) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  return false;
}

/** Drop trailing notes such as " (quote form)" before the URL is fetched. */
export function sanitizeWebUrl(value: string): string | null {
  const cleaned = value.trim().split(/\s+/)[0]?.replace(/[),.;]+$/, '') ?? '';
  if (!cleaned) return null;
  try {
    const url = new URL(cleaned);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    url.hash = '';
    return url.toString();
  } catch {
    return null;
  }
}

export async function isPublicWebUrl(value: string): Promise<string | null> {
  const sanitized = sanitizeWebUrl(value);
  if (!sanitized) return null;
  let url: URL;
  try {
    url = new URL(sanitized);
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  if (url.username || url.password) return null;
  const host = url.hostname.toLowerCase();
  if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) return null;
  if (isPrivateAddress(host)) return null;
  try {
    const lookedUp = await dns.lookup(host);
    if (isPrivateAddress(lookedUp.address)) return null;
  } catch {
    return null;
  }
  url.hash = '';
  return url.toString();
}

function decodeCloudflareEmails(html: string): string {
  return html.replace(/data-cfemail=["']([0-9a-f]+)["']/gi, (_match, hex: string) => {
    const decoded = decodeCfHex(hex);
    return decoded ? ` ${decoded} ` : _match;
  }).replace(/email-protection#([0-9a-f]+)/gi, (_match, hex: string) => {
    const decoded = decodeCfHex(hex);
    return decoded ? ` ${decoded} ` : _match;
  });
}

function decodeCfHex(hex: string): string {
  if (hex.length < 4 || hex.length % 2 !== 0) return '';
  const key = Number.parseInt(hex.slice(0, 2), 16);
  if (!Number.isFinite(key)) return '';
  let email = '';
  for (let index = 2; index < hex.length; index += 2) {
    const value = Number.parseInt(hex.slice(index, index + 2), 16);
    if (!Number.isFinite(value)) return '';
    email += String.fromCharCode(value ^ key);
  }
  return email;
}

export function extractEmails(html: string): string[] {
  const decoded = decodeCloudflareEmails(html)
    .replace(/&#64;|&commat;/gi, '@')
    .replace(/&amp;/gi, '&')
    .replace(/%40/gi, '@');
  const found = new Set<string>();
  const mailto = decoded.matchAll(/mailto:([^"'?\s>]+)/gi);
  for (const match of mailto) {
    const email = match[1].trim().toLowerCase();
    if (isKeepableEmail(email)) found.add(email);
  }
  const loose = decoded.match(EMAIL_PATTERN) || [];
  for (const raw of loose) {
    const email = raw.trim().toLowerCase().replace(/[).,;]+$/, '');
    if (isKeepableEmail(email)) found.add(email);
  }
  return [...found];
}

function isKeepableEmail(email: string): boolean {
  if (!isEmailShape(email) || email.length > 120) return false;
  if (JUNK_EMAIL.test(email)) return false;
  const [local, domain] = email.split('@');
  if (!local || !domain || domain.endsWith('.png') || domain.endsWith('.jpg')) return false;
  return true;
}

export async function fetchPage(url: string): Promise<{ url: string; html: string } | null> {
  const safe = await isPublicWebUrl(url);
  if (!safe) return null;
  try {
    const response = await fetch(safe, {
      headers: {
        Accept: 'text/html',
        'Accept-Language': 'en-US,en;q=0.9',
        'User-Agent': USER_AGENT,
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(PAGE_TIMEOUT_MS),
      cache: 'no-store',
    });
    if (!response.ok) {
      const host = new URL(response.url || safe).host;
      if (response.status >= 520 && response.status <= 526) {
        const snippet = (await response.text().catch(() => '')).slice(0, 500);
        logUpstreamFailure('Website', response.status, host, snippet);
      } else {
        console.error(`[upstream] Website ${host} HTTP ${response.status}`);
      }
      return null;
    }
    const finalUrl = await isPublicWebUrl(response.url || safe);
    if (!finalUrl) return null;
    const html = (await response.text()).slice(0, 400_000);
    return { url: finalUrl, html };
  } catch {
    return null;
  }
}

export async function emailDomainAcceptsMail(email: string): Promise<boolean> {
  const domain = email.split('@')[1]?.trim().toLowerCase().replace(/\.$/, '') || '';
  if (!domain || domain === 'localhost') return false;
  const result = await hasValidMx(domain);
  return result.ok;
}

function sameOrganization(email: string, websiteHost: string): boolean {
  const domain = email.split('@')[1]?.toLowerCase() || '';
  return domain === websiteHost || domain.endsWith(`.${websiteHost}`) || websiteHost.endsWith(`.${domain}`);
}

function rankScraped(email: string, websiteHost: string): number {
  const local = email.split('@')[0] || '';
  const generic = GENERIC_LOCAL.test(local);
  if (sameOrganization(email, websiteHost) && !generic) return 0;
  if (sameOrganization(email, websiteHost)) return 2;
  return 4;
}

export async function findRealEmail(
  company: DiscoveredCompany,
  websiteHost: string,
  homepage?: { url: string; html: string } | null
): Promise<FoundEmail | null> {
  const pages = uniqueUrls([
    homepage ? '' : company.website_url,
    company.contact_page_url,
    originPath(company.website_url, '/contact'),
    originPath(company.website_url, '/contact-us'),
    originPath(company.website_url, '/about'),
    originPath(company.website_url, '/privacy-policy'),
  ]);
  const scraped: { email: string; sourceUrl: string; rank: number }[] = [];
  if (homepage) {
    for (const email of extractEmails(homepage.html)) {
      scraped.push({ email, sourceUrl: homepage.url, rank: rankScraped(email, websiteHost) });
    }
  }
  const fetched = await Promise.all(pages.map((page) => fetchPage(page)));
  for (const page of fetched) {
    if (!page) continue;
    for (const email of extractEmails(page.html)) {
      scraped.push({ email, sourceUrl: page.url, rank: rankScraped(email, websiteHost) });
    }
  }
  scraped.sort((a, b) => a.rank - b.rank);

  const hunter = (await lookupHunterEmails(company.website_url))
    .map((row) => {
      const email = row.value?.trim().toLowerCase() || '';
      const roleText = `${row.position || ''} ${row.department || ''}`;
      const roleMatch = ROLE_HINT.test(roleText) ? 0 : row.type === 'personal' ? 1 : 3;
      return { row, email, roleMatch };
    })
    .filter((row) => isKeepableEmail(row.email))
    .sort((a, b) => a.roleMatch - b.roleMatch || (b.row.confidence || 0) - (a.row.confidence || 0));

  const ordered: FoundEmail[] = [
    ...hunter
      .filter((row) => row.roleMatch === 0)
      .map((row) => hunterFound(row.row, row.email, company.website_url)),
    ...scraped.filter((row) => row.rank === 0).map((row) => scrapeFound(row.email, row.sourceUrl)),
    ...hunter
      .filter((row) => row.roleMatch === 1)
      .map((row) => hunterFound(row.row, row.email, company.website_url)),
    ...hunter
      .filter((row) => row.roleMatch >= 3)
      .map((row) => hunterFound(row.row, row.email, company.website_url)),
    ...scraped.filter((row) => row.rank >= 2).map((row) => scrapeFound(row.email, row.sourceUrl)),
  ];

  const seen = new Set<string>();
  for (const candidate of ordered) {
    if (seen.has(candidate.email)) continue;
    seen.add(candidate.email);
    if (await emailDomainAcceptsMail(candidate.email)) return candidate;
  }
  return null;
}

function hunterFound(row: HunterEmail, email: string, fallbackUrl: string): FoundEmail {
  const name = [row.first_name, row.last_name].filter(Boolean).join(' ').trim();
  return {
    email,
    sourceUrl: hunterSourceUrl(row, fallbackUrl),
    emailSource: 'Hunter.io',
    contactName: name,
    contactRole: row.position?.trim() || row.department?.trim() || 'Public contact',
  };
}

function scrapeFound(email: string, sourceUrl: string): FoundEmail {
  return {
    email,
    sourceUrl,
    emailSource: 'Website Scrape',
    contactName: '',
    contactRole: GENERIC_LOCAL.test(email.split('@')[0] || '') ? 'Public inbox' : 'Public contact',
  };
}

function uniqueUrls(values: string[]): string[] {
  const seen = new Set<string>();
  const urls: string[] = [];
  for (const value of values) {
    const trimmed = value.trim();
    if (!trimmed) continue;
    const key = trimmed.replace(/\/$/, '').toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    urls.push(trimmed);
  }
  return urls;
}

function originPath(website: string, pathname: string): string {
  try {
    const url = new URL(website);
    url.pathname = pathname;
    url.search = '';
    url.hash = '';
    return url.toString();
  } catch {
    return '';
  }
}

export async function confirmCompanyEmail(
  email: string,
  sourceUrl: string,
  websiteHost: string
): Promise<FoundEmail | null> {
  const normalized = email.trim().toLowerCase().replace(/[),.;]+$/, '');
  if (!isKeepableEmail(normalized) || !sameOrganization(normalized, websiteHost)) return null;
  if (!(await emailDomainAcceptsMail(normalized))) return null;
  const source = (await isPublicWebUrl(sourceUrl)) || `https://${websiteHost}`;
  return {
    email: normalized,
    sourceUrl: source,
    emailSource: 'Web Search',
    contactName: '',
    contactRole: 'Public contact',
  };
}

export function parseCompanyJson(raw: string): DiscoveredCompany[] {
  const stripped = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
    .trim();
  const start = stripped.indexOf('{');
  const end = stripped.lastIndexOf('}');
  if (start === -1 || end <= start) return [];
  const parsed = JSON.parse(stripped.slice(start, end + 1)) as { companies?: unknown };
  if (!Array.isArray(parsed.companies)) return [];
  return parsed.companies.flatMap((row) => {
    if (!row || typeof row !== 'object') return [];
    const record = row as Record<string, unknown>;
    const company = text(record.company_name);
    const website = text(record.website_url);
    if (!company || !website) return [];
    return [
      {
        company_name: company,
        website_url: website,
        contact_page_url: text(record.contact_page_url),
        industry_summary: text(record.industry_summary),
        decision_maker_name: text(record.decision_maker_name),
        found_email: text(record.found_email),
        email_source_url: text(record.email_source_url),
      },
    ];
  });
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}
