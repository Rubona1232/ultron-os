import { NextRequest, NextResponse } from 'next/server';
import {
  BAYSIGHT_URL,
  finalizeBaySightPitch,
  isEmailShape,
  PITCH_SIGNOFF,
  type RealLeadInput,
} from '@/lib/b2b';
import {
  getOpenAIApiKey,
  getOpenAIClient,
  getOpenAIScoutModel,
  logOpenAIKeySource,
  logOpenAIScoutModel,
} from '@/lib/openai';
import { getAdminSupabase, isServerLiveMode } from '@/lib/supabase';
import { ROOM_IDS } from '@/types/ultron';

interface PitchDraft {
  email_subject?: string;
  email_body?: string;
  pain_point?: string;
  industry?: string;
  location?: string;
  contact_role?: string;
  deal_type?: string;
  deal_value?: number;
}

function errorMessage(error: unknown, fallback: string) {
  if (error instanceof Error && error.message.trim()) return error.message;
  return fallback;
}

function extractJson(raw: string) {
  const stripped = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  const start = stripped.indexOf('{');
  const end = stripped.lastIndexOf('}');
  if (start === -1 || end <= start) return '{"pitches":[]}';
  return stripped.slice(start, end + 1);
}

function readLeads(body: unknown): RealLeadInput[] | string {
  const rows = body && typeof body === 'object' ? (body as { leads?: unknown }).leads : null;
  if (!Array.isArray(rows) || rows.length === 0) {
    return 'Add at least one real lead with company, contact, and verified email.';
  }
  if (rows.length > 20) return 'Paste at most 20 real leads at a time.';

  const leads: RealLeadInput[] = [];
  for (let index = 0; index < rows.length; index += 1) {
    const row = rows[index];
    if (!row || typeof row !== 'object') return `Lead ${index + 1} is empty.`;
    const record = row as Record<string, unknown>;
    const companyName = typeof record.companyName === 'string' ? record.companyName.trim() : '';
    const contactName = typeof record.contactName === 'string' ? record.contactName.trim() : '';
    const email = typeof record.email === 'string' ? record.email.trim() : '';
    const notes = typeof record.notes === 'string' ? record.notes.trim() : '';
    if (!companyName || !contactName || !isEmailShape(email)) {
      return `Lead ${index + 1} needs a company, contact name, and valid verified email.`;
    }
    leads.push({ companyName, contactName, email, notes });
  }
  return leads;
}

function demoPitch(lead: RealLeadInput) {
  const note = lead.notes || 'their warehouse';
  return {
    id: crypto.randomUUID(),
    company_name: lead.companyName,
    contact_name: lead.contactName,
    contact_role: 'Verified contact',
    contact_email: lead.email,
    industry: lead.notes || 'Operator-provided lead',
    location: 'Operator-provided',
    pain_point: lead.notes || 'Warehouse visibility pain supplied with this verified contact.',
    email_subject: `3D warehouse visibility for ${lead.companyName}`,
    email_body: finalizeBaySightPitch(
      `Hi ${lead.contactName.split(' ')[0]},\n\nI wanted to reach you at ${lead.companyName} about ${note}. BaySight maps the exact racks and storage rooms in 3D so a team can find any pallet, SKU, or BOM without moving a box.\n\nOpen to a 5-minute live walkthrough?`
    ),
    deal_type: 'monthly' as const,
    deal_value: 349,
    stage: 'Queued' as const,
    status: 'needs_approval' as const,
    is_verified_contact: true,
    created_at: new Date().toISOString(),
  };
}

export async function POST(req: NextRequest) {
  try {
    logOpenAIScoutModel();
    const body = await req.json().catch(() => ({}));
    const parsed = readLeads(body);
    if (typeof parsed === 'string') {
      return NextResponse.json({ ok: false, error: parsed }, { status: 400 });
    }
    const leads = parsed;

    if (!isServerLiveMode()) {
      const saved = leads.map(demoPitch);
      return NextResponse.json({
        mode: 'DEMO',
        ok: true,
        leads: saved,
        logs: [
          {
            id: crypto.randomUUID(),
            room_id: ROOM_IDS['baysight-b2b'],
            agent_name: 'PITCH-BOT',
            level: 'success',
            message: `Drafted ${saved.length} verified BaySight pitch${saved.length === 1 ? '' : 'es'} for operator-supplied contacts.`,
            created_at: new Date().toISOString(),
          },
        ],
      });
    }

    logOpenAIKeySource();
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

    const columnProbe = await supabase.from('b2b_leads').select('is_verified_contact').limit(1);
    if (columnProbe.error && /is_verified_contact/.test(columnProbe.error.message || '')) {
      return NextResponse.json(
        {
          ok: false,
          error:
            'b2b_leads is missing is_verified_contact, so this verified lead was not saved. In the Supabase SQL editor run: ALTER TABLE public.b2b_leads ADD COLUMN IF NOT EXISTS is_verified_contact BOOLEAN NOT NULL DEFAULT false;',
        },
        { status: 500 }
      );
    }

    const roster = leads
      .map(
        (lead, index) =>
          `${index + 1}. Company: ${lead.companyName}\nContact: ${lead.contactName}\nNotes / industry: ${lead.notes || 'not provided'}`
      )
      .join('\n\n');

    const prompt = `You write personalized BaySight cold emails. BaySight is "3D Warehouse Visibility Without Moving a Single Box": a custom-mapped 3D warehouse and storage-room label/BOM tracker with chaotic-slotting search, live Google Sheets / CSV / ERP sync, and isolated company logins. Pricing is $199-$499/mo or a $2,500-$5,000 one-time custom build. Offer a 5-minute live demo.

Use ONLY the company, contact, and notes the operator supplied. Do not invent an email address, a different company, or a different contact. Do not include any email address in the body.

Every email_body MUST include the exact URL ${BAYSIGHT_URL}.
Every email_body MUST end with this exact sign-off line: ${PITCH_SIGNOFF}

Return JSON: {"pitches":[{"email_subject":"","email_body":"","pain_point":"","industry":"","location":"","contact_role":"","deal_type":"monthly","deal_value":349}]}
The pitches array MUST have exactly one object per lead, in the same order.
email_body is 90-140 words. deal_type is "monthly" or "one_time". deal_value is 199-499 for monthly and 2500-5000 for one_time.

Write one pitch per lead, in order:

${roster}`;
    const model = getOpenAIScoutModel();
    const base = { model, input: prompt };
    let response;
    try {
      response = await getOpenAIClient().responses.create({
        ...base,
        text: { format: { type: 'json_object' } },
      });
    } catch (error) {
      const message = errorMessage(error, '');
      if (!/json|format|response_format|text\.format/i.test(message)) throw error;
      response = await getOpenAIClient().responses.create(base);
    }

    const raw = extractJson(response.output_text || '{"pitches":[]}');
    let pitches: PitchDraft[] = [];
    try {
      const parsedJson = JSON.parse(raw) as { pitches?: PitchDraft[] };
      pitches = Array.isArray(parsedJson.pitches) ? parsedJson.pitches : [];
    } catch (error) {
      throw new Error(`OpenAI returned invalid JSON: ${errorMessage(error, 'JSON.parse failed')}`);
    }
    if (pitches.length < leads.length) {
      throw new Error('OpenAI did not return a pitch for every real lead. Nothing was saved.');
    }

    const rows = leads.map((lead, index) => {
      const pitch = pitches[index] || {};
      const dealType = pitch.deal_type === 'one_time' ? 'one_time' : 'monthly';
      const parsedValue = Number(pitch.deal_value);
      const dealValue =
        Number.isFinite(parsedValue) && parsedValue > 0
          ? parsedValue
          : dealType === 'one_time'
            ? 3800
            : 349;
      const firstName = lead.contactName.split(/\s+/)[0] || lead.contactName;
      return {
        company_name: lead.companyName,
        contact_name: lead.contactName,
        contact_role: pitch.contact_role?.trim() || 'Verified contact',
        contact_email: lead.email,
        industry: lead.notes || pitch.industry?.trim() || 'Operator-provided lead',
        location: pitch.location?.trim() || 'Operator-provided',
        pain_point:
          pitch.pain_point?.trim() ||
          lead.notes ||
          'Warehouse visibility pain supplied with this verified contact.',
        email_subject:
          pitch.email_subject?.trim() || `3D warehouse visibility for ${lead.companyName}`,
        email_body: finalizeBaySightPitch(
          pitch.email_body?.trim() ||
            `Hi ${firstName},\n\nI wanted to show ${lead.companyName} how BaySight finds any pallet or BOM in a 3D map of the warehouse without moving a box.`
        ),
        deal_type: dealType,
        deal_value: dealValue,
        stage: 'Queued' as const,
        status: 'needs_approval' as const,
        is_verified_contact: true,
      };
    });

    const { data: savedLeads, error: insertError } = await supabase
      .from('b2b_leads')
      .insert(rows)
      .select('*');

    if (insertError) {
      const missingFlag = /is_verified_contact/.test(insertError.message || '');
      throw new Error(
        missingFlag
          ? 'b2b_leads is missing is_verified_contact, so this verified lead was not saved. Run: ALTER TABLE public.b2b_leads ADD COLUMN IF NOT EXISTS is_verified_contact BOOLEAN NOT NULL DEFAULT false;'
          : insertError.message || 'b2b_leads insert failed'
      );
    }
    if (!savedLeads || savedLeads.length === 0) {
      throw new Error('b2b_leads insert returned no rows.');
    }

    const names = savedLeads
      .map((lead) => `${lead.contact_name} @ ${lead.company_name} <${lead.contact_email}>`)
      .join('; ');
    const { data: logs } = await supabase
      .from('activity_logs')
      .insert({
        room_id: ROOM_IDS['baysight-b2b'],
        agent_name: 'PITCH-BOT',
        level: 'success',
        message: `Drafted ${savedLeads.length} verified BaySight pitch${savedLeads.length === 1 ? '' : 'es'} for ${names}.`,
      })
      .select();

    await supabase
      .from('agents')
      .update({
        state: 'awaiting_approval',
        current_task: `${savedLeads.length} verified BaySight pitches awaiting sign-off`,
      })
      .eq('name', 'PITCH-BOT');

    return NextResponse.json({
      mode: 'LIVE',
      ok: true,
      leads: savedLeads,
      logs: logs || [],
    });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: errorMessage(error, 'Failed to draft a pitch for the real lead.') },
      { status: 500 }
    );
  }
}
