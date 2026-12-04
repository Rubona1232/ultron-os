'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { PipelineItem } from '@/types/ultron';
import {
  ART_STYLE_PRESETS,
  artworkFamily,
  defaultTransparent,
  type ArtStyleId,
  type ImageModelChoice,
  type ImageQuality,
  type MerchArtSettings,
} from '@/lib/etsy-art';
import {
  SUNDAY_STEM_CATALOG,
  SUNDAY_STEM_DROP_ONE,
  evaluateSundayStemMargin,
  formatMoney,
  formatRetail,
  getSundayStemProduct,
} from '@/lib/sunday-stem';
import {
  CheckCircle2,
  ExternalLink,
  Loader2,
  PackageCheck,
  RefreshCw,
  ShoppingBag,
  Sparkles,
  Tag,
  UploadCloud,
  X,
  XCircle,
} from 'lucide-react';

interface EtsyGenerateRequest extends MerchArtSettings {
  niche: string;
  productType: string;
  drop?: boolean;
}

const CHECKERBOARD: React.CSSProperties = {
  backgroundColor: '#2c2c2c',
  backgroundImage:
    'linear-gradient(45deg, #3d3d3d 25%, transparent 25%), linear-gradient(-45deg, #3d3d3d 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #3d3d3d 75%), linear-gradient(-45deg, transparent 75%, #3d3d3d 75%)',
  backgroundSize: '16px 16px',
  backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0',
};

interface EtsyTerminalProps {
  items: PipelineItem[];
  roomRevenue: number;
  onClose: () => void;
  onGenerateBatch: (request: EtsyGenerateRequest) => Promise<void>;
  onRunDailyDrop: () => Promise<void>;
  onPublishItem: (item: PipelineItem) => Promise<void>;
  onRegenerateImage: (
    item: PipelineItem,
    request: MerchArtSettings & { reusePrompt?: boolean }
  ) => Promise<void>;
  onRejectItem: (itemId: string) => void;
}

const RITUAL_NOTES = [
  'Pets and the first iced coffee',
  'Pilates, then something sweet',
  'A weekend that is fully booked',
  'Cancelled plans, houseplants, early night',
  'Matcha, a paperback, and the couch',
];

function EtsyArtwork({ item }: { item: PipelineItem }) {
  const [src, setSrc] = useState(item.image_url || '');

  useEffect(() => {
    if (item.image_url) {
      setSrc(item.image_url);
      return;
    }
    if (src) return;
    let cancelled = false;
    fetch(`/api/agents/pipeline-image?id=${encodeURIComponent(item.id)}`)
      .then((response) => response.json())
      .then((body: { image_url?: string }) => {
        if (!cancelled && body.image_url) setSrc(body.image_url);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [item.id, item.image_url, src]);

  if (!src) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={item.title} className="w-full h-full object-contain" />
  );
}

export default function EtsyTerminal({
  items,
  roomRevenue,
  onClose,
  onGenerateBatch,
  onRunDailyDrop,
  onPublishItem,
  onRegenerateImage,
  onRejectItem,
}: EtsyTerminalProps) {
  const [productType, setProductType] = useState(SUNDAY_STEM_CATALOG[0].id);
  const [ritualNote, setRitualNote] = useState(RITUAL_NOTES[0]);
  const [styleId, setStyleId] = useState<ArtStyleId>('editorial-botanical');
  const [artDirection, setArtDirection] = useState('');
  const [quality, setQuality] = useState<ImageQuality>('medium');
  const [model, setModel] = useState<ImageModelChoice>('flare');
  const [transparent, setTransparent] = useState(true);
  const [busy, setBusy] = useState<'idle' | 'forge' | 'drop' | 'daily'>('idle');
  const [publishingId, setPublishingId] = useState<string | null>(null);
  const [regeneratingId, setRegeneratingId] = useState<string | null>(null);
  const [publishError, setPublishError] = useState<string | null>(null);
  const [artError, setArtError] = useState<string | null>(null);

  const selectedProduct =
    getSundayStemProduct(productType) ?? SUNDAY_STEM_CATALOG[0];
  const selectedMargin = evaluateSundayStemMargin(
    selectedProduct.retail,
    selectedProduct.maxCostCeiling
  );
  const artSettings: MerchArtSettings = {
    styleId,
    artDirection,
    quality,
    model,
    transparent,
  };

  useEffect(() => {
    setTransparent(defaultTransparent(artworkFamily(selectedProduct)));
  }, [selectedProduct]);

  const pendingItems = useMemo(
    () => items.filter((i) => i.status === 'needs_approval'),
    [items]
  );

  const publishedItems = useMemo(
    () => items.filter((i) => i.status === 'published' || i.status === 'pushed'),
    [items]
  );

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy !== 'idle') return;
    setBusy('forge');
    setArtError(null);
    try {
      await onGenerateBatch({
        niche: ritualNote,
        productType: selectedProduct.id,
        ...artSettings,
      });
    } catch (error) {
      setArtError(error instanceof Error ? error.message : 'Artwork generation failed.');
    } finally {
      setBusy('idle');
    }
  };

  const handleQueueDrop = async () => {
    if (busy !== 'idle') return;
    setBusy('drop');
    setArtError(null);
    try {
      await onGenerateBatch({
        niche: ritualNote,
        productType: selectedProduct.id,
        drop: true,
        ...artSettings,
      });
    } catch (error) {
      setArtError(error instanceof Error ? error.message : 'Artwork generation failed.');
    } finally {
      setBusy('idle');
    }
  };

  const handleRegenerateImage = async (item: PipelineItem, upgrade: boolean) => {
    setRegeneratingId(item.id);
    setArtError(null);
    try {
      await onRegenerateImage(item, {
        ...artSettings,
        quality: upgrade ? 'high' : quality,
        reusePrompt: upgrade,
      });
    } catch (error) {
      setArtError(error instanceof Error ? error.message : 'Image regeneration failed.');
    } finally {
      setRegeneratingId(null);
    }
  };

  const handlePublish = async (item: PipelineItem) => {
    setPublishingId(item.id);
    setPublishError(null);
    try {
      await onPublishItem(item);
    } catch (error) {
      setPublishError(
        error instanceof Error && error.message.trim()
          ? error.message
          : 'Printify push failed.'
      );
    } finally {
      setPublishingId(null);
    }
  };

  const printifyHref = (item: PipelineItem) => {
    const saved = item.metadata?.printify_product_url;
    if (saved) return saved;
    const id = item.external_id;
    if (!id || id.startsWith('ptfy_')) return null;
    return `https://printify.com/app/store/products/${encodeURIComponent(id)}`;
  };

  return (
    <div className="absolute inset-0 z-40 bg-[#050a05]/96 backdrop-blur-sm flex flex-col overflow-hidden border-2 border-[#00ff9d]/60 box-glow-green">
      <div className="px-5 py-3 bg-[#04120c] border-b border-[#00ff9d]/40 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 border border-[#00ff9d] bg-[#00ff9d]/15 flex items-center justify-center">
            <ShoppingBag className="w-5 h-5 text-[#00ff9d]" />
          </div>
          <div>
            <h2 className="text-sm sm:text-base font-bold tracking-wider text-[#00ff9d] glow-green">
              ETSY COMMERCE BAY // SUNDAY & STEM
            </h2>
            <p className="text-[11px] text-[#c2ffe6]/75">
              Little luxuries for your everyday rituals · Artwork forge · 45%
              margin guardrail · Printify drafts
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="px-3 py-1 bg-[#061a11] border border-[#00ff9d]/40 text-right">
            <div className="text-[9px] text-[#00ff9d]/75">BAY ECOM REVENUE</div>
            <div className="text-sm font-bold text-[#00ff9d]">
              ${roomRevenue.toLocaleString()}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 border border-[#00ff9d]/50 hover:bg-[#00ff9d]/20 text-[#00ff9d] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <X className="w-4 h-4" />
            CLOSE [ESC]
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto ultron-scroll p-4 lg:p-5 space-y-5">
        {(publishError || artError) && (
          <div
            role="alert"
            className="border border-[#ff4466] bg-[#3a0a14] px-3 py-2 text-xs text-[#ff8fa3] whitespace-pre-wrap"
          >
            {publishError || artError}
          </div>
        )}
        <div className="bg-[#06130e] border border-[#00ff9d]/35 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#00ff9d] tracking-wider">
              SUNDAY & STEM PRODUCTION
            </span>
            <div className="flex flex-wrap gap-1.5">
              {RITUAL_NOTES.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setRitualNote(preset)}
                  className="px-2 py-0.5 text-[10px] border border-[#00ff9d]/30 bg-[#00ff9d]/10 hover:bg-[#00ff9d]/25 text-[#00ff9d] cursor-pointer"
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5">
            <label className="lg:col-span-7 block">
              <span className="block text-[10px] font-bold tracking-wider text-[#00ff9d]/80 mb-1">
                PRODUCT TYPE
              </span>
              <select
                value={selectedProduct.id}
                onChange={(e) => setProductType(e.target.value)}
                className="w-full bg-[#030906] border border-[#00ff9d]/40 px-3 py-2 text-xs text-white focus:outline-none focus:border-[#00ff9d]"
              >
                {SUNDAY_STEM_CATALOG.map((product) => (
                  <option key={product.id} value={product.id}>
                    {product.name} — {formatRetail(product.retail)}
                  </option>
                ))}
              </select>
            </label>
            <div className="lg:col-span-5 bg-[#040b08] border border-[#00ff9d]/30 px-3 py-2 flex flex-col justify-center">
              <div className="text-[10px] font-bold text-[#00ff9d]">
                {formatRetail(selectedMargin.price)} RETAIL · CEILING{' '}
                {formatMoney(selectedMargin.maxCostCeiling)}
              </div>
              <div className="text-[10px] text-white/65 mt-0.5">
                Est. margin {formatMoney(selectedMargin.margin)} (
                {(selectedMargin.contribution * 100).toFixed(1)}% vs 45% target)
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-2.5">
            <label className="block">
              <span className="block text-[10px] font-bold tracking-wider text-[#00ff9d]/80 mb-1">
                STYLE
              </span>
              <select
                value={styleId}
                onChange={(e) => setStyleId(e.target.value as ArtStyleId)}
                className="w-full bg-[#030906] border border-[#00ff9d]/40 px-3 py-2 text-xs text-white focus:outline-none focus:border-[#00ff9d]"
              >
                {ART_STYLE_PRESETS.map((preset) => (
                  <option key={preset.id} value={preset.id}>
                    {preset.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="block text-[10px] font-bold tracking-wider text-[#00ff9d]/80 mb-1">
                QUALITY
              </span>
              <select
                value={quality}
                onChange={(e) => setQuality(e.target.value as ImageQuality)}
                className="w-full bg-[#030906] border border-[#00ff9d]/40 px-3 py-2 text-xs text-white focus:outline-none focus:border-[#00ff9d]"
              >
                <option value="low">Draft (Low · ~$0.02)</option>
                <option value="medium">Print Ready (Medium · ~$0.04)</option>
                <option value="high">Hero (High)</option>
              </select>
            </label>
            <label className="block">
              <span className="block text-[10px] font-bold tracking-wider text-[#00ff9d]/80 mb-1">
                MODEL
              </span>
              <select
                value={model}
                onChange={(e) => setModel(e.target.value as ImageModelChoice)}
                className="w-full bg-[#030906] border border-[#00ff9d]/40 px-3 py-2 text-xs text-white focus:outline-none focus:border-[#00ff9d]"
              >
                <option value="flare">Flare (Fast · Default)</option>
                <option value="sunburst">Sunburst (Detailed)</option>
              </select>
            </label>
            <label className="flex items-end gap-2 px-1 pb-2 text-xs text-[#00ff9d]">
              <input
                type="checkbox"
                checked={transparent}
                onChange={(e) => setTransparent(e.target.checked)}
                className="accent-[#00ff9d]"
              />
              Transparent PNG
            </label>
          </div>

          <label className="block">
            <span className="block text-[10px] font-bold tracking-wider text-[#00ff9d]/80 mb-1">
              ART DIRECTION / CUSTOM IDEA
            </span>
            <input
              type="text"
              value={artDirection}
              onChange={(e) => setArtDirection(e.target.value)}
              placeholder={
                styleId === 'custom'
                  ? 'Describe the style, subject, and mood'
                  : 'Optional note layered on the selected preset'
              }
              className="w-full bg-[#030906] border border-[#00ff9d]/40 px-3 py-2 text-xs text-white focus:outline-none focus:border-[#00ff9d]"
            />
          </label>

          <form
            onSubmit={handleGenerate}
            className="grid grid-cols-1 md:grid-cols-12 gap-2.5"
          >
            <div className="md:col-span-8">
              <input
                type="text"
                value={ritualNote}
                onChange={(e) => setRitualNote(e.target.value)}
                placeholder="Ritual note for the next Sunday & Stem concept"
                className="w-full bg-[#030906] border border-[#00ff9d]/40 px-3 py-2 text-xs text-white focus:outline-none focus:border-[#00ff9d]"
              />
            </div>
            <div className="md:col-span-4 space-y-2">
              <button
                type="button"
                disabled={busy !== 'idle'}
                onClick={async () => {
                  if (busy !== 'idle') return;
                  setBusy('daily');
                  setArtError(null);
                  try {
                    await onRunDailyDrop();
                  } catch (error) {
                    setArtError(
                      error instanceof Error && error.message.trim()
                        ? error.message
                        : 'Daily 5-pack failed.'
                    );
                  } finally {
                    setBusy('idle');
                  }
                }}
                className="w-full py-2 px-3 bg-[#00ff9d] hover:bg-[#b8ffdf] text-[#04120c] font-bold text-xs flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {busy === 'daily' ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    RUNNING DAILY 5-PACK...
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    RUN DAILY 5-PACK NOW
                  </>
                )}
              </button>
              <button
                type="submit"
                disabled={busy !== 'idle'}
                className="w-full py-2 px-3 bg-[#00ff9d]/20 hover:bg-[#00ff9d]/35 border border-[#00ff9d] text-[#00ff9d] font-bold text-xs flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {busy === 'forge' ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    FORGING DESIGNS...
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    FORGE POD BATCH
                  </>
                )}
              </button>
            </div>
          </form>

          <div className="space-y-2 pt-2 border-t border-[#00ff9d]/20">
            <div className="text-[10px] font-bold tracking-wider text-[#ffb000]">
              LAUNCH DROP #1
            </div>
            <button
              type="button"
              onClick={handleQueueDrop}
              disabled={busy !== 'idle'}
              className="w-full py-2.5 px-3 bg-[#00ff9d] hover:bg-[#b8ffdf] text-[#04120c] font-bold text-xs flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {busy === 'drop' ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  QUEUING DROP #1...
                </>
              ) : (
                <>QUEUE DROP #1 (5 ITEMS)</>
              )}
            </button>
            <ol className="grid grid-cols-1 md:grid-cols-2 gap-1.5 text-[10px] text-white/70">
              {SUNDAY_STEM_DROP_ONE.map((concept, index) => {
                const product = getSundayStemProduct(concept.productId);
                return (
                  <li key={concept.slogan} className="leading-relaxed">
                    <span className="text-[#00ff9d]">
                      {index + 1}. {product?.shortLabel} (
                      {formatRetail(product?.retail || 0)})
                    </span>
                    {' — '}“{concept.slogan}”
                  </li>
                );
              })}
            </ol>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-[#00ff9d]/20 text-xs">
            <div className="bg-[#040b08] border border-[#00ff9d]/30 px-3 py-2 flex items-center justify-between">
              <div>
                <div className="text-[10px] font-bold text-[#00ff9d]">
                  01 RITUAL SCAN
                </div>
                <div className="text-[10px] text-white/60">
                  Pets, matcha, reading, pilates
                </div>
              </div>
              <span className="text-[10px] font-bold text-[#00ff9d]">ACTIVE</span>
            </div>
            <div className="bg-[#040b08] border border-[#ffb000]/45 px-3 py-2 flex items-center justify-between">
              <div>
                <div className="text-[10px] font-bold text-[#ffb000]">
                  02 DESIGN FORGE
                </div>
                <div className="text-[10px] text-white/60">
                  Serif type + one line focal
                </div>
              </div>
              <span className="text-[10px] font-bold text-[#ffb000]">
                {pendingItems.length} QUEUED
              </span>
            </div>
            <div className="bg-[#040b08] border border-[#00e5ff]/40 px-3 py-2 flex items-center justify-between">
              <div>
                <div className="text-[10px] font-bold text-[#00e5ff]">
                  03 PRINTIFY PUBLISHER
                </div>
                <div className="text-[10px] text-white/60">
                  45% margin check, then draft
                </div>
              </div>
              <span className="text-[10px] font-bold text-[#00e5ff]">
                {publishedItems.length} LIVE
              </span>
            </div>
          </div>
        </div>

        <div className="space-y-3">
          <h3 className="text-xs font-bold tracking-wider text-[#ffb000]">
            SUNDAY & STEM APPROVAL GRID ({pendingItems.length} DRAFTS READY FOR
            PRINTIFY)
          </h3>

          {pendingItems.length === 0 ? (
            <div className="border border-dashed border-[#00ff9d]/30 p-8 text-center text-xs text-white/60">
              No Sunday & Stem drafts waiting. Use{' '}
              <b className="text-[#00ff9d]">QUEUE DROP #1 (5 ITEMS)</b> to load
              the starter collection.
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {pendingItems.map((item) => {
                const isPublishing = publishingId === item.id;
                const isRegenerating = regeneratingId === item.id;
                const transparentPreview = item.metadata?.imageBackground === 'transparent';
                const price = item.metadata?.price;
                const ceiling = item.metadata?.maxCostCeiling;
                const margin = item.metadata?.margin;
                const contribution = item.metadata?.contribution;
                return (
                  <div
                    key={item.id}
                    className="bg-[#05110c] border border-[#00ff9d]/35 p-4 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-3">
                      <div
                        className="w-full aspect-[4/3] border border-[#00ff9d]/25 overflow-hidden relative"
                        style={transparentPreview ? CHECKERBOARD : { backgroundColor: '#F5F0E7' }}
                      >
                        <EtsyArtwork item={item} />
                        <div className="absolute top-2 right-2 px-2 py-0.5 bg-[#050a05]/90 border border-[#00ff9d]/50 text-[10px] font-bold text-[#00ff9d]">
                          {price != null ? formatMoney(price) : '$0.00'}
                          {ceiling != null ? ` · ceiling ${formatMoney(ceiling)}` : ''}
                          {margin != null
                            ? ` · +${formatMoney(margin)}`
                            : ''}
                          {contribution != null
                            ? ` (${(contribution * 100).toFixed(1)}%)`
                            : ''}
                        </div>
                      </div>

                      <div>
                        <div className="text-[10px] text-[#00ff9d]/75 uppercase">
                          {item.niche} •{' '}
                          {item.metadata?.blueprint || 'Sunday & Stem'}
                        </div>
                        <h4 className="text-sm font-bold text-white mt-0.5">
                          {item.title}
                        </h4>
                        <p className="text-xs text-white/75 mt-1 leading-relaxed">
                          {item.description}
                        </p>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {item.seo_tags.map((tag) => (
                          <span
                            key={tag}
                            className="px-1.5 py-0.5 text-[10px] bg-[#00ff9d]/10 border border-[#00ff9d]/25 text-[#00ff9d] flex items-center gap-1"
                          >
                            <Tag className="w-2.5 h-2.5" />
                            {tag}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={isPublishing}
                          onClick={() => handlePublish(item)}
                          className="px-3 py-1.5 bg-[#00ff66]/20 hover:bg-[#00ff66]/35 border border-[#00ff66] text-[#00ff66] text-xs font-bold flex items-center gap-1.5 cursor-pointer box-glow-green disabled:opacity-50"
                        >
                          {isPublishing ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <UploadCloud className="w-3.5 h-3.5" />
                          )}
                          APPROVE & PUSH TO PRINTIFY
                        </button>

                        <button
                          type="button"
                          disabled={isRegenerating || busy !== 'idle'}
                          onClick={() => handleRegenerateImage(item, false)}
                          className="px-2.5 py-1.5 border border-[#00e5ff]/45 hover:bg-[#00e5ff]/20 text-[#00e5ff] text-xs font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          {isRegenerating ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <RefreshCw className="w-3.5 h-3.5" />
                          )}
                          REGENERATE IMAGE
                        </button>
                        <button
                          type="button"
                          disabled={isRegenerating || busy !== 'idle'}
                          onClick={() => handleRegenerateImage(item, true)}
                          className="px-2.5 py-1.5 border border-[#ffb000]/55 hover:bg-[#ffb000]/20 text-[#ffb000] text-xs font-bold cursor-pointer disabled:opacity-50"
                        >
                          UPGRADE TO HIGH QUALITY
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => onRejectItem(item.id)}
                        className="px-2.5 py-1.5 border border-[#ff4466]/45 hover:bg-[#ff4466]/20 text-[#ff6680] text-xs font-bold flex items-center gap-1 cursor-pointer"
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

        {publishedItems.length > 0 && (
          <div className="space-y-2 pt-2 border-t border-[#00ff9d]/25">
            <h3 className="text-xs font-bold text-[#00ff9d] flex items-center gap-1.5">
              <PackageCheck className="w-4 h-4" />
              PUBLISHED TO PRINTIFY SHOP ({publishedItems.length})
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {publishedItems.map((pub) => {
                const href = printifyHref(pub);
                const shopTitle = pub.metadata?.printify_shop_title;
                const shopId = pub.metadata?.printify_shop_id;
                return (
                  <div
                    key={pub.id}
                    className="bg-[#04110b] border border-[#00ff9d]/40 p-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white">
                        {pub.title}
                      </div>
                      <div className="text-[10px] text-[#00ff9d] mt-0.5 break-all">
                        Printify Draft ID: <b>{pub.external_id || 'not created'}</b>
                      </div>
                      {shopTitle && (
                        <div className="text-[10px] text-white/70 mt-0.5">
                          Store: {shopTitle}
                          {shopId ? ` (Shop ID: ${shopId})` : ''}
                        </div>
                      )}
                      {href && (
                        <a
                          href={href}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-1.5 inline-flex items-center gap-1 text-[10px] font-bold text-[#00e5ff] hover:underline"
                        >
                          <ExternalLink className="w-3 h-3" />
                          Open in Printify
                        </a>
                      )}
                    </div>
                    <span className="px-2 py-1 bg-[#00ff66]/20 text-[#00ff66] text-[10px] font-bold flex items-center gap-1 shrink-0">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      SYNCED
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
