// Never migrate the old shared rw_chat_session_v1 token: it may belong to a different account.
export function chatStorageKey(userId?: string): string {
  return `rw_chat_session_v2:${userId ? `account:${userId}` : 'visitor'}`;
}

export function isUnavailableChat(error: unknown): boolean {
  return error instanceof Error && /conversation belongs to another account|visitor session has expired|visitor session is required/i.test(error.message);
}