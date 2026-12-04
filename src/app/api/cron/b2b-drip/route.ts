import { NextResponse } from 'next/server';
import { Resend } from 'resend';
import {
  B2B_STATUS_MIGRATION,
  baySightFromAddress,
  b2bDailySendCap,
  countB2BSendsToday,
  loadSentHistory,
  recipientDomain,
  wasAlreadySent,
} from '@/lib/b2b-dispatch';
import { formatErrorMessage } from '@/lib/errors';
import { hasValidMx } from '@/lib/mx';
import { getAdminSupabase, hasResendEnv } from '@/lib/supabase';
import { ROOM_IDS } from '@/types/ultron';

export const maxDuration = 60;

interface QueuedLeadRow {
  id: string;
  contact_email?: string | null;
  email_subject?: string | null;
  email_body?: string | null;
  company_name?: string | null;
  is_verified_contact?: boolean | null;
  status?: string | null;
  created_at?: string | null;
}

function authorized(request: Request): boolean {
  if (request.headers.get('x-ultron-operator') === '1') return true;
  const secret = process.env.CRON_SECRET?.trim();
  const header = request.headers.get('authorization');
  if (secret && header === `Bearer ${secret}`) return true;
  const agent = (request.headers.get('user-agent') || '').toLowerCase();
  return !secret && agent.includes('vercel-cron');
}

async function logDrip(
  supabase: NonNullable<ReturnType<typeof getAdminSupabase>>,
  level: 'success' | 'error' | 'warn' | 'info',
  message: string
) {
  const clean = formatErrorMessage(message, 'Resend');
  await supabase.from('activity_logs').insert({
    id: crypto.randomUUID(),
    room_id: ROOM_IDS['baysight-b2b'],
    agent_name: 'DISPATCH-01',
    level,
    message: clean,
  });
  return clean;
}

export async function GET(request: Request) {
  if (!authorized(request)) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  const supabase = getAdminSupabase();
  if (!supabase) {
    return NextResponse.json(
      { ok: false, error: 'Supabase admin client is unavailable.' },
      { status: 500 }
    );
  }

  const sentToday = await countB2BSendsToday(supabase);
  const cap = b2bDailySendCap();
  if (sentToday >= cap) {
    return NextResponse.json({
      ok: true,
      skipped: 'daily_cap_reached',
      sent: 0,
      message: `[B2B-DRIP] Daily send cap reached (${cap}). No email was sent.`,
    });
  }

  const { data, error } = await supabase
    .from('b2b_leads')
    .select('id, contact_email, email_subject, email_body, company_name, is_verified_contact, status, created_at')
    .eq('is_verified_contact', true)
    .in('status', ['queued', 'needs_approval'])
    .order('created_at', { ascending: true })
    .limit(25);

  if (error) {
    const message = /check constraint|status/i.test(error.message || '')
      ? `b2b_leads cannot store drip statuses. Run: ${B2B_STATUS_MIGRATION}`
      : error.message || 'Could not read the drip queue';
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }

  const history = await loadSentHistory(supabase);
  const rows = (data || []) as QueuedLeadRow[];
  let lead: QueuedLeadRow | null = null;

  for (const row of rows) {
    if (row.is_verified_contact !== true) continue;
    const email = row.contact_email?.trim() || '';
    if (!email || wasAlreadySent(email, history)) {
      await supabase
        .from('b2b_leads')
        .update({ status: 'failed' })
        .eq('id', row.id)
        .in('status', ['queued', 'needs_approval']);
      await logDrip(
        supabase,
        'warn',
        `[B2B-DRIP] Skipped ${email || row.company_name || row.id}: email or domain was already sent.`
      );
      continue;
    }
    lead = row;
    break;
  }

  if (!lead) {
    return NextResponse.json({
      ok: true,
      skipped: 'queue_empty',
      message: '[B2B-DRIP] No verified leads are waiting to send.',
    });
  }

  const email = lead.contact_email?.trim() || '';
  const company = lead.company_name?.trim() || 'Prospect';
  const domain = recipientDomain(email);

  const priorStatus = lead.status === 'needs_approval' ? 'needs_approval' : 'queued';
  let { data: claimed, error: claimError } = await supabase
    .from('b2b_leads')
    .update({ status: 'sending' })
    .eq('id', lead.id)
    .eq('status', priorStatus)
    .select()
    .maybeSingle();

  if (claimError && /check constraint|status/i.test(claimError.message || '')) {
    const fallback = await supabase
      .from('b2b_leads')
      .update({ status: 'approved', stage: 'Contacted' })
      .eq('id', lead.id)
      .eq('status', priorStatus)
      .select()
      .maybeSingle();
    claimed = fallback.data;
    claimError = fallback.error;
  }

  if (claimError || !claimed) {
    const message = claimError?.message
      ? `[B2B-DRIP] Could not claim ${email} (${company}): ${claimError.message}`
      : '[B2B-DRIP] Lead was already claimed.';
    if (claimError) await logDrip(supabase, 'error', message);
    return NextResponse.json({ ok: false, skipped: 'already_claimed', message });
  }

  if (!domain) {
    await supabase.from('b2b_leads').update({ status: 'failed' }).eq('id', lead.id).in('status', ['sending', 'approved']);
    const message = await logDrip(supabase, 'error', `[B2B-DRIP] ${company} has no usable email domain.`);
    return NextResponse.json({ ok: false, status: 'failed', error: message });
  }

  const mx = await hasValidMx(domain);
  if (!mx.ok) {
    await supabase.from('b2b_leads').update({ status: 'failed' }).eq('id', lead.id).in('status', ['sending', 'approved']);
    const reason =
      mx.error === 'No MX records'
        ? `${domain} has no valid mail server (MX record)`
        : `could not verify MX records for ${domain}`;
    const message = await logDrip(supabase, 'error', `[B2B-DRIP] Failed ${email} (${company}): ${reason}.`);
    return NextResponse.json({ ok: false, status: 'failed', error: message });
  }

  if (!hasResendEnv()) {
    await supabase.from('b2b_leads').update({ status: 'failed' }).eq('id', lead.id).in('status', ['sending', 'approved']);
    const message = await logDrip(
      supabase,
      'error',
      `[B2B-DRIP] Failed ${email} (${company}): RESEND_API_KEY is not configured.`
    );
    return NextResponse.json({ ok: false, status: 'failed', error: message });
  }

  const resend = new Resend(process.env.RESEND_API_KEY);
  const { data: sendData, error: resendError } = await resend.emails.send({
    from: baySightFromAddress(),
    to: [email],
    subject: lead.email_subject?.trim() || `3D warehouse visibility for ${company}`,
    text: lead.email_body?.trim() || '',
  });

  if (resendError) {
    await supabase.from('b2b_leads').update({ status: 'failed' }).eq('id', lead.id).in('status', ['sending', 'approved']);
    const message = await logDrip(
      supabase,
      'error',
      `[B2B-DRIP] Resend failed for ${email} (${company}): ${resendError.message}`
    );
    return NextResponse.json({ ok: false, status: 'failed', error: message });
  }

  const sentAt = new Date().toISOString();
  const marked = await supabase
    .from('b2b_leads')
    .update({ status: 'sent', sent_at: sentAt, stage: 'Contacted' })
    .eq('id', lead.id)
    .in('status', ['sending', 'approved'])
    .select('id')
    .maybeSingle();

  if (marked.error || !marked.data) {
    const fallback = await supabase
      .from('b2b_leads')
      .update({ status: 'approved', stage: 'Contacted' })
      .eq('id', lead.id)
      .in('status', ['sending', 'approved']);
    if (fallback.error) {
      const detail = /sent_at|check constraint|status/i.test(marked.error?.message || fallback.error.message || '')
        ? `${marked.error?.message || fallback.error.message}. Run: ${B2B_STATUS_MIGRATION}`
        : marked.error?.message || fallback.error.message;
      const message = await logDrip(
        supabase,
        'error',
        `[B2B-DRIP] Resend accepted ${email} (${company}) but the lead row was not marked sent. ${detail}`
      );
      return NextResponse.json({ ok: false, status: 'sending', error: message, resendId: sendData?.id || null }, { status: 500 });
    }
  }

  const message = `[B2B-DRIP] Sent 1 email to ${email} (${company})`;
  console.log(message);
  await logDrip(supabase, 'success', message);

  return NextResponse.json({
    ok: true,
    sent: 1,
    email,
    company,
    message,
    resendId: sendData?.id || null,
    sentAt,
  });
}

export async function POST(request: Request) {
  return GET(request);
}
