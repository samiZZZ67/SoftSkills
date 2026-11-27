import { GoogleGenAI } from '@google/genai';
import { env } from '../config/env.js';
import {
  markGeminiKeyInvalid,
  markGeminiKeyRateLimited,
  markGeminiKeySuccess,
  sanitizeErrorMessage,
  selectCandidateGeminiKeys,
} from '../db/geminiKeyRepo.js';

export class GeminiApiError extends Error {
  readonly retryable: boolean;

  constructor(message: string, retryable: boolean = false) {
    super(message);
    this.name = 'GeminiApiError';
    this.retryable = retryable;
  }
}

type ErrorKind = 'quota' | 'invalid' | 'transient' | 'fatal';

export function classifyGeminiError(err: unknown): {
  kind: ErrorKind;
  cooldownSeconds: number;
  message: string;
} {
  const rawMsg = err instanceof Error ? err.message : String(err);
  const low = rawMsg.toLowerCase();

  if (
    low.includes('api key not valid') ||
    low.includes('api_key_invalid') ||
    low.includes('api key expired') ||
    low.includes('permission_denied') ||
    low.includes('unauthenticated') ||
    /\b401\b/.test(low) ||
    /\b403\b/.test(low)
  ) {
    return { kind: 'invalid', cooldownSeconds: 0, message: rawMsg };
  }

  if (
    low.includes('429') ||
    low.includes('resource_exhausted') ||
    low.includes('quota') ||
    low.includes('rate limit')
  ) {
    let cooldownSeconds = 90;
    const retryDelayMatch = rawMsg.match(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/i);
    if (retryDelayMatch) {
      cooldownSeconds = Math.min(86400, Math.max(60, Math.ceil(Number(retryDelayMatch[1]))));
    } else if (
      low.includes('requestsperday') ||
      low.includes('per_day') ||
      low.includes('per day') ||
      low.includes('daily') ||
      low.includes('limit: 0')
    ) {
      cooldownSeconds = 3600;
    }
    return {
      kind: 'quota',
      cooldownSeconds,
      message: rawMsg,
    };
  }

  if (
    low.includes('500') ||
    low.includes('502') ||
    low.includes('503') ||
    low.includes('504') ||
    low.includes('timeout') ||
    low.includes('aborted') ||
    low.includes('econnreset') ||
    low.includes('fetch failed') ||
    low.includes('empty response')
  ) {
    return { kind: 'transient', cooldownSeconds: 15, message: rawMsg };
  }

  return { kind: 'fatal', cooldownSeconds: 0, message: rawMsg };
}

async function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export interface GenerateTextOptions {
  systemInstruction: string;
  prompt: string;
  responseMimeType?: 'text/plain' | 'application/json';
  temperature?: number;
  timeoutMs?: number;
  maxTransientRounds?: number;
}

export type KeyExecutorFn = (params: {
  apiKey: string;
  model: string;
  options: GenerateTextOptions;
}) => Promise<string>;

const defaultKeyExecutor: KeyExecutorFn = async ({
  apiKey,
  model,
  options,
}) => {
  const client = new GoogleGenAI({ apiKey });
  const response = await client.models.generateContent({
    model,
    contents: options.prompt,
    config: {
      systemInstruction: options.systemInstruction,
      temperature: options.temperature ?? 0.35,
      responseMimeType: options.responseMimeType ?? 'text/plain',
      abortSignal: AbortSignal.timeout(options.timeoutMs ?? 120000),
    },
  });

  const text = (response.text || '').trim();
  if (!text) {
    throw new GeminiApiError('Gemini returned an empty response.', true);
  }
  return text;
};

let activeExecutor: KeyExecutorFn = defaultKeyExecutor;

/**
 * Allows unit tests to swap the Gemini transport cleanly without touching network.
 */
export function setGeminiExecutorForTest(fn: KeyExecutorFn | null): void {
  activeExecutor = fn ?? defaultKeyExecutor;
}

/**
 * Validates a single Gemini API key against the configured model before storing or on demand.
 */
export async function validateGeminiApiKey(
  rawApiKey: string
): Promise<{
  status: 'active' | 'rate_limited';
  warning?: string;
}> {
  const key = rawApiKey.trim();
  if (!key) {
    throw new GeminiApiError('Gemini API key is required.');
  }

  try {
    const client = new GoogleGenAI({ apiKey: key });
    await client.models.generateContent({
      model: env.geminiModel,
      contents: 'Respond with OK.',
      config: {
        maxOutputTokens: 4,
        temperature: 0,
        abortSignal: AbortSignal.timeout(20000),
      },
    });
    return { status: 'active' };
  } catch (err) {
    const classified = classifyGeminiError(err);
    const safeMsg = sanitizeErrorMessage(classified.message, key);
    if (classified.kind === 'quota') {
      return {
        status: 'rate_limited',
        warning: `Key is valid but currently rate-limited (${safeMsg}). Added in cooldown mode.`,
      };
    }
    throw new GeminiApiError(`Key validation failed: ${safeMsg}`, false);
  }
}

export async function generateWithGemini(
  options: GenerateTextOptions
): Promise<string> {
  const maxTransientRounds = options.maxTransientRounds ?? 2;
  let transientRound = 0;
  let lastErrorMessage = 'No Gemini API keys are configured.';
  let lastRetryable = false;

  const exhaustedInRequest = new Set<string>();

  while (transientRound <= maxTransientRounds) {
    const { candidates, earliestCooldownIso } =
      await selectCandidateGeminiKeys(exhaustedInRequest);

    if (candidates.length === 0) {
      if (exhaustedInRequest.size === 0 && earliestCooldownIso) {
        const waitMs = Date.parse(earliestCooldownIso) - Date.now();
        if (waitMs > 0 && waitMs <= 8000) {
          await sleep(waitMs + 250);
          continue;
        }
        throw new GeminiApiError(
          `All Gemini API keys have exceeded their limits. Earliest cooldown ends at ${new Date(
            earliestCooldownIso
          ).toLocaleTimeString()}.`,
          true
        );
      }
      throw new GeminiApiError(lastErrorMessage, lastRetryable);
    }

    let sawTransient = false;
    for (const candidate of candidates) {
      try {
        const text = await activeExecutor({
          apiKey: candidate.apiKey,
          model: env.geminiModel,
          options,
        });
        await markGeminiKeySuccess(candidate.id);
        return text;
      } catch (err) {
        const classified = classifyGeminiError(err);
        const safeMsg = sanitizeErrorMessage(
          classified.message,
          candidate.apiKey
        );
        lastErrorMessage = `Gemini (${env.geminiModel}) error: ${safeMsg}`;

        if (classified.kind === 'quota') {
          await markGeminiKeyRateLimited(
            candidate.id,
            classified.cooldownSeconds,
            safeMsg
          );
          exhaustedInRequest.add(candidate.id);
          lastRetryable = true;
          // Immediately rotate to next healthy key without failing
          continue;
        }

        if (classified.kind === 'invalid') {
          await markGeminiKeyInvalid(candidate.id, safeMsg);
          exhaustedInRequest.add(candidate.id);
          lastRetryable = false;
          // Immediately fall back to next available key
          continue;
        }

        if (classified.kind === 'transient') {
          sawTransient = true;
          lastRetryable = true;
          continue;
        }

        throw new GeminiApiError(lastErrorMessage, false);
      }
    }

    if (!sawTransient) {
      break;
    }

    transientRound += 1;
    if (transientRound <= maxTransientRounds) {
      await sleep(Math.min(10000, 1500 * Math.pow(2, transientRound - 1)));
    }
  }

  throw new GeminiApiError(lastErrorMessage, lastRetryable);
}

export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

export async function chatWithGemini(params: {
  message: string;
  history?: ChatTurn[];
  courseContext?: string;
}): Promise<string> {
  const systemInstruction = [
    'You are the concise, helpful AI Course Assistant inside the Course-to-Telegram workspace.',
    'Help the user with course outline structuring, study duration planning, topic mapping to Telegram forum thread IDs, and clarifying concepts from their uploaded course.',
    'Keep answers clear, structured in clean Markdown, and directly actionable. Do not embed images.',
    params.courseContext ? `\nActive Course Context:\n${params.courseContext}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const historyText = (params.history || [])
    .slice(-10)
    .map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content}`)
    .join('\n\n');

  const prompt = historyText
    ? `${historyText}\n\nUser: ${params.message.trim()}`
    : params.message.trim();

  return generateWithGemini({
    systemInstruction,
    prompt,
    responseMimeType: 'text/plain',
    temperature: 0.4,
    timeoutMs: 60000,
  });
}

export function extractJsonFromModelText<T>(raw: string): T {
  const trimmed = raw.trim();
  const fenceMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  const candidate = fenceMatch ? fenceMatch[1].trim() : trimmed;
  return JSON.parse(candidate) as T;
}
