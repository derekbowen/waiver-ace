export const MAX_AUTOMATIC_REMINDERS = 3;
export const REMINDER_INTERVAL_MS = 24 * 60 * 60 * 1000;
export function reminderEligible(e: {created_at:string; status:string; reminder_count:number; expires_at?:string|null; signed_at?:string|null; is_group_waiver?:boolean}, boundary:string, now:number, lastReminder?:string|null) {
  return ['sent','viewed'].includes(e.status) && !e.is_group_waiver && !e.signed_at
    && Date.parse(e.created_at)>=Date.parse(boundary)
    && Date.parse(e.created_at)<=now-REMINDER_INTERVAL_MS
    && e.reminder_count<MAX_AUTOMATIC_REMINDERS
    && (!e.expires_at || Date.parse(e.expires_at)>now)
    && (!lastReminder || Date.parse(lastReminder)<=now-REMINDER_INTERVAL_MS);
}