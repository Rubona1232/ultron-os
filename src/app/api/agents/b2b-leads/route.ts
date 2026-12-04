import { NextResponse } from 'next/server';
import { getAdminSupabase } from '@/lib/supabase';

export async function GET() {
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

  const { data, error } = await supabase
    .from('b2b_leads')
    .select('*')
    .order('created_at', { ascending: false })
    .order('id', { ascending: true });

  if (error) {
    return NextResponse.json(
      { ok: false, error: error.message || 'Failed to read b2b_leads' },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true, leads: data ?? [] }, { status: 200 });
}
