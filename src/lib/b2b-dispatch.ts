import { Resend } from 'resend';
import { formatErrorMessage } from '@/lib/errors';
import { isEmailShape } from '@/lib/b2b';
import { hasValidMx } from '@/lib/mx';
import { getAdminSupabase, hasResendEnv } from '@/lib/supabase';
import { ROOM_IDS } from '@/types/ultron';

const DEFAULT_CAP = 25;
const MAX_CAP = 95;
const FREE_MAIL =
  /^(gmail|googlemail|yahoo|outlook|hotmail|live|msn|icloud|me|aol|proton|protonmail|pm|gmx)\./i;

export const B2B_STATUS_MIGRATION =
  'ALTER TABLE public.b2b_leads DROP CONSTRAINT IF EXISTS b2b_leads_status_check; ALTER TABLE public.b2b_leads ADD CONSTRAINT b2b_leads_status_check CHECK (status IN (\'needs_approval\', \'approved\', \'rejected\', \'queued\', \'sending\', \'sent\', \'failed\')); ALTER TABLE public.b2b_leads ADD COLUMN IF NOT EXISTS sent_at TIMESTAMPTZ;';

export function b2bDailySendCap(): number {
  const parsed = Number(process.env.B2B_DAILY_SEND_CAP);
  if (!Number.isFinite(parsed)) return DEFAULT_CAP;
  return Math.max(0, Math.min(MAX_CAP, Math.round(parsed)));
}

export function baySightFromAddress(): string {
  return process.env.RESEND_FROM_EMAIL?.trim() || 'Ruben from BaySight <ruben@bay-sight.com>';
}

export function recipientDomain(email: string): string | null {
  const domain = email.split('@')[1]?.trim().toLowerCase().replace(/\.$/, '') || '';
  if (!domain || domain.includes('@') || domain === 'localhost' || !domain.includes('.')) return null;
  return domain;
}

function startOfUtcDay(): string {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())).toISOString();
}

type AdminClient = NonNullable<ReturnType<typeof getAdminSupabase>>;

export interface SentHistory {
  emails: Set<string>;
  domains: Set<string>;
}

function rememberSent(history: SentHistory, email: string) {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return;
  history.emails.add(normalized);
  const domain = recipientDomain(normalized);
  if (domain && !FREE_MAIL.test(domain)) history.domains.add(domain);
}

export function wasAlreadySent(email: string, history: SentHistory): boolean {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return false;
  if (history.emails.has(normalized)) return true;
  const domain = recipientDomain(normalized);
  if (!domain || FREE_MAIL.test(domain)) return false;
  return history.domains.has(domain);
}

export async function loadSentHistory(supabase: AdminClient): Promise<SentHistory> {
  const history: SentHistory = { emails: new Set(), domains: new Set() };
  const { data, error } = await supabase.from('b2b_leads').select('contact_email, status, stage');
  if (error || !Array.isArray(data)) return history;
  for (const row of data) {
    const record = row as { contact_email?: string | null; status?: string | null; stage?: string | null };
    const sent =
      record.status === 'sent' ||
      (record.status === 'approved' && record.stage && record.stage !== 'Queued');
    if (sent && record.contact_email) rememberSent(history, record.contact_email);
  }
  return history;
}

export async function countB2BSendsToday(supabase: AdminClient): Promise<number> {
  const since = startOfUtcDay();
  const withSentAt = await supabase
    .from('b2b_leads')
    .select('id', { count: 'exact', head: true })
    .eq('status', 'sent')
    .gte('sent_at', since);
  if (!withSentAt.error) return withSentAt.count ?? 0;

  const byCreated = await supabase
    .from('b2b_leads')
    .select('id', { count: 'exact', head: true })
    .eq('status', 'sent')
    .gte('created_at', since);
  if (!byCreated.error) return byCreated.count ?? 0;
  return 0;
}

export interface DispatchLeadInput {
  leadId: string;
  email: string;
  subject: string;
  body: string;
  companyName: string;
  contactName: string;
  isVerified: boolean;
  enforceCap: boolean;
  auto: boolean;
  history?: SentHistory;
  sentToday?: number;
}

export interface DispatchLeadResult {
  ok: boolean;
  httpStatus: number;
  error?: string;
  skipped?: 'unverified' | 'mx' | 'duplicate' | 'cap' | 'missing';
  resendId?: string | null;
  lead?: unknown;
  log?: unknown;
  sentAt?: string;
}

async function writeActivity(
  supabase: AdminClient,
  level: 'success' | 'error' | 'warn' | 'info',
  message: string
) {
  const { data } = await supabase
    .from('activity_logs')
    .insert({
      id: crypto.randomUUID(),
      room_id: ROOM_IDS['baysight-b2b'],
      agent_name: 'DISPATCH-01',
      level,
      message: formatErrorMessage(message, 'BaySight'),
    })
    .select()
    .single();
  return data;
}

async function markLeadSent(
  supabase: AdminClient,
  input: DispatchLeadInput,
  sentAt: string
) {
  const base = {
    email_subject: input.subject,
    email_body: input.body,
    contact_email: input.email,
    stage: 'Contacted',
  };
  const withSent = await supabase
    .from('b2b_leads')
    .update({ ...base, status: 'sent', sent_at: sentAt })
    .eq('id', input.leadId)
    .select()
    .single();
  if (!withSent.error) return withSent;

  const sentOnly = await supabase
    .from('b2b_leads')
    .update({ ...base, status: 'sent' })
    .eq('id', input.leadId)
    .select()
    .single();
  if (!sentOnly.error) return sentOnly;

  const message = sentOnly.error?.message || withSent.error?.message || 'b2b_leads update failed';
  if (/check constraint|sent_at|status/i.test(message)) {
    throw new Error(
      `BaySight email was handed to Resend, but b2b_leads rejected status "sent". Run: ${B2B_STATUS_MIGRATION}`
    );
  }
  throw new Error(message);
}

export async function dispatchVerifiedLead(
  supabase: AdminClient,
  input: DispatchLeadInput
): Promise<DispatchLeadResult> {
  const email = input.email.trim();
  const domain = recipientDomain(email);
  if (!input.isVerified || !isEmailShape(email) || !domain) {
    const error = !email
      ? 'Blocked: missing real email. Enter a verified contact before sending.'
      : 'Blocked: this pitch is an unverified sample. Unverified and contact-form-only leads are never auto-sent.';
    const log = await writeActivity(supabase, 'error', error);
    return { ok: false, httpStatus: 400, error, skipped: 'unverified', log };
  }

  if (input.history && wasAlreadySent(email, input.history)) {
    const error = `Blocked: ${email} or its domain was already sent a BaySight email.`;
    const log = await writeActivity(supabase, 'warn', error);
    return { ok: false, httpStatus: 409, error, skipped: 'duplicate', log };
  }

  if (input.enforceCap) {
    const sentToday = input.sentToday ?? (await countB2BSendsToday(supabase));
    const cap = b2bDailySendCap();
    if (sentToday >= cap) {
      const error = `[B2B-AUTO] Daily send cap reached (${cap}). ${email} stayed in the approval queue.`;
      const log = await writeActivity(supabase, 'warn', error);
      return { ok: false, httpStatus: 429, error, skipped: 'cap', log };
    }
  }

  const mx = await hasValidMx(domain);
  if (!mx.ok) {
    const error =
      mx.error === 'No MX records'
        ? `Blocked: ${domain} has no valid mail server (MX record)`
        : `Blocked: could not verify MX records for ${domain}, so the email was not sent.`;
    const log = await writeActivity(supabase, 'error', error);
    return { ok: false, httpStatus: 400, error, skipped: 'mx', log };
  }

  let resendId: string | null = null;
  if (hasResendEnv()) {
    const resend = new Resend(process.env.RESEND_API_KEY);
    const { data: sendData, error: resendError } = await resend.emails.send({
      from: baySightFromAddress(),
      to: [email],
      subject: input.subject,
      text: input.body,
    });
    if (resendError) {
      const error = `Resend error: ${resendError.message}`;
      const log = await writeActivity(
        supabase,
        'error',
        `Resend API error for ${input.companyName}: ${resendError.message}`
      );
      return { ok: false, httpStatus: 502, error, log };
    }
    resendId = sendData?.id || null;
  }

  const sentAt = new Date().toISOString();
  const updated = await markLeadSent(supabase, { ...input, email }, sentAt);
  if (input.history) rememberSent(input.history, email);

  await supabase
    .from('agents')
    .update({
      state: 'working',
      current_task: `Dispatched BaySight outreach to ${input.companyName}`,
    })
    .eq('name', 'DISPATCH-01');

  const message = input.auto
    ? `[B2B-AUTO] Approved & sent to ${email} (${input.companyName})`
    : hasResendEnv()
      ? `Delivered BaySight outreach via Resend [${resendId || 'ok'}] to ${input.contactName} @ ${input.companyName}.`
      : `Approved & queued BaySight outreach for ${input.companyName} (add RESEND_API_KEY for live SMTP relay).`;
  const log = await writeActivity(supabase, 'success', message);
  if (input.auto) console.log(message);

  return {
    ok: true,
    httpStatus: 200,
    resendId,
    lead: updated.data,
    log,
    sentAt,
  };
}

export interface QueuedLead {
  id: string;
  email: string;
  company: string;
}

/**
 * Auto-approve path. Verified, MX-checked leads are stored as `queued` for the
 * 2-minute drip. This function never calls Resend. Unverified rows are skipped.
 */
export async function queueVerifiedLeads(
  supabase: AdminClient,
  leads: {
    id?: string;
    contact_email?: string;
    company_name?: string;
    is_verified_contact?: boolean;
    status?: string;
  }[]
) {
  const queued: QueuedLead[] = [];
  const logs: unknown[] = [];

  for (const lead of leads) {
    if (lead.is_verified_contact !== true) continue;
    if (!lead.id || !lead.contact_email?.trim()) continue;
    if (lead.status === 'sent' || lead.status === 'failed' || lead.status === 'rejected') continue;

    if (lead.status !== 'queued') {
      const { error } = await supabase
        .from('b2b_leads')
        .update({ status: 'queued' })
        .eq('id', lead.id)
        .eq('is_verified_contact', true)
        .neq('status', 'sent');
      if (error) {
        if (/check constraint|status/i.test(error.message || '')) {
          throw new Error(`b2b_leads rejected status "queued". Run: ${B2B_STATUS_MIGRATION}`);
        }
        throw new Error(error.message || 'Could not queue verified lead');
      }
    }

    queued.push({
      id: lead.id,
      email: lead.contact_email.trim(),
      company: lead.company_name || 'Prospect',
    });
  }

  if (queued.length > 0) {
    const message = `[B2B-AUTO] Queued ${queued.length} verified lead${queued.length === 1 ? '' : 's'}. The next one sends within a minute, then 1 email every minute.`;
    console.log(message);
    logs.push(await writeActivity(supabase, 'info', message));
  }

  return { sent: [] as QueuedLead[], queued, logs };
}

/** Kept name for the autopilot. Queues verified leads and does not send the batch. */
export async function autoSendVerifiedLeads(
  supabase: AdminClient,
  leads: Parameters<typeof queueVerifiedLeads>[1]
) {
  return queueVerifiedLeads(supabase, leads);
}
