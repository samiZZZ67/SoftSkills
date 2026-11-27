import crypto from 'node:crypto';
import { Router } from 'express';
import { env } from '../config/env.js';
import { runSchedulerTick } from '../scheduler/deliveryScheduler.js';

export const internalCronRouter = Router();

function timingSafeMatch(provided: string, expected: string): boolean {
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function extractCronToken(req: import('express').Request): string {
  const authHeader = req.header('authorization') || '';
  if (authHeader.toLowerCase().startsWith('bearer ')) {
    return authHeader.slice(7).trim();
  }
  return (req.header('x-cron-secret') || '').trim();
}

internalCronRouter.post('/tick', async (req, res) => {
  if (!env.cronSecret) {
    res.status(503).json({
      error: 'CRON_SECRET is not configured on the backend service.',
    });
    return;
  }

  const provided = extractCronToken(req);
  if (!provided || !timingSafeMatch(provided, env.cronSecret)) {
    res.status(401).json({ error: 'Unauthorized cron request.' });
    return;
  }

  try {
    const summary = await runSchedulerTick();
    res.json({ ok: true, ...summary });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Cron tick failed.';
    res.status(500).json({ ok: false, error: message });
  }
});
