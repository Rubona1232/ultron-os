import { NextRequest, NextResponse } from 'next/server';
import { BAYSIGHT_URL, finalizeBaySightPitch, isEmailShape, PITCH_SIGNOFF } from '@/lib/b2b';
import {
  confirmCompanyEmail,
  emailDomainAcceptsMail,
  fetchPage,
  findRealEmail,
  hostnameOf,
  isPublicWebUrl,
  parseCompanyJson,
  type DiscoveredCompany,
  type FoundEmail,
} from '@/lib/b2b-scout';
import { generateDemoB2BBatch } from '@/lib/demo-seed';
import {
  clearHunterRateLimit,
  discoverHunterCompanies,
  getHunterApiKey,
  hunterSourceUrl,
  logHunterKeyStatus,
  normalizeHunterDomain,
  searchHunterDomain,
  type HunterCompany,
  type HunterEmail,
} from '@/lib/hunter';
import {
  getOpenAIApiKey,
  getOpenAIClient,
  getOpenAIScoutModel,
  logOpenAIKeySource,
  logOpenAIScoutModel,
} from '@/lib/openai';
import { B2B_STATUS_MIGRATION, queueVerifiedLeads } from '@/lib/b2b-dispatch';
import { getAdminSupabase, isServerLiveMode } from '@/lib/supabase';
import { ROOM_IDS } from '@/types/ultron';

export const maxDuration = 120;

const OPTIONAL_COLUMNS = [
  'is_verified_contact',
  'source_url',
  'email_source',
  'website_url',
  'contact_page_url',
] as const;

interface ScoutRow {
  company_name: string;
  contact_name: string;
  contact_role: string;
  contact_email: string;
  industry: string;
  location: string;
  pain_point: string;
  email_subject: string;
  email_body: string;
  deal_type: 'monthly' | 'one_time';
  deal_value: number;
  stage: 'Queued';
  status: 'needs_approval' | 'queued';
  is_verified_contact: boolean;
  source_url: string;
  email_source: string | null;
  website_url: string;
  contact_page_url: string;
}

function errorMessage(error: unknown, fallback: string) {
  if (error instanceof Error && error.message.trim()) return error.message;
  if (
    error &&
    typeof error === 'object' &&
    'message' in error &&
    typeof error.message === 'string' &&
    error.message.trim()
  ) {
    return error.message;
  }
  return fallback;
}

function clampBatch(value: unknown): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return 5;
  return Math.min(8, Math.max(1, Math.round(parsed)));
}

function normalizeName(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function hostKey(value: string): string {
  const trimmed = value.trim().toLowerCase();
  if (!trimmed) return '';
  try {
    return new URL(trimmed.includes('://') ? trimmed : `https://${trimmed}`).hostname
      .replace(/^www\./, '');
  } catch {
    return trimmed.replace(/^www\./, '');
  }
}

async function discoverCompanies(
  niche: string,
  region: string,
  count: number,
  excluded: string[]
) {
  const excludedBlock = excluded.length
    ? `\nDo not return any of these companies or domains already on file:\n${excluded.slice(0, 80).join('\n')}`
    : '';
  return discoverResponse(`Search the live web for real, currently operating businesses.
Target niche: ${niche}
Target region: ${region}
Return up to ${count} distinct companies.${excludedBlock}

Rules:
- Use only businesses you actually find in search results. Do not invent companies.
- website_url must be a real http(s) URL from the search results.
- contact_page_url is a contact page URL from the search results, or "" if none was found.
- industry_summary is 1-2 sentences about what that company actually does, based on the search result.
- decision_maker_name is a person's name only when it is publicly listed in the result. Otherwise "".
- Also search for a published email on that company's domain, including queries like "@theirdomain.com" and "contact" site:theirdomain.com.
- found_email is an address you actually saw in a search result on that domain or its parent domain. Otherwise "".
- email_source_url is the exact page URL where that address appeared. Otherwise "".
- Never invent an email address. website_url and contact_page_url must be the bare URL only, with no notes or parentheses after it.

Return strict JSON only, with no markdown:
{"companies":[{"company_name":"","website_url":"","contact_page_url":"","industry_summary":"","decision_maker_name":"","found_email":"","email_source_url":""}]}`);
}

async function searchIndexedEmails(targets: { company: string; domain: string }[]) {
  if (targets.length === 0) return [] as { domain?: string; found_email?: string; email_source_url?: string }[];
  const queries = targets
    .map(
      (target) =>
        `- ${target.company} (${target.domain}): search "@${target.domain}" and "contact" site:${target.domain}`
    )
    .join('\n');
  const response = await discoverResponse(
    `Use web search to find one published email address for each company domain.
For every domain, run the searches listed below and open contact, about, or privacy pages on that domain when they appear.
Return found_email only when you saw that exact address in a result. The address domain must be the company domain or its parent domain.
email_source_url is the exact result URL where the address appeared. If you cannot find a published address, use empty strings. Do not invent an email.

${queries}

Return strict JSON only:
{"emails":[{"domain":"","found_email":"","email_source_url":""}]}`
  );
  const parsed = JSON.parse(extractJson(response.output_text || '{"emails":[]}')) as {
    emails?: { domain?: string; found_email?: string; email_source_url?: string }[];
  };
  return Array.isArray(parsed.emails) ? parsed.emails : [];
}

function extractJson(raw: string) {
  const stripped = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  const start = stripped.indexOf('{');
  const end = stripped.lastIndexOf('}');
  if (start === -1 || end <= start) return '{"emails":[]}';
  return stripped.slice(start, end + 1);
}

async function createScoutResponse(input: string, webSearch: boolean) {
  const client = getOpenAIClient();
  const model = getOpenAIScoutModel();
  const base = {
    model,
    input,
    ...(webSearch
      ? {
          tools: [
            {
              type: 'web_search' as const,
              external_web_access: true,
              search_context_size: 'medium' as const,
            },
          ],
        }
      : {}),
  };
  try {
    return await client.responses.create({
      ...base,
      text: { format: { type: 'json_object' } },
    });
  } catch (error) {
    const message = errorMessage(error, '');
    if (!/json|format|response_format|text\.format/i.test(message)) throw error;
    return client.responses.create(base);
  }
}

async function discoverResponse(input: string) {
  return createScoutResponse(input, true);
}

async function draftPitches(
  rows: { company: string; website: string; summary: string; contact: string; role: string }[]
) {
  if (rows.length === 0) return [] as { email_subject?: string; email_body?: string }[];
  const roster = rows
    .map(
      (row, index) =>
        `${index + 1}. ${row.company}\nWebsite: ${row.website}\nContact: ${row.contact || 'the operations team'}${row.role ? ` (${row.role})` : ''}\nWhat they do: ${row.summary || 'warehouse or fulfillment operation'}`
    )
    .join('\n\n');
  const response = await createScoutResponse(
    `Write a concise BaySight cold email for each real company. BaySight is "3D Warehouse Visibility Without Moving a Single Box": a custom 3D map of the warehouse the company already runs, with chaotic-slotting search, sheet/ERP sync, and isolated logins. Offer a 5-minute live demo. Pricing may be mentioned as $199-$499/mo or a $2,500-$5,000 one-time build.
Use only the company facts provided. Do not invent an email address or a different company.
Every email_body must include ${BAYSIGHT_URL} and end with exactly: ${PITCH_SIGNOFF}
Return {"pitches":[{"email_subject":"","email_body":""}]} with one pitch per company, in the same order. Each body is 80-120 words.

${roster}`,
    false
  );
  const parsed = JSON.parse(extractJson(response.output_text || '{"pitches":[]}')) as {
    pitches?: { email_subject?: string; email_body?: string }[];
  };
  return Array.isArray(parsed.pitches) ? parsed.pitches : [];
}

function hunterContactName(email: HunterEmail): string {
  return [email.first_name, email.last_name].filter((part) => part && part.trim()).join(' ').trim();
}

async function verifyHunterCompany(
  company: HunterCompany
): Promise<{ found: FoundEmail | null; status: number }> {
  const website = `https://${company.domain}`;
  const searched = await searchHunterDomain(company.domain);
  if (searched.status === 429) return { found: null, status: 429 };
  for (const email of searched.emails) {
    try {
      const address = email.value?.trim().toLowerCase() || '';
      if (!isEmailShape(address)) continue;
      if (!(await emailDomainAcceptsMail(address))) continue;
      return {
        found: {
          email: address,
          sourceUrl: hunterSourceUrl(email, website),
          emailSource: 'Hunter.io',
          contactName: hunterContactName(email),
          contactRole: email.position?.trim() || (email.type === 'personal' ? 'Decision maker' : 'Company inbox'),
        },
        status: searched.status,
      };
    } catch (error) {
      console.error(`[Stage 2 domain-search] ${company.domain}`, errorMessage(error, 'email check failed'));
    }
  }
  return { found: null, status: searched.status };
}

function fallbackPitch(company: string, website: string, summary: string, contact: string) {
  const first = contact.split(/\s+/)[0] || 'there';
  return finalizeBaySightPitch(
    `Hi ${first},\n\nI was looking at ${company} (${website}). ${summary || 'The operation depends on finding the right pallet, SKU, or BOM without walking the floor.'}\n\nBaySight turns the warehouse you already run into a 3D map, so the team can search a chaotic slot and see the exact rack without moving a box.\n\nOpen to a 5-minute live walkthrough?`
  );
}

async function insertScoutRows(
  supabase: NonNullable<ReturnType<typeof getAdminSupabase>>,
  rows: ScoutRow[]
) {
  const dropped = new Set<string>();
  let lastError = 'b2b_leads insert failed';
  for (let attempt = 0; attempt <= OPTIONAL_COLUMNS.length; attempt += 1) {
    const payload = rows.map((row) => {
      const record: Record<string, unknown> = { ...row };
      for (const column of dropped) delete record[column];
      return record;
    });
    const result = await supabase.from('b2b_leads').insert(payload).select('*');
    if (!result.error) {
      const saved = result.data ?? [];
      return {
        leads: rows.map((row) => {
          const stored = saved.find((lead) => lead.company_name === row.company_name) ?? {};
          return { ...row, ...stored, ...keptFields(row, dropped) };
        }),
        dropped: [...dropped],
      };
    }
    lastError = result.error.message || lastError;
    const missing = OPTIONAL_COLUMNS.find(
      (column) => !dropped.has(column) && lastError.includes(column)
    );
    if (!missing) break;
    dropped.add(missing);
  }
  throw new Error(lastError);
}

function keptFields(row: ScoutRow, dropped: Set<string>) {
  const extra: Partial<ScoutRow> = {};
  for (const column of OPTIONAL_COLUMNS) {
    if (!dropped.has(column)) continue;
    extra[column] = row[column] as never;
  }
  return extra;
}

export async function POST(req: NextRequest) {
  try {
    logOpenAIKeySource();
    logOpenAIScoutModel();
    logHunterKeyStatus();
    const body = await req.json().catch(() => ({}));
    const targetIndustry =
      typeof body.targetIndustry === 'string' && body.targetIndustry.trim()
        ? body.targetIndustry.trim()
        : '3PL warehouses, cosmetics & candle manufacturers, e-commerce fulfillment';
    const location =
      typeof body.location === 'string' && body.location.trim()
        ? body.location.trim()
        : 'Southern California, Valencia, Los Angeles';
    const batchSize = clampBatch(body.batchSize);
    const verifiedOnly = body.verifiedOnly !== false;
    const autoSend = body.autoSend !== false;

    if (!isServerLiveMode()) {
      const leads = generateDemoB2BBatch(targetIndustry, location).slice(0, batchSize);
      return NextResponse.json({
        mode: 'DEMO',
        ok: true,
        leads,
        logs: [
          {
            id: crypto.randomUUID(),
            room_id: ROOM_IDS['baysight-b2b'],
            agent_name: 'LEAD-SCOUT',
            level: 'info',
            message: `DEMO scout skipped live web search for ${targetIndustry} in ${location}. ${leads.length} sample pitches were queued with no recipient.`,
            created_at: new Date().toISOString(),
          },
        ],
      });
    }

    if (!getOpenAIApiKey()) {
      return NextResponse.json({ ok: false, error: 'Missing OPENAI_API_KEY.' }, { status: 500 });
    }
    const supabase = getAdminSupabase();
    if (!supabase) {
      return NextResponse.json(
        {
          ok: false,
          error:
            'Supabase admin client is unavailable. Set SUPABASE_SERVICE_ROLE_KEY so b2b_leads inserts are not blocked by RLS.',
        },
        { status: 500 }
      );
    }

    await supabase
      .from('agents')
      .update({ state: 'working', current_task: `Searching ${targetIndustry} in ${location}` })
      .eq('name', 'LEAD-SCOUT');

    const knownSelect = await supabase.from('b2b_leads').select('company_name, contact_email, website_url');
    const known =
      knownSelect.error && /website_url/.test(knownSelect.error.message || '')
        ? await supabase.from('b2b_leads').select('company_name, contact_email')
        : knownSelect;
    const excludedNames = new Set<string>();
    const excludedDomains = new Set<string>();
    for (const lead of known.data || []) {
      const row = lead as { company_name?: string | null; contact_email?: string | null; website_url?: string | null };
      if (row.company_name) excludedNames.add(normalizeName(row.company_name));
      const emailDomain = String(row.contact_email || '').split('@')[1]?.toLowerCase();
      if (emailDomain && !/gmail|yahoo|outlook|hotmail|icloud|aol/.test(emailDomain)) {
        const normalized = normalizeHunterDomain(emailDomain);
        if (normalized) excludedDomains.add(normalized);
      }
      const siteDomain = normalizeHunterDomain(row.website_url || '');
      if (siteDomain) excludedDomains.add(siteDomain);
    }
    const excluded = [
      ...[...excludedNames].map((name) => `company: ${name}`),
      ...[...excludedDomains].map((domain) => `domain: ${domain}`),
    ];

    const hunterAccepted: { company: DiscoveredCompany; found: FoundEmail }[] = [];
    if (getHunterApiKey()) {
      clearHunterRateLimit();
      try {
        const discovered = await discoverHunterCompanies(targetIndustry, location);
        if (!discovered.ok && discovered.status === 401) {
          return NextResponse.json(
            {
              ok: false,
              error: 'Hunter rejected HUNTER_API_KEY (401). The key is missing or invalid, so no companies were saved.',
            },
            { status: 401 }
          );
        }
        if (!discovered.ok && discovered.status === 403) {
          console.log(`[Stage 1 Discover] 403 fallback to web search. ${discovered.body}`);
        } else if (discovered.ok) {
          const ranked = discovered.companies
            .filter(
              (company) =>
                company.totalEmails > 0 &&
                !excludedDomains.has(company.domain) &&
                !excludedNames.has(normalizeName(company.name))
            )
            .sort(
              (a, b) =>
                Number(b.personalEmails > 0) - Number(a.personalEmails > 0) || b.totalEmails - a.totalEmails
            );
          const domainCap = batchSize + 3;
          let domainsChecked = 0;
          for (const company of ranked) {
            if (hunterAccepted.length >= batchSize || domainsChecked >= domainCap) break;
            domainsChecked += 1;
            try {
              const verified = await verifyHunterCompany(company);
              if (verified.status === 429) break;
              const found = verified.found;
              if (!found) continue;
              const website = `https://${company.domain}`;
              hunterAccepted.push({
                company: {
                  company_name: company.name,
                  website_url: website,
                  contact_page_url: '',
                  industry_summary: company.description || company.industry,
                  decision_maker_name: found.contactName,
                  found_email: found.email,
                  email_source_url: found.sourceUrl,
                },
                found,
              });
            } catch (error) {
              console.error(`[Stage 2 domain-search] ${company.domain}`, errorMessage(error, 'failed'));
            }
          }
        }
      } catch (error) {
        console.error('[Stage 1 Discover]', errorMessage(error, 'discover failed'));
      }
    }

    let chosen: { company: DiscoveredCompany; found: FoundEmail | null }[] = [...hunterAccepted];
    let checkedCompanies = hunterAccepted.length;
    if (chosen.length === 0) {
      const discoverCount = verifiedOnly ? Math.min(12, Math.max(10, batchSize + 7)) : batchSize + 4;
      let companies: DiscoveredCompany[] = [];
      try {
        const discovered = await discoverCompanies(targetIndustry, location, discoverCount, excluded);
        companies = parseCompanyJson(discovered.output_text || '');
      } catch (error) {
        throw new Error(
          `[Stage web search] ${errorMessage(error, 'Web search did not return company JSON')}`
        );
      }

      const seenHosts = new Set<string>();
      const candidates: { company: DiscoveredCompany; host: string }[] = [];
      for (const company of companies) {
        try {
          const liveUrl = await isPublicWebUrl(company.website_url);
          const host = liveUrl ? hostnameOf(liveUrl) : null;
          if (!liveUrl || !host || seenHosts.has(host) || excludedDomains.has(host)) continue;
          if (excludedNames.has(normalizeName(company.company_name))) continue;
          seenHosts.add(host);
          const contactPage = company.contact_page_url ? await isPublicWebUrl(company.contact_page_url) : null;
          candidates.push({
            company: { ...company, website_url: liveUrl, contact_page_url: contactPage || '' },
            host,
          });
        } catch (error) {
          console.error('[Stage web search]', company.company_name, errorMessage(error, 'url rejected'));
        }
      }
      checkedCompanies = candidates.length;

      const accepted: { company: DiscoveredCompany; found: FoundEmail | null }[] = [];
      const needsIndexedSearch: { company: DiscoveredCompany; host: string; index: number }[] = [];
      for (const candidate of candidates) {
        try {
          const found = await confirmCompanyEmail(
            candidate.company.found_email,
            candidate.company.email_source_url,
            candidate.host
          );
          if (found) accepted.push({ company: candidate.company, found });
          else needsIndexedSearch.push({ ...candidate, index: needsIndexedSearch.length });
        } catch (error) {
          console.error('[Stage web search]', candidate.host, errorMessage(error, 'email confirm failed'));
          needsIndexedSearch.push({ ...candidate, index: needsIndexedSearch.length });
        }
        if (verifiedOnly && accepted.length >= batchSize) break;
      }

      if (!(verifiedOnly && accepted.length >= batchSize) && needsIndexedSearch.length > 0) {
        let indexed: { domain?: string; found_email?: string; email_source_url?: string }[] = [];
        try {
          indexed = await searchIndexedEmails(
            needsIndexedSearch.map((row) => ({ company: row.company.company_name, domain: row.host }))
          );
        } catch (error) {
          console.error('[Stage web search] indexed email search failed', errorMessage(error, 'search failed'));
        }
        const stillMissing: typeof needsIndexedSearch = [];
        for (const candidate of needsIndexedSearch) {
          if (verifiedOnly && accepted.length >= batchSize) break;
          try {
            const match = indexed.find((row) => hostKey(row.domain || '') === candidate.host);
            const found = match
              ? await confirmCompanyEmail(match.found_email || '', match.email_source_url || '', candidate.host)
              : null;
            if (found) accepted.push({ company: candidate.company, found });
            else stillMissing.push(candidate);
          } catch (error) {
            console.error('[Stage web search]', candidate.host, errorMessage(error, 'indexed email failed'));
            stillMissing.push(candidate);
          }
        }
        for (const candidate of stillMissing) {
          if (verifiedOnly && accepted.length >= batchSize) break;
          if (!verifiedOnly && accepted.length >= batchSize) break;
          try {
            const homepage = await fetchPage(candidate.company.website_url);
            const finalHost = hostnameOf(homepage?.url || candidate.company.website_url) || candidate.host;
            if (excludedDomains.has(finalHost)) continue;
            const grounded = homepage
              ? { ...candidate.company, website_url: homepage.url }
              : candidate.company;
            const scraped = await findRealEmail(grounded, finalHost, homepage);
            if (scraped) accepted.push({ company: grounded, found: scraped });
            else if (!verifiedOnly && homepage) accepted.push({ company: grounded, found: null });
          } catch (error) {
            console.error('[Stage web search]', candidate.host, errorMessage(error, 'scrape failed'));
          }
        }
      }

      const verified = accepted.filter((row) => row.found);
      const unverified = verifiedOnly ? [] : accepted.filter((row) => !row.found);
      chosen = [...verified, ...unverified].slice(0, batchSize);
    }
    if (chosen.length === 0) {
      throw new Error(
        verifiedOnly
          ? `Live search checked ${checkedCompanies} companies for "${targetIndustry}" in "${location}" and none had an MX-verified public email. No leads were saved.`
          : `Live search found no new operating companies for "${targetIndustry}" in "${location}". No leads were saved.`
      );
    }

    let pitches: { email_subject?: string; email_body?: string }[] = [];
    try {
      pitches = await draftPitches(
        chosen.map((row) => ({
          company: row.company.company_name,
          website: row.company.website_url,
          summary: row.company.industry_summary,
          contact: row.found?.contactName || row.company.decision_maker_name,
          role: row.found?.contactRole || '',
        }))
      );
    } catch (error) {
      console.error('[Stage 3 pitch]', errorMessage(error, 'pitch failed'));
    }

    const rows: ScoutRow[] = chosen.map((row, index) => {
      const contactName =
        row.found?.contactName || row.company.decision_maker_name || 'Operations team';
      const pitch = pitches[index];
      const summary = row.company.industry_summary;
      return {
        company_name: row.company.company_name,
        contact_name: contactName,
        contact_role: row.found?.contactRole || (row.found ? 'Public contact' : 'Contact form'),
        contact_email: row.found?.email || '',
        industry: summary || targetIndustry,
        location,
        pain_point: summary || `Public website ${row.company.website_url} describes a ${targetIndustry} operation.`,
        email_subject: pitch?.email_subject?.trim() || `3D warehouse visibility for ${row.company.company_name}`,
        email_body: finalizeBaySightPitch(
          pitch?.email_body?.trim() ||
            fallbackPitch(row.company.company_name, row.company.website_url, summary, contactName)
        ),
        deal_type: 'monthly',
        deal_value: 349,
        stage: 'Queued',
        status: autoSend && row.found ? 'queued' : 'needs_approval',
        is_verified_contact: Boolean(row.found),
        source_url: row.found?.sourceUrl || row.company.contact_page_url || row.company.website_url,
        email_source: row.found?.emailSource || null,
        website_url: row.company.website_url,
        contact_page_url: row.company.contact_page_url,
      };
    });

    const saved = await insertScoutRows(supabase, rows);
    const verifiedCount = rows.filter((row) => row.is_verified_contact).length;
    const autoQueued = autoSend
      ? await queueVerifiedLeads(supabase, saved.leads)
      : { sent: [], queued: [], logs: [] };
    if (autoQueued.queued.length > 0) {
      const queuedIds = new Set(autoQueued.queued.map((row) => row.id));
      for (const lead of saved.leads) {
        if (!lead.id || !queuedIds.has(lead.id)) continue;
        if (lead.is_verified_contact === true) lead.status = 'queued';
      }
    }
    const columnWarning = saved.dropped.length
      ? `Saved the scout, but b2b_leads is missing ${saved.dropped.join(', ')}. Verified send and source links persist after you run: ALTER TABLE public.b2b_leads ADD COLUMN IF NOT EXISTS is_verified_contact BOOLEAN NOT NULL DEFAULT false, ADD COLUMN IF NOT EXISTS source_url TEXT, ADD COLUMN IF NOT EXISTS email_source TEXT, ADD COLUMN IF NOT EXISTS website_url TEXT, ADD COLUMN IF NOT EXISTS contact_page_url TEXT;`
      : undefined;

    const { data: logs } = await supabase
      .from('activity_logs')
      .insert([
        {
          id: crypto.randomUUID(),
          room_id: ROOM_IDS['baysight-b2b'],
          agent_name: 'LEAD-SCOUT',
          level: 'info',
          message: `${hunterAccepted.length > 0 ? 'Hunter Discover' : 'Web search'} saved ${saved.leads.length} ${targetIndustry} companies in ${location}. ${verifiedCount} had a public email that passed MX.`,
        },
        {
          id: crypto.randomUUID(),
          room_id: ROOM_IDS['baysight-b2b'],
          agent_name: 'PITCH-BOT',
          level: verifiedCount > 0 ? 'success' : 'warn',
          message: rows
            .map((row) =>
              row.is_verified_contact
                ? `${row.company_name}: verified via ${row.email_source} (${row.source_url})`
                : `${row.company_name}: no public email; contact page ${row.source_url}`
            )
            .join(' | '),
        },
      ])
      .select();

    await supabase
      .from('agents')
      .update({
        state: 'awaiting_approval',
        current_task:
          autoQueued.queued.length > 0
            ? `${autoQueued.queued.length} verified BaySight pitches queued for drip send`
            : `${saved.leads.length} scouted BaySight pitches awaiting sign-off`,
      })
      .eq('name', 'PITCH-BOT');
    await supabase
      .from('agents')
      .update({ state: 'idle', current_task: `Completed live recon on ${targetIndustry}` })
      .eq('name', 'LEAD-SCOUT');

    return NextResponse.json({
      mode: 'LIVE',
      ok: true,
      leads: saved.leads,
      sent: autoQueued.sent,
      queued: autoQueued.queued,
      logs: [...(logs || []), ...autoQueued.logs.filter(Boolean)],
      warning: columnWarning,
    });
  } catch (error) {
    const message = errorMessage(error, 'Failed to scout B2B leads');
    const errorText = /b2b_leads_status_check|check constraint/i.test(message)
      ? `${message} Run: ${B2B_STATUS_MIGRATION}`
      : message;
    return NextResponse.json({ ok: false, error: errorText }, { status: 500 });
  }
}
