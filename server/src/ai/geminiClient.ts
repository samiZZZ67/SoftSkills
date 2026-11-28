import { GoogleGenAI } from '@google/genai';
import { env } from '../config/env.js';
import {
  getSelectedGroqModel,
  markGeminiKeyInvalid,
  markGeminiKeyRateLimited,
  markGeminiKeySuccess,
  sanitizeErrorMessage,
  selectCandidateKeysByProvider,
  type AiProvider,
} from '../db/geminiKeyRepo.js';

export type { AiProvider };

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
    low.includes('invalid_api_key') ||
    low.includes('invalid api key') ||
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
    low.includes('413') ||
    low.includes('resource_exhausted') ||
    low.includes('rate_limit_exceeded') ||
    low.includes('tokens per minute') ||
    low.includes('requests per minute') ||
    low.includes('quota') ||
    low.includes('rate limit')
  ) {
    let cooldownSeconds = 90;
    const retryDelayMatch = rawMsg.match(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/i);
    const retryInMatch = rawMsg.match(/try again in\s+(\d+(?:\.\d+)?)\s*(ms|s|m)/i);
    if (retryDelayMatch) {
      cooldownSeconds = Math.min(86400, Math.max(60, Math.ceil(Number(retryDelayMatch[1]))));
    } else if (retryInMatch) {
      const val = Number(retryInMatch[1]);
      const unit = retryInMatch[2].toLowerCase();
      const secs = unit === 'm' ? val * 60 : unit === 'ms' ? val / 1000 : val;
      cooldownSeconds = Math.min(86400, Math.max(30, Math.ceil(secs)));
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
  provider?: AiProvider;
  apiKey: string;
  model: string;
  options: GenerateTextOptions;
}) => Promise<string>;

const GROQ_CHAT_URL = 'https://api.groq.com/openai/v1/chat/completions';

const defaultGeminiExecutor: KeyExecutorFn = async ({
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

const defaultGroqExecutor: KeyExecutorFn = async ({
  apiKey,
  model,
  options,
}) => {
  const body: Record<string, unknown> = {
    model,
    temperature: options.temperature ?? 0.35,
    messages: [
      { role: 'system', content: options.systemInstruction },
      { role: 'user', content: options.prompt },
    ],
  };
  if (options.responseMimeType === 'application/json') {
    body.response_format = { type: 'json_object' };
  }

  const response = await fetch(GROQ_CHAT_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(options.timeoutMs ?? 120000),
  });

  const rawText = await response.text();
  if (!response.ok) {
    throw new GeminiApiError(
      `Groq HTTP ${response.status}: ${rawText || response.statusText}`,
      response.status >= 500 || response.status === 429
    );
  }

  let parsed: { choices?: Array<{ message?: { content?: string | null } }> };
  try {
    parsed = JSON.parse(rawText) as typeof parsed;
  } catch {
    throw new GeminiApiError('Groq returned a non-JSON response.', true);
  }

  const text = (parsed.choices?.[0]?.message?.content || '').trim();
  if (!text) {
    throw new GeminiApiError('Groq returned an empty response.', true);
  }
  return text;
};

let activeGeminiExecutor: KeyExecutorFn = defaultGeminiExecutor;
let activeGroqExecutor: KeyExecutorFn = defaultGroqExecutor;

/**
 * Allows unit tests to swap Gemini transport cleanly without touching network.
 */
export function setGeminiExecutorForTest(fn: KeyExecutorFn | null): void {
  activeGeminiExecutor = fn ?? defaultGeminiExecutor;
}

/**
 * Allows unit tests to swap Groq transport cleanly without touching network.
 */
export function setGroqExecutorForTest(fn: KeyExecutorFn | null): void {
  activeGroqExecutor = fn ?? defaultGroqExecutor;
}

/**
 * Validates a single Gemini or Groq API key before saving or on demand.
 */
export async function validateAiApiKey(
  provider: AiProvider,
  rawApiKey: string,
  groqModelOverride?: string
): Promise<{
  status: 'active' | 'rate_limited';
  warning?: string;
}> {
  const key = rawApiKey.trim();
  if (!key) {
    throw new GeminiApiError(
      `${provider === 'groq' ? 'Groq' : 'Gemini'} API key is required.`
    );
  }

  try {
    if (provider === 'groq') {
      const model = groqModelOverride || (await getSelectedGroqModel());
      await activeGroqExecutor({
        provider: 'groq',
        apiKey: key,
        model,
        options: {
          systemInstruction: 'Reply with OK.',
          prompt: 'Respond with OK.',
          temperature: 0,
          timeoutMs: 20000,
        },
      });
    } else {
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
    }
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

export async function validateGeminiApiKey(
  rawApiKey: string
): Promise<{
  status: 'active' | 'rate_limited';
  warning?: string;
}> {
  return validateAiApiKey('gemini', rawApiKey);
}

interface PoolAttemptResult {
  text?: string;
  provider?: AiProvider;
  model?: string;
  sawTransient: boolean;
  lastErrorMessage: string | null;
  lastRetryable: boolean;
  hadCandidates: boolean;
  earliestCooldownIso: string | null;
}

async function tryProviderPool(
  provider: AiProvider,
  model: string,
  executor: KeyExecutorFn,
  options: GenerateTextOptions,
  exhaustedInRequest: Set<string>
): Promise<PoolAttemptResult> {
  const { candidates, earliestCooldownIso } =
    await selectCandidateKeysByProvider(provider, exhaustedInRequest);

  let sawTransient = false;
  let lastErrorMessage: string | null = null;
  let lastRetryable = false;

  for (const candidate of candidates) {
    try {
      const text = await executor({
        provider,
        apiKey: candidate.apiKey,
        model,
        options,
      });
      await markGeminiKeySuccess(candidate.id);
      return {
        text,
        provider,
        model,
        sawTransient: false,
        lastErrorMessage: null,
        lastRetryable: false,
        hadCandidates: true,
        earliestCooldownIso,
      };
    } catch (err) {
      const classified = classifyGeminiError(err);
      const safeMsg = sanitizeErrorMessage(
        classified.message,
        candidate.apiKey
      );
      const label = provider === 'groq' ? 'Groq' : 'Gemini';
      lastErrorMessage = `${label} (${model}) error: ${safeMsg}`;

      if (classified.kind === 'quota') {
        await markGeminiKeyRateLimited(
          candidate.id,
          classified.cooldownSeconds,
          safeMsg
        );
        exhaustedInRequest.add(candidate.id);
        lastRetryable = true;
        continue;
      }

      if (classified.kind === 'invalid') {
        await markGeminiKeyInvalid(candidate.id, safeMsg);
        exhaustedInRequest.add(candidate.id);
        lastRetryable = false;
        continue;
      }

      if (classified.kind === 'transient') {
        sawTransient = true;
        lastRetryable = true;
        continue;
      }

      // Non-quota/fatal provider error: allow next key or cross-provider fallback
      exhaustedInRequest.add(candidate.id);
      lastRetryable = false;
    }
  }

  return {
    sawTransient,
    lastErrorMessage,
    lastRetryable,
    hadCandidates: candidates.length > 0,
    earliestCooldownIso,
  };
}

export async function generateWithAiResult(
  options: GenerateTextOptions
): Promise<{ text: string; provider: AiProvider; model: string }> {
  const maxTransientRounds = options.maxTransientRounds ?? 2;
  let transientRound = 0;
  let lastErrorMessage = 'No Gemini or Groq API keys are configured.';
  let lastRetryable = false;

  const exhaustedGemini = new Set<string>();
  const exhaustedGroq = new Set<string>();

  while (transientRound <= maxTransientRounds) {
    const groqModel = await getSelectedGroqModel();

    // 1. Try Gemini pool first (rotating through all available Gemini keys)
    const geminiAttempt = await tryProviderPool(
      'gemini',
      env.geminiModel,
      activeGeminiExecutor,
      options,
      exhaustedGemini
    );
    if (geminiAttempt.text !== undefined) {
      return {
        text: geminiAttempt.text,
        provider: 'gemini',
        model: env.geminiModel,
      };
    }
    if (geminiAttempt.lastErrorMessage) {
      lastErrorMessage = geminiAttempt.lastErrorMessage;
      lastRetryable = geminiAttempt.lastRetryable;
    }

    // 2. Fallback to Groq pool when Gemini keys are exhausted/unavailable/failing
    const groqAttempt = await tryProviderPool(
      'groq',
      groqModel,
      activeGroqExecutor,
      options,
      exhaustedGroq
    );
    if (groqAttempt.text !== undefined) {
      return {
        text: groqAttempt.text,
        provider: 'groq',
        model: groqModel,
      };
    }
    if (groqAttempt.lastErrorMessage) {
      lastErrorMessage = groqAttempt.lastErrorMessage;
      lastRetryable = groqAttempt.lastRetryable;
    }

    const sawAnyTransient =
      geminiAttempt.sawTransient || groqAttempt.sawTransient;

    // Wait briefly if neither provider had active keys and an early cooldown ends within 8s
    if (!geminiAttempt.hadCandidates && !groqAttempt.hadCandidates) {
      const soonestIso = [
        geminiAttempt.earliestCooldownIso,
        groqAttempt.earliestCooldownIso,
      ]
        .filter((v): v is string => Boolean(v))
        .sort()[0];

      if (soonestIso && exhaustedGemini.size === 0 && exhaustedGroq.size === 0) {
        const waitMs = Date.parse(soonestIso) - Date.now();
        if (waitMs > 0 && waitMs <= 8000) {
          await sleep(waitMs + 250);
          continue;
        }
        throw new GeminiApiError(
          `All Gemini and Groq API keys are currently rate-limited. Earliest cooldown ends at ${new Date(
            soonestIso
          ).toLocaleTimeString()}.`,
          true
        );
      }
      break;
    }

    if (!sawAnyTransient) {
      break;
    }

    transientRound += 1;
    if (transientRound <= maxTransientRounds) {
      await sleep(Math.min(10000, 1500 * Math.pow(2, transientRound - 1)));
    }
  }

  throw new GeminiApiError(lastErrorMessage, lastRetryable);
}

export async function generateWithGemini(
  options: GenerateTextOptions
): Promise<string> {
  const result = await generateWithAiResult(options);
  return result.text;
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
