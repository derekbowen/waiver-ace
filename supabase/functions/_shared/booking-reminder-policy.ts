/** True when a reminder is due now: its time has come, the session has not started, and the waiver is still open. */
export function bookingReminderDue(w: { status: string; payload: Record<string, unknown> | null }, nowMs: number): boolean {
  const due = Date.parse(String(w.payload?.remind_at || '')), start = Date.parse(String(w.payload?.event_start || ''));
  return ['sent', 'viewed'].includes(w.status) && Number.isFinite(due) && Number.isFinite(start) && due <= nowMs && start > nowMs;
}

