import { connection, NextResponse } from 'next/server';
import { formatErrorMessage, logUpstreamFailure } from '@/lib/errors';
import { getAdminSupabase, isServerLiveMode } from '@/lib/supabase';

type QueryError = {
  message?: string;
  details?: string;
  hint?: string;
  code?: string;
} | null;

function supabaseHost(): string {
  try {
    return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || '').host || 'supabase.co';
  } catch {
    return 'supabase.co';
  }
}

function exactError(table: string, error: QueryError) {
  if (!error) return null;
  const detail = [error.message, error.details, error.hint]
    .filter((part) => typeof part === 'string' && part.trim())
    .join(' — ');
  const statusMatch = detail.match(/\b(52[0-6]|500|502|503|504)\b/);
  const status = statusMatch ? Number(statusMatch[1]) : 0;
  const clean = logUpstreamFailure('Supabase', status, `${supabaseHost()} table=${table}`, detail);
  const code = error.code ? ` (${error.code})` : '';
  return `${table}${code}: ${clean}`;
}

export async function GET() {
  await connection();
  if (!isServerLiveMode()) {
    return NextResponse.json(
      { ok: false, error: 'Live snapshot is unavailable while MODE is DEMO.' },
      { status: 409 }
    );
  }

  const supabase = getAdminSupabase();
  if (!supabase) {
    return NextResponse.json(
      {
        ok: false,
        error:
          'Supabase server client is unavailable. Check NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.',
      },
      { status: 500 }
    );
  }

  const [rooms, agents, leads, items, logs] = await Promise.all([
    supabase.from('rooms').select('*'),
    supabase.from('agents').select('*'),
    supabase
      .from('b2b_leads')
      .select('*')
      .order('created_at', { ascending: false })
      .order('id', { ascending: true }),
    supabase
      .from('pipeline_items')
      .select('id, room_id, niche, title, description, seo_tags, external_id, status, metadata, created_at')
      .order('created_at', { ascending: false })
      .order('id', { ascending: true }),
    supabase
      .from('activity_logs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(80),
  ]);

  const failures = [
    exactError('rooms', rooms.error),
    exactError('agents', agents.error),
    exactError('b2b_leads', leads.error),
    exactError('pipeline_items', items.error),
    exactError('activity_logs', logs.error),
  ].filter((message): message is string => Boolean(message));

  if (failures.length > 0) {
    return NextResponse.json(
      { ok: false, error: failures.join(' | ') },
      { status: 500 }
    );
  }

  return NextResponse.json({
    ok: true,
    rooms: rooms.data ?? [],
    agents: agents.data ?? [],
    b2bLeads: leads.data ?? [],
    pipelineItems: (items.data ?? []).map((row) => ({ ...row, image_url: '' })),
    logs: (logs.data ?? []).map((row) => ({
      ...row,
      message: formatErrorMessage(String(row.message || ''), 'activity log'),
    })),
  });
}
