'use client';

import React from 'react';
import { VIRAL_BAY_PAUSED } from '@/lib/flags';
import { RoomSlug, SystemTelemetry } from '@/types/ultron';
import { Cpu, Play, Power, Sparkles, Terminal, Zap } from 'lucide-react';

interface TopHudBarProps {
  telemetry: SystemTelemetry;
  activeAgentsCount: number;
  totalAgentsCount: number;
  selectedRoom: RoomSlug | null;
  pendingCounts: Record<RoomSlug, number>;
  autoPilot: boolean;
  isCycling: boolean;
  onSelectRoom: (slug: RoomSlug | null) => void;
  onDispatchCycle: () => void;
  onToggleAutoPilot: () => void;
  onRunAutopilot: () => void;
  autopilotRunning: boolean;
}

const BAY_PILLS: {
  slug: RoomSlug;
  label: string;
  accent: string;
  border: string;
  activeBg: string;
}[] = [
  {
    slug: 'baysight-b2b',
    label: 'BAYSIGHT B2B BAY',
    accent: 'text-[#00e5ff]',
    border: 'border-[#00e5ff]/45 hover:border-[#00e5ff]',
    activeBg: 'bg-[#00e5ff]/20 border-[#00e5ff]',
  },
  {
    slug: 'etsy-commerce',
    label: 'ETSY BAY',
    accent: 'text-[#00ff9d]',
    border: 'border-[#00ff9d]/45 hover:border-[#00ff9d]',
    activeBg: 'bg-[#00ff9d]/20 border-[#00ff9d]',
  },
  {
    slug: 'viral-clips',
    label: 'VIRAL CLIP FACTORY',
    accent: 'text-[#ffb000]',
    border: 'border-[#ffb000]/45 hover:border-[#ffb000]',
    activeBg: 'bg-[#ffb000]/20 border-[#ffb000]',
  },
  {
    slug: 'ultron-core',
    label: 'ULTRON CORE',
    accent: 'text-[#00ff66]',
    border: 'border-[#00ff66]/45 hover:border-[#00ff66]',
    activeBg: 'bg-[#00ff66]/20 border-[#00ff66]',
  },
];

export default function TopHudBar({
  telemetry,
  activeAgentsCount,
  totalAgentsCount,
  selectedRoom,
  pendingCounts,
  autoPilot,
  isCycling,
  onSelectRoom,
  onDispatchCycle,
  onToggleAutoPilot,
  onRunAutopilot,
  autopilotRunning,
}: TopHudBarProps) {
  return (
    <header className="w-full h-14 shrink-0 bg-[#040905] border-b border-[#00ff66]/35 px-3 lg:px-4 flex items-center justify-between gap-2 z-30">
      {/* Brand + Mode Indicator */}
      <div className="flex items-center gap-2.5 min-w-0">
        <button
          type="button"
          onClick={() => onSelectRoom(null)}
          className="flex items-center gap-2 text-left group cursor-pointer"
          title="Return to Dungeon Viewport"
        >
          <div className="w-7 h-7 border border-[#00ff66] bg-[#00ff66]/10 flex items-center justify-center box-glow-green">
            <Terminal className="w-4 h-4 text-[#00ff66]" />
          </div>
          <div className="leading-tight">
            <div className="text-xs sm:text-sm font-bold tracking-wider text-[#00ff66] glow-green whitespace-nowrap">
              ULTRON-OS <span className="text-[#00ff66]/60">{'//'}</span>{' '}
              <span className="hidden xl:inline text-white">AUTONOMOUS FACTORY</span>
              <span className="xl:hidden text-white">FACTORY</span>
            </div>
            <div className="text-[9px] text-[#00ff66]/65 tracking-widest hidden sm:block">
              SCI-FI REVENUE COMMAND v4.9
            </div>
          </div>
        </button>

        {/* Dual-Mode Indicator */}
        <div
          className={`px-2 py-1 border text-[10px] font-bold tracking-widest flex items-center gap-1.5 whitespace-nowrap ${
            telemetry.mode === 'LIVE'
              ? 'border-[#00ff66] bg-[#00ff66]/15 text-[#00ff66] box-glow-green'
              : 'border-[#ffb000] bg-[#ffb000]/15 text-[#ffb000] box-glow-amber'
          }`}
          title={
            telemetry.mode === 'LIVE'
              ? 'Connected to Supabase Realtime & OpenAI APIs'
              : 'Running zero-config local simulation (add .env.local keys for LIVE MODE)'
          }
        >
          <span
            className={`w-2 h-2 rounded-full animate-pulse ${
              telemetry.mode === 'LIVE' ? 'bg-[#00ff66]' : 'bg-[#ffb000]'
            }`}
          />
          MODE: {telemetry.mode}
        </div>
      </div>

      {/* Global Revenue Ticker + Clickable Bay Pills */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
        {/* Global Revenue Ticker */}
        <div className="flex items-center gap-2.5 bg-[#071209] border border-[#00ff66]/35 px-2.5 py-1 shrink-0">
          <div>
            <div className="text-[8px] text-[#00ff66]/70 tracking-widest">
              GLOBAL REVENUE
            </div>
            <div className="text-sm font-bold text-[#00ff66] glow-green leading-none">
              ${telemetry.totalRevenue.toLocaleString()}
            </div>
          </div>
          <div className="hidden 2xl:flex items-center gap-2 border-l border-[#00ff66]/20 pl-2 text-[9px]">
            <span className="text-[#00e5ff]">
              MRR: <b>${telemetry.mrr.toLocaleString()}/mo</b>
            </span>
            <span className="text-white/80">
              1X: <b>${telemetry.oneTimeRevenue.toLocaleString()}</b>
            </span>
            <span className="text-[#ffb000]">
              ECOM: <b>${telemetry.ecommerceRevenue.toLocaleString()}</b>
            </span>
          </div>
        </div>

        {/* Clickable Bay Navigation Pills */}
        <nav className="hidden md:flex items-center gap-1.5">
          {BAY_PILLS.map((bay) => {
            const isActive = selectedRoom === bay.slug;
            const pending = pendingCounts[bay.slug] || 0;
            return (
              <button
                key={bay.slug}
                type="button"
                onClick={() =>
                  onSelectRoom(isActive ? null : bay.slug)
                }
                className={`px-2.5 py-1.5 border text-[10px] font-bold tracking-wider transition flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                  bay.accent
                } ${bay.slug === 'viral-clips' && VIRAL_BAY_PAUSED ? 'opacity-50' : ''} ${isActive ? bay.activeBg : `bg-[#050a05] ${bay.border}`}`}
              >
                <span>{bay.slug === 'viral-clips' && VIRAL_BAY_PAUSED ? 'VIRAL · ON HOLD' : bay.label}</span>
                {pending > 0 && (
                  <span className="px-1 py-0.2 bg-[#ffb000] text-[#050a05] text-[9px] font-extrabold">
                    {pending}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Right Telemetry Controls: Active Agents + Dispatch Cycle + Auto-Pilot */}
      <div className="flex items-center gap-2 shrink-0">
        <div className="hidden lg:flex items-center gap-1.5 px-2.5 py-1.5 border border-[#00ff66]/25 bg-[#071109] text-[10px]">
          <Cpu className="w-3.5 h-3.5 text-[#00ff66]" />
          <span className="text-[#00ff66]/70">AGENTS:</span>
          <span className="text-white font-bold">
            {activeAgentsCount}/{totalAgentsCount}
          </span>
        </div>

        <button
          type="button"
          onClick={onRunAutopilot}
          disabled={autopilotRunning}
          className="px-2.5 py-1.5 border border-[#ffb000] bg-[#ffb000]/15 hover:bg-[#ffb000]/30 text-[#ffb000] text-[10px] font-bold tracking-wider flex items-center gap-1.5 transition disabled:opacity-50 cursor-pointer whitespace-nowrap"
        >
          {autopilotRunning ? (
            <Sparkles className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Zap className="w-3.5 h-3.5" />
          )}
          <span className="hidden lg:inline">RUN FULL AUTOPILOT NOW</span>
          <span className="lg:hidden">AUTOPILOT</span>
        </button>

        <button
          type="button"
          onClick={onDispatchCycle}
          disabled={isCycling}
          className="px-2.5 py-1.5 border border-[#00ff66] bg-[#00ff66]/15 hover:bg-[#00ff66]/30 text-[#00ff66] text-[10px] font-bold tracking-wider flex items-center gap-1.5 transition disabled:opacity-50 cursor-pointer box-glow-green whitespace-nowrap"
        >
          {isCycling ? (
            <Sparkles className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Play className="w-3.5 h-3.5 fill-current" />
          )}
          <span className="hidden sm:inline">DISPATCH ULTRON CYCLE</span>
          <span className="sm:hidden">CYCLE</span>
        </button>

        <button
          type="button"
          onClick={onToggleAutoPilot}
          className={`px-2.5 py-1.5 border text-[10px] font-bold tracking-wider flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap ${
            autoPilot
              ? 'border-[#00e5ff] bg-[#00e5ff]/20 text-[#00e5ff] box-glow-cyan'
              : 'border-[#00ff66]/30 bg-[#050a05] text-[#00ff66]/65 hover:border-[#00ff66]/60'
          }`}
        >
          {autoPilot ? (
            <Zap className="w-3.5 h-3.5 text-[#00e5ff] animate-pulse" />
          ) : (
            <Power className="w-3.5 h-3.5" />
          )}
          <span>AUTO-PILOT: {autoPilot ? 'ON' : 'OFF'}</span>
        </button>
      </div>
    </header>
  );
}
