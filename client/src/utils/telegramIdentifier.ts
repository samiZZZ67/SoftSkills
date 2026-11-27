export interface ParsedTelegramIdentifier {
  internalGroupId: string;
  chatId: string;
  messageThreadId: number | null;
}

const INTERNAL_GROUP_RE = /^[1-9]\d{3,19}$/;
const BOT_API_SUPERGROUP_RE = /^-100([1-9]\d{3,19})$/;
const T_ME_LINK_RE =
  /^(?:https?:\/\/)?t\.me\/c\/([1-9]\d{3,19})(?:\/(\d+))?(?:\/\d+)?\/?$/i;

export function parseTelegramIdentifier(
  rawInput: string
):
  | { ok: true; value: ParsedTelegramIdentifier }
  | { ok: false; error: string } {
  const input = rawInput.trim();
  if (!input) {
    return { ok: false, error: 'Telegram group ID is required.' };
  }

  const linkMatch = input.match(T_ME_LINK_RE);
  if (linkMatch) {
    const internalGroupId = linkMatch[1];
    if (linkMatch[2]) {
      const thread = Number(linkMatch[2]);
      if (!Number.isInteger(thread) || thread <= 1) {
        return { ok: false, error: 'Thread ID must be > 1 (1 is General).' };
      }
      return {
        ok: true,
        value: {
          internalGroupId,
          chatId: `-100${internalGroupId}`,
          messageThreadId: thread,
        },
      };
    }
    return {
      ok: true,
      value: {
        internalGroupId,
        chatId: `-100${internalGroupId}`,
        messageThreadId: null,
      },
    };
  }

  if (input.includes('/')) {
    const parts = input.split('/');
    if (parts.length !== 2 || !parts[0].trim() || !parts[1].trim()) {
      return { ok: false, error: 'Use format 6082520260/5.' };
    }
    const groupPart = parts[0].trim();
    const threadPart = parts[1].trim();
    const botMatch = groupPart.match(BOT_API_SUPERGROUP_RE);
    const internalGroupId = botMatch ? botMatch[1] : groupPart;

    if (!INTERNAL_GROUP_RE.test(internalGroupId)) {
      return { ok: false, error: 'Invalid supergroup ID before /.' };
    }
    if (!/^\d+$/.test(threadPart)) {
      return { ok: false, error: 'Thread ID after / must be numeric.' };
    }
    const threadId = Number(threadPart);
    if (!Number.isSafeInteger(threadId) || threadId <= 1) {
      return { ok: false, error: 'Thread ID must be > 1 (1 is General).' };
    }
    return {
      ok: true,
      value: {
        internalGroupId,
        chatId: `-100${internalGroupId}`,
        messageThreadId: threadId,
      },
    };
  }

  const botMatch = input.match(BOT_API_SUPERGROUP_RE);
  const internalGroupId = botMatch ? botMatch[1] : input;
  if (!INTERNAL_GROUP_RE.test(internalGroupId)) {
    return { ok: false, error: 'Enter a valid group ID (e.g., 6082520260).' };
  }
  return {
    ok: true,
    value: {
      internalGroupId,
      chatId: `-100${internalGroupId}`,
      messageThreadId: null,
    },
  };
}

export function parseTopicFieldInput(rawInput: string): {
  valid: boolean;
  chatId: string | null;
  threadId: number | null;
  error: string | null;
} {
  const input = rawInput.trim();
  if (!input) {
    return { valid: true, chatId: null, threadId: null, error: null };
  }

  if (input.includes('/') || input.includes('t.me/')) {
    const res = parseTelegramIdentifier(input);
    if (!res.ok) {
      return { valid: false, chatId: null, threadId: null, error: res.error };
    }
    if (res.value.messageThreadId === null) {
      return {
        valid: false,
        chatId: res.value.chatId,
        threadId: null,
        error: 'Include topic ID after / (e.g., 6082520260/5).',
      };
    }
    return {
      valid: true,
      chatId: res.value.chatId,
      threadId: res.value.messageThreadId,
      error: null,
    };
  }

  if (!/^\d+$/.test(input)) {
    return {
      valid: false,
      chatId: null,
      threadId: null,
      error: 'Enter thread ID (e.g., 5) or 6082520260/5.',
    };
  }
  const num = Number(input);
  if (!Number.isSafeInteger(num) || num <= 1) {
    return {
      valid: false,
      chatId: null,
      threadId: num,
      error: 'Must be > 1 (1 is General).',
    };
  }
  return { valid: true, chatId: null, threadId: num, error: null };
}
