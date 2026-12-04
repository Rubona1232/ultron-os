import fs from 'node:fs';
import path from 'node:path';
import OpenAI from 'openai';

const ENV_LOCAL_NAME = '.env.local';

function envLocalPath(): string {
  return path.join(process.cwd(), ENV_LOCAL_NAME);
}

function unquote(value: string): string {
  const trimmed = value.trim();
  if (
    trimmed.length >= 2 &&
    ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'")))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

/**
 * Active OPENAI_API_KEY assignment in .env.local.
 * Commented lines are ignored. The last uncommented assignment wins.
 */
function readEnvLocalOpenAIKey(): { exists: boolean; key?: string } {
  const filePath = envLocalPath();
  if (!fs.existsSync(filePath)) {
    return { exists: false };
  }

  const text = fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '');
  let key: string | undefined;
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const match = line.match(/^(?:export\s+)?OPENAI_API_KEY\s*=\s*(.*)$/);
    if (!match) continue;
    const value = unquote(match[1] ?? '');
    key = value || undefined;
  }
  return { exists: true, key };
}

/**
 * Server-only key loader. When `.env.local` is present, its OPENAI_API_KEY
 * wins over a stale Windows/Cursor process environment. process.env is used
 * only when that file does not exist (for example on Vercel).
 */
export function getOpenAIApiKey(): string | undefined {
  const fromFile = readEnvLocalOpenAIKey();
  if (fromFile.exists) return fromFile.key;
  const fromProcess = process.env.OPENAI_API_KEY?.trim();
  return fromProcess || undefined;
}

export function getOpenAIClient(): OpenAI {
  return new OpenAI({ apiKey: getOpenAIApiKey() });
}

const DEFAULT_SCOUT_MODEL = 'gpt-6.2-sol';

function readEnvLocalAssignment(name: string): { fileExists: boolean; value?: string } {
  const filePath = envLocalPath();
  if (!fs.existsSync(filePath)) return { fileExists: false };
  const text = fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '');
  let value: string | undefined;
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const match = line.match(new RegExp(`^(?:export\\s+)?${name}\\s*=\\s*(.*)$`));
    if (!match) continue;
    const parsed = unquote(match[1] ?? '');
    value = parsed || undefined;
  }
  return { fileExists: true, value };
}

/** `.env.local` OPENAI_SCOUT_MODEL, then process.env, then gpt-6.2-sol. */
export function getOpenAIScoutModel(): string {
  const fromFile = readEnvLocalAssignment('OPENAI_SCOUT_MODEL');
  if (fromFile.value) return fromFile.value;
  const fromProcess = process.env.OPENAI_SCOUT_MODEL?.trim();
  return fromProcess || DEFAULT_SCOUT_MODEL;
}

export function logOpenAIScoutModel(): void {
  console.log(`[OpenAI] Using model: ${getOpenAIScoutModel()}`);
}

export const OPENAI_IMAGE_FLARE = 'gpt-image-2.6-flare';
export const OPENAI_IMAGE_SUNBURST = 'gpt-image-2.6-sunburst';

/** `.env.local` OPENAI_IMAGE_MODEL, then process.env, then gpt-image-2.6-flare. */
export function getOpenAIImageModel(): string {
  const fromFile = readEnvLocalAssignment('OPENAI_IMAGE_MODEL');
  if (fromFile.value) return fromFile.value;
  const fromProcess = process.env.OPENAI_IMAGE_MODEL?.trim();
  return fromProcess || OPENAI_IMAGE_FLARE;
}

export function resolveOpenAIImageModel(choice: 'flare' | 'sunburst'): string {
  if (choice === 'sunburst') return OPENAI_IMAGE_SUNBURST;
  return getOpenAIImageModel();
}

export function logOpenAIKeySource(): void {
  const fromFile = readEnvLocalOpenAIKey();
  const key = getOpenAIApiKey() ?? '';
  const tail = key.length >= 4 ? key.slice(-4) : 'none';
  const source = fromFile.exists ? '.env.local' : 'process.env';
  console.log(`[OpenAI] Using key from ${source} ending in ...${tail}`);
}
