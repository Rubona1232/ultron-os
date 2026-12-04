import { NextRequest, NextResponse } from 'next/server';
import { getAdminSupabase, isServerLiveMode } from '@/lib/supabase';
import {
  buildPrintifyImageUpload,
  getPrintifyApiToken,
  getPrintifyShopId,
  isPrintifyResourceId,
  listPrintifyShops,
  logPrintifyCredentialSource,
  printifyDraftUrl,
  printifyJson,
  resolvePrintifyDraftSetup,
  retailPriceCents,
  shopMismatchError,
} from '@/lib/printify';
import {
  evaluateSundayStemMargin,
  formatMarginActivityMessage,
  matchSundayStemProduct,
  readMoney,
  type MarginCheck,
} from '@/lib/sunday-stem';
import { PipelineItemMetadata, ROOM_IDS } from '@/types/ultron';

export const maxDuration = 60;

type AdminClient = NonNullable<ReturnType<typeof getAdminSupabase>>;

async function recordPrintifyFailure(supabase: AdminClient, message: string) {
  const { data: log } = await supabase
    .from('activity_logs')
    .insert({
      id: crypto.randomUUID(),
      room_id: ROOM_IDS['etsy-commerce'],
      agent_name: 'PRINT-SYNC',
      level: 'error',
      message,
    })
    .select()
    .single();
  return log;
}

interface PublishBody {
  itemId?: string;
  title?: string;
  price?: number;
  blueprint?: string;
  productId?: string;
  maxCostCeiling?: number;
  estimatedCost?: number;
}

function asMetadata(value: unknown): PipelineItemMetadata {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as PipelineItemMetadata;
  }
  return {};
}

function resolveMargin(meta: PipelineItemMetadata, body: PublishBody, title?: string) {
  const product = matchSundayStemProduct([
    meta.productId,
    body.productId,
    meta.blueprint,
    body.blueprint,
    meta.slogan,
    title,
    body.title,
  ]);
  const price = readMoney(meta.price) ?? readMoney(body.price) ?? product?.retail;
  const maxCostCeiling =
    readMoney(meta.maxCostCeiling) ??
    readMoney(body.maxCostCeiling) ??
    product?.maxCostCeiling;
  const estimatedCost = readMoney(meta.estimatedCost) ?? readMoney(body.estimatedCost);

  if (!price || !maxCostCeiling) {
    return { product, check: undefined as MarginCheck | undefined };
  }

  return {
    product,
    check: evaluateSundayStemMargin(price, maxCostCeiling, estimatedCost),
  };
}

function printifyResourceId(body: unknown): string | null {
  if (!body || typeof body !== 'object') return null;
  const id = (body as { id?: unknown }).id;
  return isPrintifyResourceId(id) ? id.trim() : null;
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => ({}))) as PublishBody;
    const { itemId, title } = body;

    if (!itemId) {
      return NextResponse.json({ ok: false, error: 'Missing itemId' }, { status: 400 });
    }

    if (!isServerLiveMode()) {
      const { check } = resolveMargin({}, body, title);
      const blocked = !check?.pass;
      const externalId = blocked ? null : `ptfy_draft_${Date.now().toString(36)}`;
      const message = formatMarginActivityMessage({
        title: title || 'Sunday & Stem draft',
        check,
        externalId,
        blocked,
      });
      const log = {
        id: crypto.randomUUID(),
        room_id: ROOM_IDS['etsy-commerce'],
        agent_name: 'PRINT-SYNC',
        level: blocked ? 'warn' : 'success',
        message,
        created_at: new Date().toISOString(),
      };

      if (blocked) {
        return NextResponse.json(
          {
            mode: 'DEMO',
            ok: false,
            blocked: true,
            itemId,
            margin: check,
            error: message,
            log,
          },
          { status: 422 }
        );
      }

      return NextResponse.json({
        mode: 'DEMO',
        ok: true,
        itemId,
        externalId,
        status: 'published',
        margin: check,
        log,
      });
    }

    logPrintifyCredentialSource();
    const supabase = getAdminSupabase();
    if (!supabase) {
      return NextResponse.json(
        {
          ok: false,
          error:
            'Supabase admin client is unavailable. Set SUPABASE_SERVICE_ROLE_KEY so Printify drafts are not blocked by RLS.',
        },
        { status: 500 }
      );
    }

    const { data: item, error: fetchError } = await supabase
      .from('pipeline_items')
      .select('*')
      .eq('id', itemId)
      .single();

    if (fetchError || !item) {
      return NextResponse.json(
        { ok: false, error: fetchError?.message || 'Pipeline item not found' },
        { status: 404 }
      );
    }

    const meta = asMetadata(item.metadata);
    const itemTitle = item.title || title || 'Sunday & Stem draft';
    const { product, check } = resolveMargin(meta, body, itemTitle);

    if (!check || !check.pass) {
      const message = formatMarginActivityMessage({
        title: itemTitle,
        check,
        blocked: true,
      });
      const logId = crypto.randomUUID();
      const { data: log } = await supabase
        .from('activity_logs')
        .insert({
          id: logId,
          room_id: ROOM_IDS['etsy-commerce'],
          agent_name: 'PRINT-SYNC',
          level: 'warn',
          message,
        })
        .select()
        .single();

      return NextResponse.json(
        {
          mode: 'LIVE',
          ok: false,
          blocked: true,
          itemId,
          margin: check,
          error: message,
          log,
        },
        { status: 422 }
      );
    }

    const token = getPrintifyApiToken();
    if (!token) {
      return NextResponse.json(
        {
          ok: false,
          error:
            'PRINTIFY_API_TOKEN is missing or empty. Add PRINTIFY_API_TOKEN to .env.local. No Printify draft was created.',
        },
        { status: 500 }
      );
    }

    const shopsResult = await listPrintifyShops(token);
    if (!shopsResult.ok) {
      return NextResponse.json(
        {
          ok: false,
          error: shopsResult.error || 'PRINTIFY_API_TOKEN was rejected by Printify.',
        },
        { status: shopsResult.status === 401 || shopsResult.status === 403 ? shopsResult.status : 502 }
      );
    }

    const configuredShopId = getPrintifyShopId();
    const shop = shopsResult.shops.find((entry) => entry.id === configuredShopId);
    if (!shop) {
      return NextResponse.json(
        { ok: false, error: shopMismatchError(configuredShopId, shopsResult.shops) },
        { status: 400 }
      );
    }

    const productType =
      product?.name ||
      (typeof meta.blueprint === 'string' && meta.blueprint.trim()) ||
      (typeof body.blueprint === 'string' && body.blueprint.trim()) ||
      itemTitle;

    let setup;
    try {
      setup = await resolvePrintifyDraftSetup(
        productType,
        retailPriceCents(productType, check.price)
      );
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'Printify catalog lookup failed.';
      const mapped = reason.startsWith('No Printify blueprint');
      const message = mapped
        ? `${reason}, so no draft was created in ${shop.title}.`
        : reason;
      const log = await recordPrintifyFailure(supabase, message);
      return NextResponse.json(
        { mode: 'LIVE', ok: false, error: message, log },
        { status: mapped || /blueprint/i.test(reason) ? 422 : 502 }
      );
    }

    let uploadedImageId: string | null = null;
    if (typeof item.image_url === 'string' && item.image_url.trim()) {
      const upload = await printifyJson(token, '/uploads/images.json', {
        method: 'POST',
        body: buildPrintifyImageUpload(item.image_url, itemId),
      });
      if (!upload.ok) {
        const message = upload.error || 'Printify image upload failed.';
        const log = await recordPrintifyFailure(supabase, message);
        return NextResponse.json(
          { mode: 'LIVE', ok: false, error: message, log },
          {
            status:
              upload.status === 400 || upload.status === 401 || upload.status === 422
                ? upload.status
                : 502,
          }
        );
      }
      uploadedImageId = printifyResourceId(upload.body);
      if (!uploadedImageId) {
        const message = 'Printify accepted the image upload but did not return a 24-character image id.';
        const log = await recordPrintifyFailure(supabase, message);
        return NextResponse.json({ mode: 'LIVE', ok: false, error: message, log }, { status: 502 });
      }
    }

    if (!uploadedImageId) {
      const message = `Cannot create a Printify draft for "${itemTitle}" without artwork. No draft was created.`;
      const log = await recordPrintifyFailure(supabase, message);
      return NextResponse.json({ mode: 'LIVE', ok: false, error: message, log }, { status: 422 });
    }

    const created = await printifyJson(token, `/shops/${shop.id}/products.json`, {
      method: 'POST',
      body: {
        title: item.title,
        description: item.description,
        blueprint_id: setup.blueprintId,
        print_provider_id: setup.printProviderId,
        variants: setup.variants,
        print_areas: [
          {
            variant_ids: setup.variants.map((variant) => variant.id),
            placeholders: [
              {
                position: setup.position,
                images: [
                  {
                    id: uploadedImageId,
                    x: 0.5,
                    y: 0.5,
                    scale: 1,
                    angle: 0,
                  },
                ],
              },
            ],
          },
        ],
      },
    });

    if (!created.ok) {
      const message = created.error || 'Printify rejected the product draft.';
      const log = await recordPrintifyFailure(supabase, message);
      return NextResponse.json(
        { mode: 'LIVE', ok: false, error: message, log },
        {
          status:
            created.status === 400 || created.status === 401 || created.status === 422
              ? created.status
              : 502,
        }
      );
    }

    const externalId = printifyResourceId(created.body);
    if (!externalId) {
      const message = `Printify returned HTTP ${created.status} without a 24-character product id. The card was not marked as pushed.`;
      const log = await recordPrintifyFailure(supabase, message);
      return NextResponse.json({ mode: 'LIVE', ok: false, error: message, log }, { status: 502 });
    }

    const printifyUrl = printifyDraftUrl(externalId);
    const metadata = {
      ...meta,
      blueprint: product?.name || meta.blueprint,
      printify_shop_id: shop.id,
      printify_shop_title: shop.title,
      printify_product_url: printifyUrl,
      printify_blueprint_id: setup.blueprintId,
      printify_print_provider_id: setup.printProviderId,
    };

    const { data: updated, error: updateError } = await supabase
      .from('pipeline_items')
      .update({
        status: 'published',
        external_id: externalId,
        metadata,
      })
      .eq('id', itemId)
      .select()
      .single();

    if (updateError) {
      return NextResponse.json(
        {
          ok: false,
          error: `Printify created real draft ${externalId} in "${shop.title}" (Shop ID: ${shop.id}), but Supabase rejected the save: ${updateError.message}`,
          externalId,
          shopId: shop.id,
          shopTitle: shop.title,
          printifyUrl,
        },
        { status: 500 }
      );
    }

    const logMessage = `[Printify] Created real draft ${externalId} in store "${shop.title}" (Shop ID: ${shop.id})`;
    const { data: log, error: logError } = await supabase
      .from('activity_logs')
      .insert({
        id: crypto.randomUUID(),
        room_id: ROOM_IDS['etsy-commerce'],
        agent_name: 'PRINT-SYNC',
        level: 'success',
        message: logMessage,
      })
      .select()
      .single();

    return NextResponse.json({
      mode: 'LIVE',
      ok: true,
      item: updated,
      externalId,
      shopId: shop.id,
      shopTitle: shop.title,
      printifyUrl,
      status: 'published',
      margin: check,
      log,
      warning: logError ? `Activity log failed: ${logError.message}` : undefined,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Printify publish failed';
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
