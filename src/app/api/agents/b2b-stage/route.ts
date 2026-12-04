import { NextRequest, NextResponse } from 'next/server';
import { getAdminSupabase, isServerLiveMode } from '@/lib/supabase';
import { DealType, LeadStage, ROOM_IDS } from '@/types/ultron';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const { leadId, stage, status, emailSubject, emailBody, contactEmail, dealType, dealValue } =
      body as {
        leadId?: string;
        stage?: LeadStage;
        status?: 'needs_approval' | 'approved' | 'rejected';
        emailSubject?: string;
        emailBody?: string;
        contactEmail?: string;
        dealType?: DealType;
        dealValue?: number;
      };

    if (!leadId) {
      return NextResponse.json({ ok: false, error: 'Missing leadId' }, { status: 400 });
    }

    if (!isServerLiveMode()) {
      return NextResponse.json({ mode: 'DEMO', ok: true, leadId, stage, status });
    }

    const supabase = getAdminSupabase();
    if (!supabase) {
      return NextResponse.json(
        {
          ok: false,
          error:
            'Supabase admin client is unavailable. Set SUPABASE_SERVICE_ROLE_KEY so b2b_leads updates are not blocked by RLS.',
        },
        { status: 500 }
      );
    }
    const updates: Record<string, unknown> = {};
    if (stage) updates.stage = stage;
    if (status) updates.status = status;
    if (typeof emailSubject === 'string') updates.email_subject = emailSubject;
    if (typeof emailBody === 'string') updates.email_body = emailBody;
    if (typeof contactEmail === 'string' && contactEmail.trim()) {
      updates.contact_email = contactEmail.trim();
    }
    if (dealType === 'monthly' || dealType === 'one_time') {
      updates.deal_type = dealType;
    }
    if (typeof dealValue === 'number' && Number.isFinite(dealValue)) {
      updates.deal_value = dealValue;
    }

    const { data: updatedLead, error } = await supabase
      .from('b2b_leads')
      .update(updates)
      .eq('id', leadId)
      .select()
      .single();

    if (error) throw error;

    // Recalculate BaySight closed revenue in rooms table
    const { data: allLeads } = await supabase.from('b2b_leads').select('*');
    const closedRevenue = (allLeads || [])
      .filter(
        (l) =>
          l.status === 'approved' &&
          (l.stage === 'Closed Won: Monthly' || l.stage === 'Closed Won: One-Time')
      )
      .reduce((acc, l) => acc + Number(l.deal_value || 0), 0);

    await supabase
      .from('rooms')
      .update({ total_revenue: closedRevenue })
      .eq('id', ROOM_IDS['baysight-b2b']);

    if (stage) {
      await supabase.from('activity_logs').insert({
        room_id: ROOM_IDS['baysight-b2b'],
        agent_name: 'ULTRON-CRM',
        level: stage.startsWith('Closed Won') ? 'success' : 'info',
        message: `Updated ${updatedLead.company_name} deal stage -> [${stage}] ($${Number(updatedLead.deal_value).toLocaleString()}).`,
      });
    }

    return NextResponse.json({ mode: 'LIVE', ok: true, lead: updatedLead });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'CRM update failed';
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
