import { NextResponse } from 'next/server';
import { VIRAL_BAY_PAUSED } from '@/lib/flags';
import { getServerSupabase, isServerLiveMode } from '@/lib/supabase';
import { ROOM_IDS } from '@/types/ultron';

const CYCLE_DIRECTIVES = [
  {
    roomId: ROOM_IDS['baysight-b2b'],
    agentName: 'LEAD-SCOUT',
    task: 'Cross-referencing multi-rack SKU warehouses & ERP job postings',
    log: 'Scanned 42 industrial warehouse domains; flagged 4 chaotic-slotting candidates for BaySight.',
  },
  {
    roomId: ROOM_IDS['baysight-b2b'],
    agentName: 'PITCH-BOT',
    task: 'Synthesizing 5-minute 3D warehouse walkthrough cold sequences',
    log: 'Refined BaySight subject lines (+18% open-rate projection on Ops Director persona).',
  },
  {
    roomId: ROOM_IDS['etsy-commerce'],
    agentName: 'TREND-RADAR',
    task: 'Reading Sunday & Stem ritual demand inside the catalog cost ceilings',
    log: 'Sunday & Stem Drop #1 held: five SKUs clearing the 45% contribution target.',
  },
  {
    roomId: ROOM_IDS['viral-clips'],
    agentName: 'HOOK-MINER',
    task: 'Scoring 3-second visual retention hooks on #WarehouseTok',
    log: 'Queued high-retention vertical script [93/100] routing traffic to BaySight sandbox.',
  },
];

export async function POST() {
  const pool = VIRAL_BAY_PAUSED
    ? CYCLE_DIRECTIVES.filter((entry) => entry.roomId !== ROOM_IDS['viral-clips'])
    : CYCLE_DIRECTIVES;
  const directive = pool[Math.floor(Math.random() * pool.length)];

  if (!isServerLiveMode()) {
    return NextResponse.json({
      mode: 'DEMO',
      ok: true,
      directive,
      logs: [
        {
          id: `cycle-sys-${crypto.randomUUID()}`,
          room_id: ROOM_IDS['ultron-core'],
          agent_name: 'ULTRON-PRIME',
          level: 'system',
          message: `Dispatched autonomous compute pulse -> [${directive.agentName}]`,
          created_at: new Date().toISOString(),
        },
        {
          id: `cycle-act-${crypto.randomUUID()}`,
          room_id: directive.roomId,
          agent_name: directive.agentName,
          level: 'info',
          message: directive.log,
          created_at: new Date().toISOString(),
        },
      ],
    });
  }

  try {
    const supabase = getServerSupabase();
    if (!supabase) {
      throw new Error('Supabase client unavailable');
    }

    const { data: rooms } = await supabase.from('rooms').select('*');
    const activeRooms = (rooms || []).filter((r) => r.status !== 'paused');

    // Pulse idle agents into working state across non-paused rooms
    if (activeRooms.length > 0) {
      const targetRoomIds = activeRooms.map((r) => r.id);
      await supabase
        .from('agents')
        .update({
          state: 'working',
          current_task: directive.task,
        })
        .eq('name', directive.agentName)
        .in('room_id', targetRoomIds);
    }

    const { data: insertedLogs } = await supabase
      .from('activity_logs')
      .insert([
        {
          room_id: ROOM_IDS['ultron-core'],
          agent_name: 'ULTRON-PRIME',
          level: 'system',
          message: `Dispatched autonomous compute pulse -> [${directive.agentName}]`,
        },
        {
          room_id: directive.roomId,
          agent_name: directive.agentName,
          level: 'info',
          message: directive.log,
        },
      ])
      .select();

    return NextResponse.json({
      mode: 'LIVE',
      ok: true,
      directive,
      logs: insertedLogs || [],
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Cycle execution error';
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
