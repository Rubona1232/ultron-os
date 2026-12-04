import { NextRequest, NextResponse } from 'next/server';
import { getAdminSupabase } from '@/lib/supabase';

export async function GET(req: NextRequest) {
  const id = req.nextUrl.searchParams.get('id')?.trim() || '';
  if (!id) {
    return NextResponse.json({ ok: false, error: 'Missing id' }, { status: 400 });
  }
  const supabase = getAdminSupabase();
  if (!supabase) {
    return NextResponse.json({ ok: false, error: 'Supabase admin client is unavailable.' }, { status: 500 });
  }
  const { data, error } = await supabase
    .from('pipeline_items')
    .select('image_url')
    .eq('id', id)
    .maybeSingle();
  if (error) {
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }
  return NextResponse.json({ ok: true, image_url: data?.image_url || '' });
}
