import { Router } from 'express';
import {
  getTelegramBotInfo,
  verifyTelegramForumGroup,
} from '../telegram/telegramClient.js';
import { parseTelegramIdentifier } from '../telegram/telegramIdentifier.js';

export const telegramRouter = Router();

telegramRouter.get('/bot', async (_req, res) => {
  try {
    const bot = await getTelegramBotInfo();
    res.json({ bot });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    res.status(400).json({ error: message });
  }
});

telegramRouter.post('/verify-group', async (req, res) => {
  const rawChatId =
    typeof req.body?.chat_id === 'string' ? req.body.chat_id : '';
  try {
    const parsed = parseTelegramIdentifier(rawChatId);
    const verification = await verifyTelegramForumGroup(parsed.chatId);
    res.json({ verification, parsed });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    res.status(400).json({ error: message });
  }
});
