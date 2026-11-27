import { Router } from 'express';
import {
  classifyGeminiError,
  validateGeminiApiKey,
} from '../ai/geminiClient.js';
import { env } from '../config/env.js';
import {
  addGeminiKey,
  decryptApiKey,
  getGeminiKeyById,
  hasGeminiKey,
  listGeminiKeys,
  markGeminiKeyInvalid,
  markGeminiKeyRateLimited,
  markGeminiKeySuccess,
  removeGeminiKey,
  sanitizeErrorMessage,
} from '../db/geminiKeyRepo.js';

export const geminiKeysRouter = Router();

geminiKeysRouter.get('/', async (_req, res, next) => {
  try {
    const keys = await listGeminiKeys();
    res.json({ keys, model: env.geminiModel });
  } catch (err) {
    next(err);
  }
});

geminiKeysRouter.post('/', async (req, res) => {
  const body = (req.body || {}) as { apiKey?: unknown; label?: unknown };
  const apiKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';
  const label = typeof body.label === 'string' ? body.label.trim() : '';

  if (!apiKey || apiKey.length < 10) {
    res.status(400).json({ error: 'Please enter a valid Gemini API key.' });
    return;
  }

  if (await hasGeminiKey(apiKey)) {
    res.status(409).json({ error: 'This Gemini API key is already saved.' });
    return;
  }

  try {
    const validation = await validateGeminiApiKey(apiKey);
    const created = await addGeminiKey({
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
    const result = await validateGeminiApiKey(rawKey);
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
