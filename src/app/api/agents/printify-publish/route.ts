import { NextRequest, NextResponse } from 'next/server';
import { getAdminSupabase, isServerLiveMode } from '@/lib/supabase';
import {
  getPrintifyApiToken,
  getPrintifyShopId,
  listPrintifyShops,
  logPrintifyCredentialSource,
  printifyDraftUrl,
  printifyJson,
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

const COMFORT_COLORS_TEE = {
  productId: 'garment-dyed-tee',
  blueprintId: 706,
  printProviderId: 99,
  variantId: 73199,
};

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

function imageUploadBody(imageUrl: string, itemId: string) {
  if (imageUrl.startsWith('data:')) {
    const payload = imageUrl.split(',')[1] || '';
    const decoded = decodeURIComponent(payload);
    const contents = imageUrl.includes(';base64')
      ? decoded
      : Buffer.from(decoded).toString('base64');
    const extension = imageUrl.includes('svg') ? 'svg' : 'png';
    return {
      file_name: `sunday-stem-${itemId}.${extension}`,
      contents,
    };
  }
  return {
    file_name: `sunday-stem-${itemId}.png`,
    url: imageUrl,
  };
}

function productIdFrom(body: unknown): string | null {
  if (!body || typeof body !== 'object') return null;
  const id = (body as { id?: unknown }).id;
  if (typeof id === 'string' && id.trim()) return id.trim();
  if (typeof id === 'number' && Number.isFinite(id)) return String(id);
  return null;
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

    if (product?.id !== COMFORT_COLORS_TEE.productId) {
      return NextResponse.json(
        {
          ok: false,
          error: `No Printify blueprint is mapped for "${product?.name || itemTitle}", so no draft was created in ${shop.title}.`,
        },
        { status: 422 }
      );
    }

    let uploadedImageId: string | null = null;
    if (typeof item.image_url === 'string' && item.image_url.trim()) {
      const upload = await printifyJson(token, '/uploads/images.json', {
        method: 'POST',
        body: imageUploadBody(item.image_url, itemId),
      });
      if (!upload.ok) {
        return NextResponse.json(
          { ok: false, error: upload.error || 'Printify image upload failed.' },
          { status: upload.status === 400 || upload.status === 401 || upload.status === 422 ? upload.status : 502 }
        );
      }
      uploadedImageId = productIdFrom(upload.body);
      if (!uploadedImageId) {
        return NextResponse.json(
          { ok: false, error: 'Printify accepted the image upload but did not return an image id.' },
          { status: 502 }
        );
      }
    }

    if (!uploadedImageId) {
      return NextResponse.json(
        {
          ok: false,
          error: `Cannot create a Printify draft for "${itemTitle}" without artwork. No draft was created.`,
        },
        { status: 422 }
      );
    }

    const priceCents = Math.round(check.price * 100);
    const created = await printifyJson(token, `/shops/${shop.id}/products.json`, {
      method: 'POST',
      body: {
        title: item.title,
        description: item.description,
        blueprint_id: COMFORT_COLORS_TEE.blueprintId,
        print_provider_id: COMFORT_COLORS_TEE.printProviderId,
        variants: [
          {
            id: COMFORT_COLORS_TEE.variantId,
            price: priceCents,
            is_enabled: true,
          },
        ],
        print_areas: [
          {
            variant_ids: [COMFORT_COLORS_TEE.variantId],
            placeholders: [
              {
                position: 'front',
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
      return NextResponse.json(
        { ok: false, error: created.error || 'Printify rejected the product draft.' },
        {
          status:
            created.status === 400 || created.status === 401 || created.status === 422
              ? created.status
              : 502,
        }
      );
    }

    const externalId = productIdFrom(created.body);
    if (!externalId) {
      return NextResponse.json(
        {
          ok: false,
          error: `Printify returned HTTP ${created.status} without a product id. The card was not marked as pushed.`,
        },
        { status: 502 }
      );
    }

    const printifyUrl = printifyDraftUrl(externalId);
    const metadata = {
      ...meta,
      printify_shop_id: shop.id,
      printify_shop_title: shop.title,
      printify_product_url: printifyUrl,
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
