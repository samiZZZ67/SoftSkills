import { GoogleGenAI, type GenerateContentConfig } from '@google/genai';
import {
  getAiModelSettings,
  markGeminiKeyInvalid,
  markGeminiKeyRateLimited,
  markGeminiKeySuccess,
  sanitizeErrorMessage,
  selectCandidateKeysByProvider,
  type AiProvider,
  type AiTaskKind,
} from '../db/geminiKeyRepo.js';

export type { AiProvider, AiTaskKind };

export class GeminiApiError extends Error {
  readonly retryable: boolean;

  constructor(message: string, retryable: boolean = false) {
    super(message);
    this.name = 'GeminiApiError';
    this.retryable = retryable;
  }
}

type ErrorKind = 'quota' | 'invalid' | 'model_error' | 'transient' | 'fatal';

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
    low.includes('is not found') ||
    low.includes('model_not_found') ||
    low.includes('model not found') ||
    low.includes('not supported for generatecontent') ||
    (low.includes('does not exist') && low.includes('model')) ||
    /\b404\b/.test(low)
  ) {
    return { kind: 'model_error', cooldownSeconds: 0, message: rawMsg };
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
  maxTransientKeysPerProvider?: number;
  maxOutputTokens?: number;
  autoContinueOnMaxTokens?: boolean;
  disableThinking?: boolean;
  task?: AiTaskKind;
}

export type KeyExecutorFn = (params: {
  provider?: AiProvider;
  apiKey: string;
  model: string;
  options: GenerateTextOptions;
}) => Promise<string>;

const GROQ_CHAT_URL = 'https://api.groq.com/openai/v1/chat/completions';
const geminiClientsByKey = new Map<string, GoogleGenAI>();

function getGeminiClient(apiKey: string): GoogleGenAI {
  let client = geminiClientsByKey.get(apiKey);
  if (client) return client;
  if (geminiClientsByKey.size >= 32) {
    const oldest = geminiClientsByKey.keys().next().value;
    if (oldest) geminiClientsByKey.delete(oldest);
  }
  client = new GoogleGenAI({ apiKey });
  geminiClientsByKey.set(apiKey, client);
  return client;
}

function mergeChunkWithoutOverlap(existing: string, addition: string): string {
  const cleanAdd = addition.replace(/^\n+/, '');
  if (!cleanAdd) return existing;
  if (!existing) return cleanAdd;
  const tail = existing.slice(-160);
  const maxOverlap = Math.min(tail.length, cleanAdd.length);
  for (let len = maxOverlap; len >= 16; len -= 1) {
    if (tail.endsWith(cleanAdd.slice(0, len))) {
      return `${existing}${cleanAdd.slice(len)}`;
    }
  }
  const needsGap = !existing.endsWith('\n') && !cleanAdd.startsWith('\n');
  return needsGap ? `${existing}\n${cleanAdd}` : `${existing}${cleanAdd}`;
}

const CONTINUE_PROMPT =
  'Continue seamlessly from the exact character or line where your previous response stopped. Do NOT repeat earlier sections, close any unclosed code fences if needed, and complete all remaining required sections cleanly.';

const defaultGeminiExecutor: KeyExecutorFn = async ({
  apiKey,
  model,
  options,
}) => {
  const client = getGeminiClient(apiKey);
  const baseConfig: GenerateContentConfig = {
    systemInstruction: options.systemInstruction,
    temperature: options.temperature ?? 0.35,
    responseMimeType: options.responseMimeType ?? 'text/plain',
    abortSignal: AbortSignal.timeout(options.timeoutMs ?? 120000),
  };
  if (options.maxOutputTokens) {
    baseConfig.maxOutputTokens = options.maxOutputTokens;
  }
  if (options.disableThinking) {
    if (/^gemini-2\.5-flash/i.test(model)) {
      baseConfig.thinkingConfig = { thinkingBudget: 0 };
    } else if (/^gemini-2\.5-pro/i.test(model)) {
      baseConfig.thinkingConfig = { thinkingBudget: 128 };
    }
  }

  const firstResponse = await client.models.generateContent({
    model,
    contents: options.prompt,
    config: baseConfig,
  });

  let accumulated = (firstResponse.text || '').trim();
  if (!accumulated) {
    throw new GeminiApiError('Gemini returned an empty response.', true);
  }

  let finishReason = firstResponse.candidates?.[0]?.finishReason;
  const maxContinuations = options.autoContinueOnMaxTokens ? 2 : 0;

  for (let round = 0; round < maxContinuations && finishReason === 'MAX_TOKENS'; round += 1) {
    const contResponse = await client.models.generateContent({
      model,
      contents: [
        { role: 'user', parts: [{ text: options.prompt }] },
        { role: 'model', parts: [{ text: accumulated }] },
        { role: 'user', parts: [{ text: CONTINUE_PROMPT }] },
      ],
      config: {
        ...baseConfig,
        abortSignal: AbortSignal.timeout(options.timeoutMs ?? 120000),
      },
    });

    const nextText = (contResponse.text || '').trim();
    if (!nextText) break;
    accumulated = mergeChunkWithoutOverlap(accumulated, nextText);
    finishReason = contResponse.candidates?.[0]?.finishReason;
  }

  return accumulated;
};

const defaultGroqExecutor: KeyExecutorFn = async ({
  apiKey,
  model,
  options,
}) => {
  const messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [
    { role: 'system', content: options.systemInstruction },
    { role: 'user', content: options.prompt },
  ];

  const callGroqOnce = async (
    turnMessages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>
  ): Promise<{ content: string; finishReason: string | null }> => {
    const body: Record<string, unknown> = {
      model,
      temperature: options.temperature ?? 0.35,
      messages: turnMessages,
    };
    if (options.maxOutputTokens) {
      // Keep single-turn Groq requests safely within model max_tokens caps
      body.max_tokens = Math.min(options.maxOutputTokens, 8192);
    }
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

    let parsed: {
      choices?: Array<{
        finish_reason?: string | null;
        message?: { content?: string | null };
      }>;
    };
    try {
      parsed = JSON.parse(rawText) as typeof parsed;
    } catch {
      throw new GeminiApiError('Groq returned a non-JSON response.', true);
    }

    const choice = parsed.choices?.[0];
    return {
      content: (choice?.message?.content || '').trim(),
      finishReason: choice?.finish_reason ?? null,
    };
  };

  const first = await callGroqOnce(messages);
  let accumulated = first.content;
  if (!accumulated) {
    throw new GeminiApiError('Groq returned an empty response.', true);
  }

  let finishReason = first.finishReason;
  const maxContinuations = options.autoContinueOnMaxTokens ? 2 : 0;

  for (let round = 0; round < maxContinuations && finishReason === 'length'; round += 1) {
    const next = await callGroqOnce([
      ...messages,
      { role: 'assistant', content: accumulated },
      { role: 'user', content: CONTINUE_PROMPT },
    ]);
    if (!next.content) break;
    accumulated = mergeChunkWithoutOverlap(accumulated, next.content);
    finishReason = next.finishReason;
  }

  return accumulated;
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
  modelOverride?: string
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
    const settings = modelOverride ? null : await getAiModelSettings();
    if (provider === 'groq') {
      const model = modelOverride || settings!.groqModel;
      await activeGroqExecutor({
        provider: 'groq',
        apiKey: key,
        model,
        options: {
          systemInstruction: 'Reply with OK.',
          prompt: 'Respond with OK.',
          temperature: 0,
          maxOutputTokens: 8,
          timeoutMs: 15000,
        },
      });
    } else {
      const model = modelOverride || settings!.geminiModel;
      const client = getGeminiClient(key);
      const config: GenerateContentConfig = {
        maxOutputTokens: 4,
        temperature: 0,
        abortSignal: AbortSignal.timeout(15000),
      };
      if (/^gemini-2\.5-flash/i.test(model)) {
        config.thinkingConfig = { thinkingBudget: 0 };
      }
      await client.models.generateContent({
        model,
        contents: 'Respond with OK.',
        config,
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
  let transientCount = 0;
  let lastErrorMessage: string | null = null;
  let lastRetryable = false;
  const maxTransientAttempts = options.maxTransientKeysPerProvider ?? candidates.length;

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

      if (classified.kind === 'model_error') {
        // Model-level error (e.g. 404 model not found) applies to all keys on this provider;
        // break immediately so we fall back without burning latency across remaining keys.
        lastRetryable = false;
        break;
      }

      if (classified.kind === 'transient') {
        sawTransient = true;
        transientCount += 1;
        lastRetryable = true;
        if (transientCount >= maxTransientAttempts) {
          break;
        }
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

  const exhaustedByProvider: Record<AiProvider, Set<string>> = {
    gemini: new Set<string>(),
    groq: new Set<string>(),
  };

  while (transientRound <= maxTransientRounds) {
    const settings = await getAiModelSettings();
    const task = options.task ?? 'generation';
    const primary = task === 'chat' ? settings.chat : settings.generation;
    const fallback =
      primary.provider === 'gemini'
        ? { provider: 'groq' as const, model: settings.groqModel }
        : { provider: 'gemini' as const, model: settings.geminiModel };

    const plan =
      primary.provider === fallback.provider ? [primary] : [primary, fallback];

    let sawAnyTransient = false;
    let hadAnyCandidates = false;
    const cooldownCandidates: string[] = [];

    for (const target of plan) {
      const executor =
        target.provider === 'groq' ? activeGroqExecutor : activeGeminiExecutor;
      const attempt = await tryProviderPool(
        target.provider,
        target.model,
        executor,
        options,
        exhaustedByProvider[target.provider]
      );

      if (attempt.text !== undefined) {
        return {
          text: attempt.text,
          provider: target.provider,
          model: target.model,
        };
      }
      if (attempt.lastErrorMessage) {
        lastErrorMessage = attempt.lastErrorMessage;
        lastRetryable = attempt.lastRetryable;
      }
      if (attempt.sawTransient) sawAnyTransient = true;
      if (attempt.hadCandidates) hadAnyCandidates = true;
      if (attempt.earliestCooldownIso) {
        cooldownCandidates.push(attempt.earliestCooldownIso);
      }
    }

    // Wait briefly if neither provider had active keys and an early cooldown ends within 8s
    if (!hadAnyCandidates) {
      const soonestIso = cooldownCandidates.sort()[0];

      if (
        soonestIso &&
        exhaustedByProvider.gemini.size === 0 &&
        exhaustedByProvider.groq.size === 0
      ) {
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

export async function chatWithAi(params: {
  message: string;
  history?: ChatTurn[];
  courseContext?: string;
}): Promise<{ reply: string; provider: AiProvider; model: string }> {
  const systemInstruction = [
    'You are the concise, helpful AI Course Assistant inside the Course-to-Telegram workspace.',
    'Help the user with course outline structuring, study duration planning, topic mapping to Telegram forum thread IDs, and clarifying concepts from their uploaded course.',
    'Keep answers clear, structured in clean Markdown, and directly actionable. Do not embed images.',
    params.courseContext ? `\nActive Course Context:\n${params.courseContext}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const historyText = (params.history || [])
    .slice(-8)
    .map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content}`)
    .join('\n\n');

  const prompt = historyText
    ? `${historyText}\n\nUser: ${params.message.trim()}`
    : params.message.trim();

  const result = await generateWithAiResult({
    task: 'chat',
    systemInstruction,
    prompt,
    responseMimeType: 'text/plain',
    temperature: 0.4,
    maxOutputTokens: 2048,
    disableThinking: true,
    timeoutMs: 25000,
    maxTransientRounds: 0,
    maxTransientKeysPerProvider: 2,
  });

  return {
    reply: result.text,
    provider: result.provider,
    model: result.model,
  };
}

export async function chatWithGemini(params: {
  message: string;
  history?: ChatTurn[];
  courseContext?: string;
}): Promise<string> {
  const res = await chatWithAi(params);
  return res.reply;
}

export function extractJsonFromModelText<T>(raw: string): T {
  const trimmed = raw.trim();
  const fenceMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  const candidate = fenceMatch ? fenceMatch[1].trim() : trimmed;
  return JSON.parse(candidate) as T;
}
