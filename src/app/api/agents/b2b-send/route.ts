import { NextRequest, NextResponse } from 'next/server';
import { isEmailShape } from '@/lib/b2b';
import { dispatchVerifiedLead, loadSentHistory, recipientDomain } from '@/lib/b2b-dispatch';
import { hasValidMx } from '@/lib/mx';
import { getAdminSupabase, isServerLiveMode } from '@/lib/supabase';
import { ROOM_IDS } from '@/types/ultron';

function mxBlockMessage(domain: string) {
  return `Blocked: ${domain} has no valid mail server (MX record)`;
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
    const history = await loadSentHistory(supabase);
    const dispatched = await dispatchVerifiedLead(supabase, {
      leadId,
      email: finalEmail,
      subject: finalSubject,
      body: finalBody,
      companyName: lead.company_name,
      contactName: lead.contact_name,
      isVerified: verified,
      enforceCap: false,
      auto: false,
      history,
    });
    if (!dispatched.ok) {
      return NextResponse.json(
        { ok: false, error: dispatched.error, log: dispatched.log },
        { status: dispatched.httpStatus }
      );
    }

    return NextResponse.json({
      mode: 'LIVE',
      ok: true,
      lead: dispatched.lead,
      leadId,
      stage: 'Contacted',
      status: 'sent',
      sentAt: dispatched.sentAt,
      resendId: dispatched.resendId,
      log: dispatched.log,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Failed to send B2B email';
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
