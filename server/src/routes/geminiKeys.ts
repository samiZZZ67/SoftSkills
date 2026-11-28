import { Router } from 'express';
import {
  classifyGeminiError,
  validateAiApiKey,
  type AiProvider,
} from '../ai/geminiClient.js';
import { env, SUPPORTED_GROQ_MODELS } from '../config/env.js';
import {
  addAiKey,
  decryptApiKey,
  getGeminiKeyById,
  getSelectedGroqModel,
  hasGeminiKey,
  listGeminiKeys,
  markGeminiKeyInvalid,
  markGeminiKeyRateLimited,
  markGeminiKeySuccess,
  removeGeminiKey,
  sanitizeErrorMessage,
  setSelectedGroqModel,
  type GeminiKeyView,
} from '../db/geminiKeyRepo.js';

export const geminiKeysRouter = Router();

function summarizeProviders(keys: GeminiKeyView[], groqModel: string) {
  const countFor = (provider: AiProvider, model: string) => {
    const items = keys.filter((k) => k.provider === provider);
    return {
      model,
      total: items.length,
      active: items.filter((k) => k.status === 'active').length,
      rateLimited: items.filter((k) => k.status === 'rate_limited').length,
      invalid: items.filter((k) => k.status === 'invalid').length,
    };
  };
  return {
    gemini: countFor('gemini', env.geminiModel),
    groq: countFor('groq', groqModel),
  };
}

function normalizeProvider(raw: unknown): AiProvider {
  return raw === 'groq' ? 'groq' : 'gemini';
}

geminiKeysRouter.get('/', async (_req, res, next) => {
  try {
    const [keys, groqModel] = await Promise.all([
      listGeminiKeys(),
      getSelectedGroqModel(),
    ]);
    res.json({
      keys,
      model: env.geminiModel,
      groqModel,
      supportedGroqModels: SUPPORTED_GROQ_MODELS,
      providers: summarizeProviders(keys, groqModel),
    });
  } catch (err) {
    next(err);
  }
});

geminiKeysRouter.patch('/settings', async (req, res) => {
  const rawModel =
    typeof req.body?.groqModel === 'string' ? req.body.groqModel : '';
  try {
    const groqModel = await setSelectedGroqModel(rawModel);
    const keys = await listGeminiKeys();
    res.json({
      groqModel,
      supportedGroqModels: SUPPORTED_GROQ_MODELS,
      providers: summarizeProviders(keys, groqModel),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    res.status(400).json({ error: message });
  }
});

geminiKeysRouter.post('/', async (req, res) => {
  const body = (req.body || {}) as {
    provider?: unknown;
    apiKey?: unknown;
    label?: unknown;
  };
  const provider = normalizeProvider(body.provider);
  const apiKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';
  const label = typeof body.label === 'string' ? body.label.trim() : '';

  if (!apiKey || apiKey.length < 10) {
    res.status(400).json({
      error: `Please enter a valid ${provider === 'groq' ? 'Groq' : 'Gemini'} API key.`,
    });
    return;
  }

  if (await hasGeminiKey(apiKey)) {
    res.status(409).json({
      error: `This ${provider === 'groq' ? 'Groq' : 'Gemini'} API key is already saved.`,
    });
    return;
  }

  try {
    const validation = await validateAiApiKey(provider, apiKey);
    const created = await addAiKey({
      provider,
      apiKey,
      label,
      status: validation.status,
      cooldown_until:
        validation.status === 'rate_limited'
          ? new Date(Date.now() + 60_000).toISOString()
          : null,
      last_error: validation.warning ?? null,
    });
    res.status(201).json({ key: created, warning: validation.warning ?? null });
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : String(err);
    const safeMsg = sanitizeErrorMessage(rawMsg, apiKey);
    const status = safeMsg.toLowerCase().includes('already saved') ? 409 : 400;
    res.status(status).json({ error: safeMsg });
  }
});

geminiKeysRouter.post('/:id/test', async (req, res) => {
  const record = await getGeminiKeyById(req.params.id);
  if (!record) {
    res.status(404).json({ error: 'API key not found.' });
    return;
  }

  let rawKey = '';
  try {
    rawKey = decryptApiKey(record.api_key_encrypted);
    const result = await validateAiApiKey(record.provider, rawKey);
    if (result.status === 'active') {
      await markGeminiKeySuccess(record.id);
    } else {
      await markGeminiKeyRateLimited(
        record.id,
        60,
        result.warning || 'Rate limited'
      );
    }
    const updated =
      (await listGeminiKeys()).find((k) => k.id === record.id) || null;
    res.json({ key: updated, warning: result.warning ?? null });
  } catch (err) {
    const classified = classifyGeminiError(err);
    const safeMsg = sanitizeErrorMessage(classified.message, rawKey);
    if (classified.kind === 'quota') {
      await markGeminiKeyRateLimited(
        record.id,
        classified.cooldownSeconds,
        safeMsg
      );
    } else {
      await markGeminiKeyInvalid(record.id, safeMsg);
    }
    const updated =
      (await listGeminiKeys()).find((k) => k.id === record.id) || null;
    res.status(400).json({ error: safeMsg, key: updated });
  }
});

geminiKeysRouter.delete('/:id', async (req, res) => {
  const deleted = await removeGeminiKey(req.params.id);
  if (!deleted) {
    res.status(404).json({ error: 'API key not found.' });
    return;
  }
  res.json({ deleted: true });
});
