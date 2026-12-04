'use client';

import React, { useMemo, useState } from 'react';
import { collectRealLeads, leadSendBlockReason, type RealLeadInput } from '@/lib/b2b';
import { B2BLead, DealType, LeadStage } from '@/types/ultron';
import {
  ArrowRight,
  Box,
  Building2,
  CheckCircle2,
  DollarSign,
  Edit3,
  Loader2,
  ExternalLink,
  Mail,
  MapPin,
  Radar,
  Send,
  Sparkles,
  UserCheck,
  UserPlus,
  X,
  XCircle,
} from 'lucide-react';

interface BaySightTerminalProps {
  leads: B2BLead[];
  onClose: () => void;
  onGenerateBatch: (
    targetIndustry: string,
    location: string,
    batchSize: number,
    verifiedOnly: boolean,
    autoSend: boolean
  ) => Promise<void>;
  onDraftRealLeads: (leads: RealLeadInput[]) => Promise<void>;
  onApproveAndSend: (
    lead: B2BLead,
    edits?: {
      emailSubject: string;
      emailBody: string;
      dealType: DealType;
      dealValue: number;
      contactEmail: string;
    }
  ) => Promise<void>;
  onUpdateLead: (
    leadId: string,
    patch: Partial<B2BLead>,
    logMsg?: string
  ) => Promise<void>;
  onRejectLead: (leadId: string) => Promise<void>;
}

const CRM_STAGES: LeadStage[] = [
  'Contacted',
  'Demo Booked',
  'Proposal Sent',
  'Closed Won: Monthly',
  'Closed Won: One-Time',
];

const TARGET_PRESETS = [
  {
    label: 'Cosmetics & Candle Mfrs (CA)',
    industry: 'Cosmetics & candle manufacturers',
    location: 'Southern California',
  },
  {
    label: '3PL Fulfillment Warehouses',
    industry: '3PL fulfillment & cold-storage warehouses',
    location: 'Inland Empire, CA',
  },
  {
    label: 'Beverage & Nutraceutical Co-Packers',
    industry: 'Beverage & nutraceutical co-packers',
    location: 'Texas & California',
  },
];

export default function BaySightTerminal({
  leads,
  onClose,
  onGenerateBatch,
  onDraftRealLeads,
  onApproveAndSend,
  onUpdateLead,
  onRejectLead,
}: BaySightTerminalProps) {
  const [targetIndustry, setTargetIndustry] = useState(
    '3PL warehouses, cosmetics & candle manufacturers, e-commerce fulfillment'
  );
  const [location, setLocation] = useState('Southern California, Valencia, Los Angeles');
  const [batchSize, setBatchSize] = useState(5);
  const [verifiedOnly, setVerifiedOnly] = useState(true);
  const [autoSend, setAutoSend] = useState(true);
  const [isScouting, setIsScouting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [sendingLeadId, setSendingLeadId] = useState<string | null>(null);
  const [realCompany, setRealCompany] = useState('');
  const [realContact, setRealContact] = useState('');
  const [realEmail, setRealEmail] = useState('');
  const [realNotes, setRealNotes] = useState('');
  const [bulkLeads, setBulkLeads] = useState('');
  const [isDraftingReal, setIsDraftingReal] = useState(false);

  // Inline pitch editor state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<{
    emailSubject: string;
    emailBody: string;
    dealType: DealType;
    dealValue: number;
    contactEmail: string;
  } | null>(null);

  const approvalQueue = useMemo(
    () => leads.filter((l) => l.status === 'needs_approval'),
    [leads]
  );

  const approvedDeals = useMemo(
    () => leads.filter((l) => l.status === 'approved' || l.status === 'sent'),
    [leads]
  );

  const dripQueue = useMemo(
    () => leads.filter((l) => l.status === 'queued' || l.status === 'sending'),
    [leads]
  );

  const metrics = useMemo(() => {
    const pipelineVal = leads
      .filter((l) => l.status !== 'rejected')
      .reduce((sum, l) => sum + Number(l.deal_value || 0), 0);

    const closedMonthly = approvedDeals
      .filter((l) => l.stage === 'Closed Won: Monthly')
      .reduce((sum, l) => sum + Number(l.deal_value || 0), 0);

    const closedOneTime = approvedDeals
      .filter((l) => l.stage === 'Closed Won: One-Time')
      .reduce((sum, l) => sum + Number(l.deal_value || 0), 0);

    const repliesCount = approvedDeals.filter(
      (l) => l.stage !== 'Contacted' && l.stage !== 'Queued'
    ).length;

    return {
      pipelineVal,
      closedTotal: closedMonthly + closedOneTime,
      closedMonthly,
      closedOneTime,
      activeDeals: approvedDeals.length,
      emailsSent: approvedDeals.length,
      replies: repliesCount,
    };
  }, [leads, approvedDeals]);

  const handleScoutSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isScouting) return;
    setIsScouting(true);
    setActionError(null);
    try {
      await onGenerateBatch(targetIndustry, location, batchSize, verifiedOnly, autoSend);
    } catch (error) {
      const message =
        error instanceof Error && error.message.trim()
          ? error.message
          : 'Scout & Draft Email Batch failed.';
      setActionError(message);
    } finally {
      setIsScouting(false);
    }
  };

  const handleRealLeadSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (isDraftingReal) return;
    const collected = collectRealLeads(
      {
        companyName: realCompany,
        contactName: realContact,
        email: realEmail,
        notes: realNotes,
      },
      bulkLeads
    );
    if (collected.errors.length > 0) {
      setActionError(collected.errors.join('\n'));
      return;
    }
    setIsDraftingReal(true);
    setActionError(null);
    try {
      await onDraftRealLeads(collected.leads);
      setRealCompany('');
      setRealContact('');
      setRealEmail('');
      setRealNotes('');
      setBulkLeads('');
    } catch (error) {
      setActionError(
        error instanceof Error && error.message.trim()
          ? error.message
          : 'Draft Pitch for Real Lead failed.'
      );
    } finally {
      setIsDraftingReal(false);
    }
  };

  const startEditing = (lead: B2BLead) => {
    setEditingId(lead.id);
    setEditDraft({
      emailSubject: lead.email_subject,
      emailBody: lead.email_body,
      dealType: lead.deal_type,
      dealValue: Number(lead.deal_value),
      contactEmail: lead.contact_email,
    });
  };

  const saveEditOnly = async (leadId: string) => {
    if (!editDraft) return;
    await onUpdateLead(
      leadId,
      {
        email_subject: editDraft.emailSubject,
        email_body: editDraft.emailBody,
        deal_type: editDraft.dealType,
        deal_value: editDraft.dealValue,
        contact_email: editDraft.contactEmail,
      },
      'Updated custom BaySight cold pitch parameters.'
    );
    setEditingId(null);
    setEditDraft(null);
  };

  const handleSend = async (lead: B2BLead) => {
    const email = editingId === lead.id && editDraft ? editDraft.contactEmail : lead.contact_email;
    const blocked = leadSendBlockReason(lead, email);
    if (blocked) {
      setActionError(blocked);
      return;
    }
    setSendingLeadId(lead.id);
    setActionError(null);
    try {
      const edits = editingId === lead.id && editDraft ? editDraft : undefined;
      await onApproveAndSend(lead, edits);
      if (editingId === lead.id) {
        setEditingId(null);
        setEditDraft(null);
      }
    } catch (error) {
      setActionError(
        error instanceof Error && error.message.trim()
          ? error.message
          : 'APPROVE & SEND failed.'
      );
    } finally {
      setSendingLeadId(null);
    }
  };

  const getNextStage = (current: LeadStage): LeadStage | null => {
    const idx = CRM_STAGES.indexOf(current);
    if (idx === -1) return 'Contacted';
    if (idx >= CRM_STAGES.length - 1) return null;
    return CRM_STAGES[idx + 1];
  };

  return (
    <div className="absolute inset-0 z-40 bg-[#050a05]/96 backdrop-blur-sm flex flex-col overflow-hidden border-2 border-[#00e5ff]/60 box-glow-cyan">
      {/* Terminal Top Header */}
      <div className="px-5 py-3 bg-[#041014] border-b border-[#00e5ff]/40 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 border border-[#00e5ff] bg-[#00e5ff]/15 flex items-center justify-center">
            <Box className="w-5 h-5 text-[#00e5ff]" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm sm:text-base font-bold tracking-wider text-[#00e5ff] glow-cyan">
                BAYSIGHT B2B BAY // PRIMARY REVENUE TERMINAL
              </h2>
              <span className="px-2 py-0.5 text-[9px] font-bold bg-[#00e5ff]/20 border border-[#00e5ff]/50 text-[#00e5ff]">
                3D WAREHOUSE SAAS
              </span>
            </div>
            <p className="text-[11px] text-[#b8f4ff]/80">
              Product: <b>BaySight</b> —{' '}
              <i>&ldquo;3D Warehouse Visibility Without Moving a Single Box&rdquo;</i>{' '}
              | Chaotic Slotting Search • Live ERP/Sheet Sync • Isolated Logins
              • <b>$199–$499/mo</b> or <b>$2,500–$5,000 Custom Build</b>
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="px-3 py-1.5 border border-[#00e5ff]/50 hover:bg-[#00e5ff]/20 text-[#00e5ff] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
        >
          <X className="w-4 h-4" />
          CLOSE [ESC]
        </button>
      </div>

      {/* Scrollable Production Workspace */}
      <div className="flex-1 overflow-y-auto ultron-scroll p-4 lg:p-5 space-y-5">
        <form
          onSubmit={handleRealLeadSubmit}
          className="bg-[#061114] border border-[#00ff66]/45 p-4 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#00ff66] tracking-wider flex items-center gap-1.5">
              <UserPlus className="w-4 h-4" />
              DRAFT PITCH FOR REAL LEAD
            </span>
            <span className="text-[10px] text-white/55">
              Saves to b2b_leads as needs_approval with a verified contact
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
            <div className="md:col-span-3">
              <label className="block text-[9px] text-[#00ff66]/75 mb-1">COMPANY NAME</label>
              <input
                type="text"
                value={realCompany}
                onChange={(event) => setRealCompany(event.target.value)}
                placeholder="Acme Cosmetics"
                className="w-full bg-[#03080a] border border-[#00ff66]/40 px-3 py-2 text-xs text-white focus:outline-none focus:border-[#00ff66]"
              />
            </div>
            <div className="md:col-span-3">
              <label className="block text-[9px] text-[#00ff66]/75 mb-1">CONTACT NAME</label>
              <input
                type="text"
                value={realContact}
                onChange={(event) => setRealContact(event.target.value)}
                placeholder="Jordan Lee"
                className="w-full bg-[#03080a] border border-[#00ff66]/40 px-3 py-2 text-xs text-white focus:outline-none focus:border-[#00ff66]"
              />
            </div>
            <div className="md:col-span-3">
              <label className="block text-[9px] text-[#00ff66]/75 mb-1">VERIFIED EMAIL</label>
              <input
                type="email"
                value={realEmail}
                onChange={(event) => setRealEmail(event.target.value)}
                placeholder="jordan@acme.com"
                className="w-full bg-[#03080a] border border-[#00ff66]/40 px-3 py-2 text-xs text-white focus:outline-none focus:border-[#00ff66]"
              />
            </div>
            <div className="md:col-span-3">
              <label className="block text-[9px] text-[#00ff66]/75 mb-1">NOTES / INDUSTRY</label>
              <input
                type="text"
                value={realNotes}
                onChange={(event) => setRealNotes(event.target.value)}
                placeholder="cosmetics warehouse in Valencia"
                className="w-full bg-[#03080a] border border-[#00ff66]/40 px-3 py-2 text-xs text-white focus:outline-none focus:border-[#00ff66]"
              />
            </div>
          </div>
          <div>
            <label className="block text-[9px] text-[#00ff66]/75 mb-1">
              BULK PASTE — ONE LEAD PER LINE: COMPANY, CONTACT NAME, EMAIL
            </label>
            <textarea
              rows={3}
              value={bulkLeads}
              onChange={(event) => setBulkLeads(event.target.value)}
              placeholder={'Acme Cosmetics, Jordan Lee, jordan@acme.com\nNorthwind 3PL, Sam Patel, sam@northwind.com, cosmetics warehouse in Valencia'}
              className="w-full bg-[#03080a] border border-[#00ff66]/40 px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-[#00ff66]"
            />
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={isDraftingReal}
              className="px-4 py-2 bg-[#00ff66]/20 hover:bg-[#00ff66]/35 border border-[#00ff66] text-[#00ff66] font-bold text-xs tracking-wider flex items-center gap-2 disabled:opacity-50 cursor-pointer"
            >
              {isDraftingReal ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  DRAFTING VERIFIED PITCHES...
                </>
              ) : (
                <>
                  <Mail className="w-4 h-4" />
                  DRAFT PITCH FOR REAL LEAD
                </>
              )}
            </button>
          </div>
        </form>

        {actionError && (
          <div
            role="alert"
            className="border border-[#ff4466] bg-[#3a0a14] px-3 py-2 text-xs text-[#ff8fa3] whitespace-pre-wrap"
          >
            {actionError}
          </div>
        )}

        {/* KPI Telemetry Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          <div className="bg-[#061317] border border-[#00e5ff]/35 p-3">
            <div className="text-[10px] text-[#00e5ff]/75">PIPELINE VALUE</div>
            <div className="text-xl font-bold text-white mt-0.5">
              ${metrics.pipelineVal.toLocaleString()}
            </div>
            <div className="text-[9px] text-[#00e5ff]/60 mt-0.5">
              Queued + Active B2B Deals
            </div>
          </div>

          <div className="bg-[#061317] border border-[#00ff66]/45 p-3">
            <div className="text-[10px] text-[#00ff66]/80">
              CLOSED ROOM REVENUE
            </div>
            <div className="text-xl font-bold text-[#00ff66] glow-green mt-0.5">
              ${metrics.closedTotal.toLocaleString()}
            </div>
            <div className="text-[9px] text-[#00ff66]/70 mt-0.5">
              ${metrics.closedMonthly}/mo MRR + $
              {metrics.closedOneTime.toLocaleString()} 1X
            </div>
          </div>

          <div className="bg-[#061317] border border-[#00e5ff]/30 p-3">
            <div className="text-[10px] text-[#00e5ff]/75">ACTIVE DEALS</div>
            <div className="text-xl font-bold text-[#00e5ff] mt-0.5">
              {metrics.activeDeals}
            </div>
            <div className="text-[9px] text-white/50 mt-0.5">
              In Mini CRM Funnel
            </div>
          </div>

          <div className="bg-[#061317] border border-[#00e5ff]/30 p-3">
            <div className="text-[10px] text-[#00e5ff]/75">EMAILS SENT</div>
            <div className="text-xl font-bold text-white mt-0.5">
              {metrics.emailsSent}
            </div>
            <div className="text-[9px] text-white/50 mt-0.5">
              Via Resend Outbound Relay
            </div>
          </div>

          <div className="bg-[#061317] border border-[#ffb000]/40 p-3">
            <div className="text-[10px] text-[#ffb000]/85">REPLIES / DEMOS</div>
            <div className="text-xl font-bold text-[#ffb000] mt-0.5">
              {metrics.replies}
            </div>
            <div className="text-[9px] text-[#ffb000]/65 mt-0.5">
              5-Min Live 3D Walkthroughs
            </div>
          </div>
        </div>

        {/* Target Input Bar + 3-Step Pipeline Tracker */}
        <div className="bg-[#061114] border border-[#00e5ff]/35 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#00e5ff] tracking-wider flex items-center gap-1.5">
              <Radar className="w-4 h-4" />
              TARGET NICHE & TERRITORY RECONNAISSANCE
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {TARGET_PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => {
                    setTargetIndustry(p.industry);
                    setLocation(p.location);
                  }}
                  className="px-2 py-0.5 text-[10px] border border-[#00e5ff]/30 bg-[#00e5ff]/10 hover:bg-[#00e5ff]/25 text-[#00e5ff] cursor-pointer"
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <form
            onSubmit={handleScoutSubmit}
            className="grid grid-cols-1 md:grid-cols-12 gap-2.5"
          >
            <div className="md:col-span-5">
              <label className="block text-[9px] text-[#00e5ff]/70 mb-1">
                TARGET INDUSTRY / NICHE
              </label>
              <input
                type="text"
                value={targetIndustry}
                onChange={(e) => setTargetIndustry(e.target.value)}
                placeholder="3PL warehouses, cosmetics & candle manufacturers"
                className="w-full bg-[#03080a] border border-[#00e5ff]/40 px-3 py-2 text-xs text-white focus:outline-none focus:border-[#00e5ff]"
              />
            </div>
            <div className="md:col-span-3">
              <label className="block text-[9px] text-[#00e5ff]/70 mb-1">
                LOCATION / REGION
              </label>
              <input
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Southern California, Valencia, Los Angeles"
                className="w-full bg-[#03080a] border border-[#00e5ff]/40 px-3 py-2 text-xs text-white focus:outline-none focus:border-[#00e5ff]"
              />
            </div>
            <div className="md:col-span-1">
              <label className="block text-[9px] text-[#00e5ff]/70 mb-1">
                BATCH
              </label>
              <input
                type="number"
                min={1}
                max={8}
                value={batchSize}
                onChange={(e) => setBatchSize(Math.min(8, Math.max(1, Number(e.target.value) || 1)))}
                className="w-full bg-[#03080a] border border-[#00e5ff]/40 px-2 py-2 text-xs text-white focus:outline-none focus:border-[#00e5ff]"
              />
            </div>
            <label className="md:col-span-12 flex items-center gap-2 text-[11px] text-[#00e5ff]">
              <input
                type="checkbox"
                checked={autoSend}
                onChange={(event) => setAutoSend(event.target.checked)}
                className="accent-[#00e5ff]"
              />
              Auto-Approve &amp; Auto-Send verified leads (queues them; 1 email every 2 minutes, daily cap from B2B_DAILY_SEND_CAP, default 25)
            </label>
            <div className="md:col-span-3 flex items-end">
              <button
                type="submit"
                disabled={isScouting}
                className="w-full py-2 px-3 bg-[#00e5ff]/20 hover:bg-[#00e5ff]/35 border border-[#00e5ff] text-[#00e5ff] font-bold text-xs tracking-wider flex items-center justify-center gap-2 transition disabled:opacity-50 cursor-pointer box-glow-cyan"
              >
                {isScouting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    SCOUTING & DRAFTING...
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    SCOUT & DRAFT EMAIL BATCH
                  </>
                )}
              </button>
            </div>
            <label className="md:col-span-12 flex items-center gap-2 text-[11px] text-[#00e5ff]">
              <input
                type="checkbox"
                checked={verifiedOnly}
                onChange={(event) => setVerifiedOnly(event.target.checked)}
                className="accent-[#00e5ff]"
              />
              Only keep leads with verified emails
            </label>
          </form>

          {/* 3-Step Pipeline Tracker */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-[#00e5ff]/20 text-xs">
            <div className="flex items-center justify-between bg-[#040b0e] border border-[#00e5ff]/30 px-3 py-2">
              <div>
                <div className="text-[10px] text-[#00e5ff] font-bold">
                  01 LEAD SCOUT
                </div>
                <div className="text-[10px] text-white/65">
                  Indexed emails, site scrape, and Hunter. MX required.
                </div>
              </div>
              <span className="px-2 py-0.5 bg-[#00e5ff]/15 text-[#00e5ff] font-bold text-xs">
                {isScouting ? 'SCANNING' : 'READY'}
              </span>
            </div>

            <div className="flex items-center justify-between bg-[#040b0e] border border-[#ffb000]/45 px-3 py-2">
              <div>
                <div className="text-[10px] text-[#ffb000] font-bold">
                  02 PERSONALIZED PITCH
                </div>
                <div className="text-[10px] text-white/65">
                  5-min BaySight 3D demo cold email
                </div>
              </div>
              <span className="px-2 py-0.5 bg-[#ffb000]/20 text-[#ffb000] font-bold text-xs">
                {approvalQueue.length} QUEUED
              </span>
            </div>

            <div className="flex items-center justify-between bg-[#040b0e] border border-[#00ff66]/40 px-3 py-2">
              <div>
                <div className="text-[10px] text-[#00ff66] font-bold">
                  03 OUTREACH & DEAL TRACKER
                </div>
                <div className="text-[10px] text-white/65">
                  Resend dispatch + Mini CRM
                </div>
              </div>
              <span className="px-2 py-0.5 bg-[#00ff66]/20 text-[#00ff66] font-bold text-xs">
                {approvedDeals.length} ACTIVE
              </span>
            </div>
          </div>
        </div>

        {/* Two-Column Split: Approval Queue + Mini CRM Deal Tracker */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          {/* LEFT: Cold Outreach Approval Queue */}
          <div className="xl:col-span-7 space-y-3">
            <div className="flex items-center justify-between border-b border-[#ffb000]/35 pb-2">
              <h3 className="text-xs font-bold tracking-wider text-[#ffb000] flex items-center gap-2">
                <Mail className="w-4 h-4" />
                OUTREACH APPROVAL QUEUE ({approvalQueue.length} AWAITING HUMAN
                SIGN-OFF)
              </h3>
              <span className="text-[10px] text-white/55">
                Calls POST /api/agents/b2b-send
              </span>
            </div>

            {approvalQueue.length === 0 ? (
              <div className="border border-dashed border-[#00e5ff]/30 p-8 text-center text-xs text-white/60">
                Approval queue clear. Click{' '}
                <b className="text-[#00e5ff]">SCOUT & DRAFT EMAIL BATCH</b> above to
                search live companies and draft BaySight pitches.
              </div>
            ) : (
              <div className="space-y-3">
                {approvalQueue.map((lead) => {
                  const isEditing = editingId === lead.id && editDraft !== null;
                  const isSending = sendingLeadId === lead.id;
                  const currentEmail =
                    isEditing && editDraft ? editDraft.contactEmail : lead.contact_email;
                  const sendBlock = leadSendBlockReason(lead, currentEmail);
                  const sourceHref = [lead.source_url, lead.contact_page_url, lead.website_url].find(
                    (value) => typeof value === 'string' && /^https?:\/\//i.test(value)
                  );

                  return (
                    <div
                      key={lead.id}
                      className="bg-[#061014] border border-[#00e5ff]/35 p-4 space-y-3 hover:border-[#00e5ff]/70 transition"
                    >
                      {/* Prospect Header */}
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <Building2 className="w-4 h-4 text-[#00e5ff]" />
                            <span className="text-sm font-bold text-white">
                              {lead.company_name}
                            </span>
                            <span className="px-2 py-0.5 text-[10px] font-bold border border-[#00ff66]/45 bg-[#00ff66]/10 text-[#00ff66]">
                              {lead.deal_type === 'monthly'
                                ? `$${Number(lead.deal_value)}/mo MRR`
                                : `$${Number(lead.deal_value).toLocaleString()} ONE-TIME`}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#9be8ff]/80 mt-1">
                            <span className="flex items-center gap-1">
                              <UserCheck className="w-3.5 h-3.5" />
                              {lead.contact_name} • <b>{lead.contact_role}</b>
                            </span>
                            <span className="flex items-center gap-1">
                              <MapPin className="w-3.5 h-3.5" />
                              {lead.location}
                            </span>
                            {currentEmail.trim() ? (
                              <span className="text-[#00e5ff]">&lt;{currentEmail}&gt;</span>
                            ) : null}
                            {lead.is_verified_contact && lead.email_source ? (
                              <span className="px-1.5 py-0.5 border border-[#00ff66]/60 bg-[#00ff66]/10 text-[#00ff66] text-[10px] font-bold">
                                Verified ({lead.email_source})
                              </span>
                            ) : null}
                            {sendBlock && (
                              <span className="px-1.5 py-0.5 border border-[#ff4466]/60 bg-[#3a0a14] text-[#ff8fa3] text-[10px] font-bold">
                                {sendBlock}
                              </span>
                            )}
                          </div>
                        </div>

                        <span className="text-[10px] px-2 py-0.5 bg-[#00e5ff]/10 border border-[#00e5ff]/30 text-[#00e5ff]">
                          {lead.industry}
                        </span>
                      </div>

                      {/* Identified Warehouse Pain Point */}
                      <div className="bg-[#040a0d] border-l-2 border-[#ffb000] px-3 py-1.5 text-[11px]">
                        <span className="text-[#ffb000] font-bold">
                          PAIN POINT:{' '}
                        </span>
                        <span className="text-white/85">{lead.pain_point}</span>
                      </div>

                      {sourceHref && (
                        <a
                          href={sourceHref}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[10px] font-bold text-[#00e5ff] hover:underline break-all"
                        >
                          <ExternalLink className="w-3 h-3 shrink-0" />
                          Source URL
                        </a>
                      )}

                      {/* Drafted Email or Inline Editor */}
                      {isEditing && editDraft ? (
                        <div className="space-y-2 bg-[#030709] border border-[#00e5ff]/50 p-3">
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            <div>
                              <label className="block text-[9px] text-[#00e5ff]/75 mb-0.5">
                                RECIPIENT EMAIL
                              </label>
                              <input
                                type="email"
                                value={editDraft.contactEmail}
                                onChange={(e) =>
                                  setEditDraft({
                                    ...editDraft,
                                    contactEmail: e.target.value,
                                  })
                                }
                                className="w-full bg-[#050e12] border border-[#00e5ff]/40 px-2 py-1 text-xs text-white"
                              />
                            </div>
                            <div>
                              <label className="block text-[9px] text-[#00e5ff]/75 mb-0.5">
                                DEAL MODEL
                              </label>
                              <select
                                value={editDraft.dealType}
                                onChange={(e) => {
                                  const dt = e.target.value as DealType;
                                  setEditDraft({
                                    ...editDraft,
                                    dealType: dt,
                                    dealValue: dt === 'monthly' ? 399 : 3800,
                                  });
                                }}
                                className="w-full bg-[#050e12] border border-[#00e5ff]/40 px-2 py-1 text-xs text-white"
                              >
                                <option value="monthly">
                                  Monthly ($199–$499/mo)
                                </option>
                                <option value="one_time">
                                  One-Time Build ($2,500–$5,000)
                                </option>
                              </select>
                            </div>
                            <div>
                              <label className="block text-[9px] text-[#00e5ff]/75 mb-0.5">
                                DEAL VALUE ($)
                              </label>
                              <input
                                type="number"
                                value={editDraft.dealValue}
                                onChange={(e) =>
                                  setEditDraft({
                                    ...editDraft,
                                    dealValue: Number(e.target.value) || 0,
                                  })
                                }
                                className="w-full bg-[#050e12] border border-[#00e5ff]/40 px-2 py-1 text-xs text-white"
                              />
                            </div>
                          </div>

                          <div>
                            <label className="block text-[9px] text-[#00e5ff]/75 mb-0.5">
                              SUBJECT LINE
                            </label>
                            <input
                              type="text"
                              value={editDraft.emailSubject}
                              onChange={(e) =>
                                setEditDraft({
                                  ...editDraft,
                                  emailSubject: e.target.value,
                                })
                              }
                              className="w-full bg-[#050e12] border border-[#00e5ff]/40 px-2.5 py-1.5 text-xs text-white"
                            />
                          </div>

                          <div>
                            <label className="block text-[9px] text-[#00e5ff]/75 mb-0.5">
                              COLD EMAIL BODY
                            </label>
                            <textarea
                              rows={6}
                              value={editDraft.emailBody}
                              onChange={(e) =>
                                setEditDraft({
                                  ...editDraft,
                                  emailBody: e.target.value,
                                })
                              }
                              className="w-full bg-[#050e12] border border-[#00e5ff]/40 p-2.5 text-xs text-[#d8ffd8] font-mono"
                            />
                          </div>

                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingId(null);
                                setEditDraft(null);
                              }}
                              className="px-2.5 py-1 text-[10px] border border-white/25 text-white/70 cursor-pointer"
                            >
                              CANCEL
                            </button>
                            <button
                              type="button"
                              onClick={() => saveEditOnly(lead.id)}
                              className="px-2.5 py-1 text-[10px] border border-[#00e5ff] bg-[#00e5ff]/20 text-[#00e5ff] font-bold cursor-pointer"
                            >
                              SAVE DRAFT
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="bg-[#03080a] border border-[#00e5ff]/20 p-3 space-y-1.5">
                          <div className="text-xs font-bold text-[#00e5ff]">
                            SUBJ: {lead.email_subject}
                          </div>
                          <pre className="whitespace-pre-wrap font-mono text-[11px] text-[#d8ffd8]/90 leading-relaxed">
                            {lead.email_body}
                          </pre>
                        </div>
                      )}

                      {/* Action Buttons */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={isSending || Boolean(sendBlock)}
                            title={sendBlock || 'Approve and send'}
                            onClick={() => handleSend(lead)}
                            className="px-3.5 py-1.5 bg-[#00ff66]/20 hover:bg-[#00ff66]/35 border border-[#00ff66] text-[#00ff66] text-xs font-bold flex items-center gap-1.5 transition cursor-pointer box-glow-green disabled:opacity-50 disabled:cursor-not-allowed"
                          >
                            {isSending ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Send className="w-3.5 h-3.5" />
                            )}
                            APPROVE & SEND
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              isEditing
                                ? setEditingId(null)
                                : startEditing(lead)
                            }
                            className="px-3 py-1.5 bg-[#00e5ff]/10 hover:bg-[#00e5ff]/25 border border-[#00e5ff]/50 text-[#00e5ff] text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            EDIT PITCH
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => onRejectLead(lead.id)}
                          className="px-2.5 py-1.5 border border-[#ff4466]/45 hover:bg-[#ff4466]/20 text-[#ff6680] text-xs font-bold flex items-center gap-1 transition cursor-pointer"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          REJECT
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* RIGHT: Mini CRM Deal Tracker */}
          <div className="xl:col-span-5 space-y-3">
            <div className="flex items-center justify-between border-b border-[#00ff66]/35 pb-2">
              <h3 className="text-xs font-bold tracking-wider text-[#00ff66] flex items-center gap-2">
                <DollarSign className="w-4 h-4" />
                MINI CRM DEAL TRACKER ({approvedDeals.length + dripQueue.length} DEALS)
              </h3>
              <span className="text-[10px] text-[#00ff66]/75">
                Live Revenue Sync
              </span>
            </div>

            <div className="space-y-3">
              {CRM_STAGES.map((stageName) => {
                const stageLeads = [
                  ...approvedDeals.filter((d) => d.stage === stageName),
                  ...(stageName === 'Queued' ? dripQueue : []),
                ];
                const isWon = stageName.startsWith('Closed Won');

                return (
                  <div
                    key={stageName}
                    className={`border p-3 space-y-2 ${
                      isWon
                        ? 'bg-[#06160c] border-[#00ff66]/50'
                        : 'bg-[#050e11] border-[#00e5ff]/25'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span
                        className={`text-[11px] font-bold tracking-wider flex items-center gap-1.5 ${
                          isWon ? 'text-[#00ff66]' : 'text-[#00e5ff]'
                        }`}
                      >
                        {isWon && <CheckCircle2 className="w-3.5 h-3.5" />}
                        {stageName.toUpperCase()}
                      </span>
                      <span className="text-[10px] px-1.5 py-0.5 bg-white/10 text-white font-bold">
                        {stageLeads.length}
                      </span>
                    </div>

                    {stageLeads.length === 0 ? (
                      <div className="text-[10px] text-white/35 italic">
                        No deals in this stage
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {stageLeads.map((deal) => {
                          const nextStage = getNextStage(deal.stage);
                          return (
                            <div
                              key={deal.id}
                              className="bg-[#030809] border border-white/15 p-2.5 flex flex-col gap-2"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div>
                                  <div className="text-xs font-bold text-white">
                                    {deal.company_name}
                                  </div>
                                  <div className="text-[10px] text-white/60">
                                    {deal.contact_name} ({deal.contact_role})
                                  </div>
                                </div>
                                <span className="text-xs font-bold text-[#00ff66] shrink-0">
                                  {deal.stage === 'Closed Won: Monthly' ||
                                  (deal.deal_type === 'monthly' &&
                                    deal.stage !== 'Closed Won: One-Time')
                                    ? `$${Number(deal.deal_value)}/mo`
                                    : `$${Number(deal.deal_value).toLocaleString()}`}
                                </span>
                              </div>

                              <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1 border-t border-white/10">
                                <select
                                  value={deal.stage}
                                  onChange={(e) => {
                                    const newStage = e.target
                                      .value as LeadStage;
                                    const updatedDealType: DealType =
                                      newStage === 'Closed Won: Monthly'
                                        ? 'monthly'
                                        : newStage === 'Closed Won: One-Time'
                                          ? 'one_time'
                                          : deal.deal_type;
                                    const adjustedVal =
                                      newStage === 'Closed Won: Monthly' &&
                                      deal.deal_value > 1000
                                        ? 399
                                        : newStage === 'Closed Won: One-Time' &&
                                            deal.deal_value < 1000
                                          ? 3800
                                          : deal.deal_value;

                                    onUpdateLead(
                                      deal.id,
                                      {
                                        stage: newStage,
                                        deal_type: updatedDealType,
                                        deal_value: adjustedVal,
                                      },
                                      `Moved ${deal.company_name} -> [${newStage}]`
                                    );
                                  }}
                                  className="bg-[#061114] border border-[#00e5ff]/35 text-[10px] text-[#d8ffd8] px-1.5 py-1 cursor-pointer"
                                >
                                  {CRM_STAGES.map((s) => (
                                    <option key={s} value={s}>
                                      {s}
                                    </option>
                                  ))}
                                </select>

                                {nextStage && !isWon && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onUpdateLead(
                                        deal.id,
                                        { stage: nextStage },
                                        `Advanced ${deal.company_name} -> [${nextStage}]`
                                      )
                                    }
                                    className="px-2 py-1 bg-[#00e5ff]/15 hover:bg-[#00e5ff]/30 border border-[#00e5ff]/45 text-[#00e5ff] text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                                  >
                                    ADVANCE
                                    <ArrowRight className="w-3 h-3" />
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
