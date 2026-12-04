import { getOpenAIClient, resolveOpenAIImageModel } from '@/lib/openai';
import type { ImageBackground, ImageModelChoice, ImageQuality, ImageSize } from '@/lib/etsy-art';

export function formatOpenAIImageError(error: unknown): string {
  if (error && typeof error === 'object') {
    const record = error as {
      status?: number;
      message?: string;
      error?: { message?: string };
    };
    const detail = record.error?.message || record.message;
    if (detail && detail.trim()) {
      const status = record.status ? ` (${record.status})` : '';
      return `OpenAI image generation failed${status}: ${detail.trim()}`;
    }
  }
  return 'OpenAI image generation failed.';
}

export async function generateMerchImage(input: {
  prompt: string;
  modelChoice: ImageModelChoice;
  size: ImageSize;
  quality: ImageQuality;
  background: ImageBackground;
}): Promise<{ dataUrl: string; model: string }> {
  const model = resolveOpenAIImageModel(input.modelChoice);
  const client = getOpenAIClient();
  console.log(
    `[OpenAI] Using image model: ${model} quality=${input.quality} size=${input.size} background=${input.background}`
  );
  let response;
  try {
    response = await client.images.generate({
      model,
      prompt: input.prompt,
      size: input.size,
      quality: input.quality,
      output_format: 'png',
      background: input.background,
      n: 1,
    });
  } catch (error) {
    throw new Error(formatOpenAIImageError(error));
  }
  const b64 = response.data?.[0]?.b64_json;
  if (!b64) {
    throw new Error('OpenAI image response did not include b64_json.');
  }
  return { dataUrl: `data:image/png;base64,${b64}`, model };
}
