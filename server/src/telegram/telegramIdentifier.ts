export interface ParsedTelegramIdentifier {
  internalGroupId: string;
  chatId: string;
  messageThreadId: number | null;
}

const INTERNAL_GROUP_RE = /^[1-9]\d{3,19}$/;
const BOT_API_SUPERGROUP_RE = /^-100([1-9]\d{3,19})$/;
const T_ME_LINK_RE =
  /^(?:https?:\/\/)?t\.me\/c\/([1-9]\d{3,19})(?:\/(\d+))?(?:\/\d+)?\/?$/i;

function normalizeGroupPart(rawGroup: string): {
  internalGroupId: string;
  chatId: string;
} {
  const trimmed = rawGroup.trim();
  const botMatch = trimmed.match(BOT_API_SUPERGROUP_RE);
  if (botMatch) {
    return {
      internalGroupId: botMatch[1],
      chatId: `-100${botMatch[1]}`,
    };
  }
  if (INTERNAL_GROUP_RE.test(trimmed)) {
    return {
      internalGroupId: trimmed,
      chatId: `-100${trimmed}`,
    };
  }
  throw new Error(
    `Invalid Telegram group ID "${rawGroup}". Enter the supergroup ID (e.g., 6082520260 or 6082520260/5).`
  );
}

export function validateMessageThreadId(
  rawThread: unknown,
  label: string = 'Telegram topic'
): number {
  const str = String(rawThread ?? '').trim();
  if (!/^\d+$/.test(str)) {
    throw new Error(
      `Invalid message_thread_id for ${label}. Must be a numeric topic ID (> 1).`
    );
  }
  const num = Number(str);
  if (!Number.isSafeInteger(num) || num <= 1) {
    throw new Error(
      `Invalid message_thread_id (${str}) for ${label}. Must be > 1 (ID 1 is General discussion).`
    );
  }
  return num;
}

/**
 * Parses:
 * - "6082520260/5" -> { internalGroupId: "6082520260", chatId: "-1006082520260", messageThreadId: 5 }
 * - "-1006082520260/5" -> { internalGroupId: "6082520260", chatId: "-1006082520260", messageThreadId: 5 }
 * - "6082520260" -> { internalGroupId: "6082520260", chatId: "-1006082520260", messageThreadId: null }
 * - "-1006082520260" -> { internalGroupId: "6082520260", chatId: "-1006082520260", messageThreadId: null }
 * - "https://t.me/c/6082520260/5" -> { internalGroupId: "6082520260", chatId: "-1006082520260", messageThreadId: 5 }
 */
export function parseTelegramIdentifier(
  rawInput: string
): ParsedTelegramIdentifier {
  const input = rawInput.trim();
  if (!input) {
    throw new Error('Telegram group identifier cannot be empty.');
  }

  const linkMatch = input.match(T_ME_LINK_RE);
  if (linkMatch) {
    const internalGroupId = linkMatch[1];
    const messageThreadId = linkMatch[2]
      ? validateMessageThreadId(linkMatch[2], input)
      : null;
    return {
      internalGroupId,
      chatId: `-100${internalGroupId}`,
      messageThreadId,
    };
  }

  if (input.includes('/')) {
    const parts = input.split('/');
    if (parts.length !== 2 || !parts[0].trim() || !parts[1].trim()) {
      throw new Error(
        `Invalid Telegram identifier "${rawInput}". Use format 6082520260/5.`
      );
    }
    const { internalGroupId, chatId } = normalizeGroupPart(parts[0]);
    const messageThreadId = validateMessageThreadId(parts[1], input);
    return { internalGroupId, chatId, messageThreadId };
  }

  const { internalGroupId, chatId } = normalizeGroupPart(input);
  return { internalGroupId, chatId, messageThreadId: null };
}

export function normalizeTelegramGroupChatId(rawChatId: string): string {
  const parsed = parseTelegramIdentifier(rawChatId);
  return parsed.chatId;
}
