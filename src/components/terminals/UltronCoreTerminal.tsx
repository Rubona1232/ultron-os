'use client';

import React, { useState } from 'react';
import {
  Agent,
  ROOM_ID_TO_SLUG,
  Room,
  RoomSlug,
  SystemTelemetry,
} from '@/types/ultron';
import {
  Cpu,
  ExternalLink,
  Pause,
  Play,
  ShieldCheck,
  Terminal,
  X,
  Zap,
} from 'lucide-react';

interface UltronCoreTerminalProps {
  rooms: Room[];
  agents: Agent[];
  telemetry: SystemTelemetry;
  isCycling: boolean;
  onClose: () => void;
  onSelectRoom: (slug: RoomSlug) => void;
  onToggleRoomPause: (roomId: string) => void;
  onDispatchCycle: () => void;
}

const INITIAL_DIRECTIVES = [
  {
    id: 'dir-1',
    code: 'DIR-01 // PRIMARY MRR',
    text: 'Prioritize BaySight B2B cold outreach to 3PL & high-SKU warehouse operators ($199–$499/mo & $2.5k–$5k custom 3D builds).',
    enabled: true,
  },
  {
    id: 'dir-2',
    code: 'DIR-02 // HUMAN GATE',
    text: 'Enforce mandatory human approval before Resend email dispatch or Printify catalog publication.',
    enabled: true,
  },
  {
    id: 'dir-3',
    code: 'DIR-03 // INBOUND FLYWHEEL',
    text: 'Route Viral Clip Factory short-form CTAs into the 5-minute BaySight interactive 3D warehouse sandbox.',
    enabled: true,
  },
];

export default function UltronCoreTerminal({
  rooms,
  agents,
  telemetry,
  isCycling,
  onClose,
  onSelectRoom,
  onToggleRoomPause,
  onDispatchCycle,
}: UltronCoreTerminalProps) {
  const [directives, setDirectives] = useState(INITIAL_DIRECTIVES);

  const toggleDirective = (id: string) => {
    setDirectives((prev) =>
      prev.map((d) => (d.id === id ? { ...d, enabled: !d.enabled } : d))
    );
  };

  return (
    <div className="absolute inset-0 z-40 bg-[#050a05]/96 backdrop-blur-sm flex flex-col overflow-hidden border-2 border-[#00ff66]/65 box-glow-green">
      {/* Top Header */}
      <div className="px-5 py-3 bg-[#041107] border-b border-[#00ff66]/40 flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 border border-[#00ff66] bg-[#00ff66]/15 flex items-center justify-center">
            <Cpu className="w-5 h-5 text-[#00ff66]" />
          </div>
          <div>
            <h2 className="text-sm sm:text-base font-bold tracking-wider text-[#00ff66] glow-green">
              ULTRON CORE // MASTER ORCHESTRATOR NEXUS
            </h2>
            <p className="text-[11px] text-[#b8ffd4]/75">
              Autonomous Multi-Bay Directive Engine • Minion Fleet Telemetry •
              Dual-Mode API Diagnostics
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onDispatchCycle}
            disabled={isCycling}
            className="px-3 py-1.5 bg-[#00ff66]/20 hover:bg-[#00ff66]/35 border border-[#00ff66] text-[#00ff66] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Zap className="w-3.5 h-3.5" />
            {isCycling ? 'EXECUTING CYCLE...' : 'FORCE ORCHESTRATOR PULSE'}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 border border-[#00ff66]/50 hover:bg-[#00ff66]/20 text-[#00ff66] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <X className="w-4 h-4" />
            CLOSE [ESC]
          </button>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto ultron-scroll p-4 lg:p-5 space-y-5">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* LEFT: Glowing Green Wireframe Mech SVG + API Diagnostics */}
          <div className="lg:col-span-5 space-y-4">
            <div className="bg-[#040d06] border border-[#00ff66]/40 p-4 flex flex-col items-center relative overflow-hidden">
              <div className="w-full flex items-center justify-between text-[10px] text-[#00ff66]/75 mb-2">
                <span>CHASSIS // ULTRON-PRIME MK-IV</span>
                <span className="text-[#00ff66] font-bold">REACTOR: 99.4%</span>
              </div>

              {/* Glowing Green Wireframe Mech SVG */}
              <svg
                viewBox="0 0 320 270"
                className="w-full max-w-[300px] h-auto drop-shadow-[0_0_10px_rgba(0,255,102,0.5)]"
              >
                <defs>
                  <radialGradient id="corePulse" cx="50%" cy="50%" r="50%">
                    <stop offset="0%" stopColor="#00ff66" stopOpacity="0.6" />
                    <stop offset="100%" stopColor="#00ff66" stopOpacity="0" />
                  </radialGradient>
                </defs>

                {/* Radar Reticle Rings */}
                <circle
                  cx="160"
                  cy="135"
                  r="112"
                  fill="none"
                  stroke="#00ff66"
                  strokeOpacity="0.18"
                  strokeDasharray="6 6"
                />
                <circle
                  cx="160"
                  cy="135"
                  r="82"
                  fill="none"
                  stroke="#00ff66"
                  strokeOpacity="0.28"
                />

                {/* Shoulder Armor Pylons */}
                <polygon
                  points="62,88 112,68 118,112 72,126"
                  fill="#06180b"
                  stroke="#00ff66"
                  strokeWidth="1.8"
                />
                <polygon
                  points="258,88 208,68 202,112 248,126"
                  fill="#06180b"
                  stroke="#00ff66"
                  strokeWidth="1.8"
                />

                {/* Mech Head & Horned Sensor Crown */}
                <polygon
                  points="132,36 160,22 188,36 182,74 160,84 138,74"
                  fill="#071d0d"
                  stroke="#00ff66"
                  strokeWidth="2"
                />
                <line
                  x1="132"
                  y1="36"
                  x2="116"
                  y2="16"
                  stroke="#00ff66"
                  strokeWidth="2"
                />
                <line
                  x1="188"
                  y1="36"
                  x2="204"
                  y2="16"
                  stroke="#00ff66"
                  strokeWidth="2"
                />
                {/* Glowing Visor Optics */}
                <polygon
                  points="142,52 160,57 178,52 174,60 160,64 146,60"
                  fill="#00ff66"
                />

                {/* Armored Wireframe Chest Chassis */}
                <polygon
                  points="112,82 208,82 194,168 160,186 126,168"
                  fill="#051409"
                  stroke="#00ff66"
                  strokeWidth="2"
                />
                <line
                  x1="112"
                  y1="82"
                  x2="160"
                  y2="132"
                  stroke="#00ff66"
                  strokeOpacity="0.5"
                />
                <line
                  x1="208"
                  y1="82"
                  x2="160"
                  y2="132"
                  stroke="#00ff66"
                  strokeOpacity="0.5"
                />
                <line
                  x1="126"
                  y1="168"
                  x2="194"
                  y2="168"
                  stroke="#00ff66"
                  strokeOpacity="0.45"
                />

                {/* Chest Singularity Core */}
                <circle cx="160" cy="128" r="28" fill="url(#corePulse)" />
                <polygon
                  points="160,108 178,128 160,148 142,128"
                  fill="#00ff66"
                  fillOpacity="0.25"
                  stroke="#00ff66"
                  strokeWidth="2"
                />
                <circle cx="160" cy="128" r="6" fill="#d8ffd8" />

                {/* Forearms / Manipulators */}
                <polyline
                  points="76,126 58,176 74,214"
                  fill="none"
                  stroke="#00ff66"
                  strokeWidth="2"
                />
                <polyline
                  points="244,126 262,176 246,214"
                  fill="none"
                  stroke="#00ff66"
                  strokeWidth="2"
                />

                {/* Lower Pelvis & Leg Struts */}
                <polygon
                  points="135,188 185,188 175,216 145,216"
                  fill="none"
                  stroke="#00ff66"
                  strokeWidth="1.6"
                />
                <line
                  x1="145"
                  y1="216"
                  x2="132"
                  y2="256"
                  stroke="#00ff66"
                  strokeWidth="2"
                />
                <line
                  x1="175"
                  y1="216"
                  x2="188"
                  y2="256"
                  stroke="#00ff66"
                  strokeWidth="2"
                />
              </svg>

              <div className="w-full grid grid-cols-2 gap-2 mt-3 text-[10px]">
                <div className="bg-[#030804] border border-[#00ff66]/25 p-2">
                  <span className="text-[#00ff66]/60 block">KERNEL MODE</span>
                  <span className="font-bold text-white">
                    {telemetry.mode} OPERATION
                  </span>
                </div>
                <div className="bg-[#030804] border border-[#00ff66]/25 p-2">
                  <span className="text-[#00ff66]/60 block">TOTAL FACTORY REV</span>
                  <span className="font-bold text-[#00ff66]">
                    ${telemetry.totalRevenue.toLocaleString()}
                  </span>
                </div>
              </div>
            </div>

            {/* API Key & Connector Matrix */}
            <div className="bg-[#040d06] border border-[#00ff66]/35 p-4 space-y-2.5">
              <div className="text-xs font-bold text-[#00ff66] flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4" />
                DUAL-MODE CONNECTOR DIAGNOSTICS
              </div>
              <div className="grid grid-cols-2 gap-2 text-[11px]">
                {[
                  { label: 'Supabase Realtime', ok: telemetry.hasSupabase },
                  { label: 'OpenAI GPT SDK', ok: telemetry.hasOpenAI },
                  { label: 'Resend Outbound', ok: telemetry.hasResend },
                  { label: 'Printify REST API', ok: telemetry.hasPrintify },
                ].map((conn) => (
                  <div
                    key={conn.label}
                    className="bg-[#030704] border border-white/15 px-2.5 py-2 flex items-center justify-between"
                  >
                    <span className="text-white/85">{conn.label}</span>
                    <span
                      className={`text-[9px] font-bold px-1.5 py-0.5 ${
                        conn.ok
                          ? 'bg-[#00ff66]/20 text-[#00ff66]'
                          : 'bg-[#ffb000]/20 text-[#ffb000]'
                      }`}
                    >
                      {conn.ok ? 'LIVE' : 'SIM'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* RIGHT: System Directives + Bay Pause/Dispatch Controls + Minion Roster */}
          <div className="lg:col-span-7 space-y-4">
            {/* System Directives */}
            <div className="bg-[#040d06] border border-[#00ff66]/35 p-4 space-y-2.5">
              <div className="text-xs font-bold text-[#00ff66] flex items-center gap-1.5">
                <Terminal className="w-4 h-4" />
                ACTIVE SYSTEM DIRECTIVES
              </div>
              <div className="space-y-2">
                {directives.map((d) => (
                  <div
                    key={d.id}
                    onClick={() => toggleDirective(d.id)}
                    className={`p-2.5 border flex items-start justify-between gap-3 cursor-pointer transition ${
                      d.enabled
                        ? 'bg-[#061509] border-[#00ff66]/45'
                        : 'bg-[#030704] border-white/15 opacity-55'
                    }`}
                  >
                    <div>
                      <div className="text-[10px] font-bold text-[#00ff66]">
                        {d.code}
                      </div>
                      <div className="text-xs text-white/85 mt-0.5">
                        {d.text}
                      </div>
                    </div>
                    <span
                      className={`px-2 py-0.5 text-[9px] font-bold shrink-0 ${
                        d.enabled
                          ? 'bg-[#00ff66] text-[#050a05]'
                          : 'bg-white/15 text-white/60'
                      }`}
                    >
                      {d.enabled ? 'ACTIVE' : 'MUTED'}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Production Bay Pause / Dispatch Matrix */}
            <div className="bg-[#040d06] border border-[#00ff66]/35 p-4 space-y-2.5">
              <div className="text-xs font-bold text-[#00ff66]">
                REVENUE BAY ORCHESTRATION CONTROLS
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {rooms
                  .filter((r) => r.slug !== 'ultron-core')
                  .map((r) => {
                    const isPaused = r.status === 'paused';
                    return (
                      <div
                        key={r.id}
                        className="bg-[#030804] border border-[#00ff66]/25 p-3 flex flex-col justify-between gap-2"
                      >
                        <div>
                          <div className="text-xs font-bold text-white">
                            {r.name}
                          </div>
                          <div className="text-sm font-bold text-[#00ff66] mt-0.5">
                            ${Number(r.total_revenue).toLocaleString()}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onToggleRoomPause(r.id)}
                            className={`flex-1 py-1 px-2 text-[10px] font-bold border flex items-center justify-center gap-1 cursor-pointer ${
                              isPaused
                                ? 'border-[#00ff66] text-[#00ff66] bg-[#00ff66]/15'
                                : 'border-[#ffb000]/50 text-[#ffb000] bg-[#ffb000]/10'
                            }`}
                          >
                            {isPaused ? (
                              <>
                                <Play className="w-3 h-3" /> RESUME
                              </>
                            ) : (
                              <>
                                <Pause className="w-3 h-3" /> PAUSE
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => onSelectRoom(r.slug)}
                            className="py-1 px-2 text-[10px] font-bold border border-[#00e5ff]/50 text-[#00e5ff] hover:bg-[#00e5ff]/20 flex items-center gap-1 cursor-pointer"
                          >
                            OPEN
                            <ExternalLink className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
              </div>
            </div>

            {/* All Active Minion Statuses */}
            <div className="bg-[#040d06] border border-[#00ff66]/35 p-4 space-y-2.5">
              <div className="text-xs font-bold text-[#00ff66]">
                AUTONOMOUS MINION ROSTER ({agents.length} UNITS)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {agents.map((agent) => {
                  const roomSlug = ROOM_ID_TO_SLUG[agent.room_id] || 'ultron-core';
                  const stateStyle =
                    agent.state === 'working'
                      ? 'border-[#00ff66] text-[#00ff66] bg-[#00ff66]/15'
                      : agent.state === 'awaiting_approval'
                        ? 'border-[#ffb000] text-[#ffb000] bg-[#ffb000]/15'
                        : agent.state === 'error'
                          ? 'border-[#ff4466] text-[#ff4466] bg-[#ff4466]/15'
                          : 'border-white/30 text-white/70 bg-white/5';

                  return (
                    <div
                      key={agent.id}
                      onClick={() => onSelectRoom(roomSlug)}
                      className="bg-[#030804] border border-white/15 hover:border-[#00ff66]/50 p-2.5 cursor-pointer transition"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-white">
                          {agent.name}
                        </span>
                        <span
                          className={`text-[9px] font-bold px-1.5 py-0.5 border uppercase ${stateStyle}`}
                        >
                          {agent.state.replace('_', ' ')}
                        </span>
                      </div>
                      <div className="text-[10px] text-[#00e5ff] mt-0.5">
                        {agent.role}
                      </div>
                      <div className="text-[10px] text-white/65 mt-1 truncate">
                        &gt; {agent.current_task}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
