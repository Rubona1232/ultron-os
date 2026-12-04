import { NextRequest, NextResponse } from 'next/server';
import { Resend } from 'resend';
import { isEmailShape } from '@/lib/b2b';
import { hasValidMx } from '@/lib/mx';
import {
  getAdminSupabase,
  hasResendEnv,
  isServerLiveMode,
} from '@/lib/supabase';
import { ROOM_IDS } from '@/types/ultron';

function mxBlockMessage(domain: string) {
  return `Blocked: ${domain} has no valid mail server (MX record)`;
}

function recipientDomain(email: string): string | null {
  const domain = email.split('@')[1]?.trim().toLowerCase().replace(/\.$/, '') || '';
  if (!domain || domain.includes('@') || domain === 'localhost') return null;
  return domain;
}

type MxLookup = 'ok' | 'none' | 'lookup_failed';

async function lookupMailServer(domain: string): Promise<MxLookup> {
  const result = await hasValidMx(domain);
  if (result.ok) return 'ok';
  if (result.error === 'No MX records') return 'none';
  return 'lookup_failed';
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const { leadId, emailSubject, emailBody, contactEmail, companyName, isVerifiedContact } =
      body as {
        leadId?: string;
        emailSubject?: string;
        emailBody?: string;
        contactEmail?: string;
        companyName?: string;
        isVerifiedContact?: boolean;
      };

    if (!leadId) {
      return NextResponse.json(
        { ok: false, error: 'Missing leadId' },
        { status: 400 }
      );
    }

    // DEMO MODE: still refuse blank or unverified recipients, then simulate dispatch.
    if (!isServerLiveMode()) {
      const finalEmail = contactEmail?.trim() || '';
      const domain = recipientDomain(finalEmail);
      if (!isVerifiedContact || !isEmailShape(finalEmail) || !domain) {
        const error = !finalEmail
          ? 'Blocked: missing real email. Enter a verified contact before sending.'
          : 'Blocked: this pitch is an unverified sample. Enter a verified contact before sending.';
        return NextResponse.json(
          {
            ok: false,
            error,
            log: {
              id: crypto.randomUUID(),
              room_id: ROOM_IDS['baysight-b2b'],
              agent_name: 'DISPATCH-01',
              level: 'error',
              message: error,
              created_at: new Date().toISOString(),
            },
          },
          { status: 400 }
        );
      }
      const mxLookup = await lookupMailServer(domain);
      if (mxLookup !== 'ok') {
        const error =
          mxLookup === 'none'
            ? mxBlockMessage(domain)
            : `Blocked: could not verify MX records for ${domain}, so the email was not sent.`;
        return NextResponse.json(
          {
            ok: false,
            error,
            log: {
              id: crypto.randomUUID(),
              room_id: ROOM_IDS['baysight-b2b'],
              agent_name: 'DISPATCH-01',
              level: 'error',
              message: error,
              created_at: new Date().toISOString(),
            },
          },
          { status: 400 }
        );
      }
      const targetCompany = companyName || 'Prospect';
      return NextResponse.json({
        mode: 'DEMO',
        ok: true,
        leadId,
        stage: 'Contacted',
        status: 'approved',
        resendId: `re_demo_${Date.now()}`,
        log: {
          id: crypto.randomUUID(),
          room_id: ROOM_IDS['baysight-b2b'],
          agent_name: 'DISPATCH-01',
          level: 'success',
          message: `Sent approved BaySight 3D demo outreach to ${targetCompany} (${finalEmail}) -> Stage: Contacted.`,
          created_at: new Date().toISOString(),
        },
      });
    }

    // LIVE MODE: load lead from Supabase, send via Resend (if configured), update stage
    const supabase = getAdminSupabase();
    if (!supabase) {
      return NextResponse.json(
        {
          ok: false,
          error:
            'Supabase admin client is unavailable. Set SUPABASE_SERVICE_ROLE_KEY so b2b_leads reads are not blocked by RLS.',
        },
        { status: 500 }
      );
    }
    const { data: lead, error: fetchError } = await supabase
      .from('b2b_leads')
      .select('*')
      .eq('id', leadId)
      .single();

    if (fetchError || !lead) {
      return NextResponse.json(
        { ok: false, error: 'Lead not found in Supabase' },
        { status: 404 }
      );
    }

    const finalSubject = emailSubject?.trim() || lead.email_subject;
    const finalBody = emailBody?.trim() || lead.email_body;
    const finalEmail = (contactEmail?.trim() || lead.contact_email || '').trim();
    const verified = lead.is_verified_contact === true;
    const domain = recipientDomain(finalEmail);

    if (!verified || !isEmailShape(finalEmail) || !domain) {
      const error = !finalEmail
        ? 'Blocked: missing real email. Enter a verified contact before sending.'
        : 'Blocked: this pitch is an unverified sample. Enter a verified contact before sending.';
      const { data: log } = await supabase
        .from('activity_logs')
        .insert({
          room_id: ROOM_IDS['baysight-b2b'],
          agent_name: 'DISPATCH-01',
          level: 'error',
          message: error,
        })
        .select()
        .single();
      return NextResponse.json({ ok: false, error, log }, { status: 400 });
    }

    const mxLookup = await lookupMailServer(domain);
    if (mxLookup !== 'ok') {
      const error =
        mxLookup === 'none'
          ? mxBlockMessage(domain)
          : `Blocked: could not verify MX records for ${domain}, so the email was not sent.`;
      const { data: log } = await supabase
        .from('activity_logs')
        .insert({
          room_id: ROOM_IDS['baysight-b2b'],
          agent_name: 'DISPATCH-01',
          level: 'error',
          message: error,
        })
        .select()
        .single();
      return NextResponse.json({ ok: false, error, log }, { status: 400 });
    }

    let resendMessageId: string | null = null;

    if (hasResendEnv()) {
      const resend = new Resend(process.env.RESEND_API_KEY);
      const fromAddress =
        process.env.RESEND_FROM_EMAIL?.trim() ||
        'BaySight Team <onboarding@resend.dev>';

      const { data: sendData, error: resendError } = await resend.emails.send({
        from: fromAddress,
        to: [finalEmail],
        subject: finalSubject,
        text: finalBody,
      });

      if (resendError) {
        await supabase.from('activity_logs').insert({
          room_id: ROOM_IDS['baysight-b2b'],
          agent_name: 'DISPATCH-01',
          level: 'error',
          message: `Resend API error for ${lead.company_name}: ${resendError.message}`,
        });
        return NextResponse.json(
          { ok: false, error: `Resend error: ${resendError.message}` },
          { status: 502 }
        );
      }

      resendMessageId = sendData?.id || null;
    }

    const { data: updatedLead, error: updateError } = await supabase
      .from('b2b_leads')
      .update({
        email_subject: finalSubject,
        email_body: finalBody,
        contact_email: finalEmail,
        status: 'approved',
        stage: 'Contacted',
      })
      .eq('id', leadId)
      .select()
      .single();

    if (updateError) {
      throw updateError;
    }

    await supabase
      .from('agents')
      .update({
        state: 'working',
        current_task: `Dispatched BaySight outreach to ${lead.company_name}`,
      })
      .eq('name', 'DISPATCH-01');

    const { data: logRow } = await supabase
      .from('activity_logs')
      .insert({
        room_id: ROOM_IDS['baysight-b2b'],
        agent_name: 'DISPATCH-01',
        level: 'success',
        message: hasResendEnv()
          ? `Delivered BaySight outreach via Resend [${resendMessageId || 'ok'}] to ${lead.contact_name} @ ${lead.company_name}.`
          : `Approved & queued BaySight outreach for ${lead.company_name} (add RESEND_API_KEY for live SMTP relay).`,
      })
      .select()
      .single();

    return NextResponse.json({
      mode: 'LIVE',
      ok: true,
      lead: updatedLead,
      leadId,
      stage: 'Contacted',
      status: 'approved',
      resendId: resendMessageId,
      log: logRow,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Failed to send B2B email';
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
