// One reminder before a scheduled session, for waivers created by a scheduling connection
// (TidyCal, Calendly). The due time is stored on the waiver when the booking arrives and moves
// with the booking. Runs inside the existing hourly lifecycle job; no timer of its own.
import { buildEmail, sendEmail } from './email-builder.ts';

const SITE = () => Deno.env.get('SITE_URL') || 'https://rentalwaivers.com';

/** True when a reminder is due now: its time has come, the session has not started, and the waiver is still open. */
export function bookingReminderDue(w: { status: string; payload: Record<string, unknown> | null }, nowMs: number): boolean {
  const due = Date.parse(String(w.payload?.remind_at || '')), start = Date.parse(String(w.payload?.event_start || ''));
  return ['sent', 'viewed'].includes(w.status) && Number.isFinite(due) && Number.isFinite(start) && due <= nowMs && start > nowMs;
}

// deno-lint-ignore no-explicit-any
export async function sendBookingReminders(client: any, nowMs: number, dryRun: boolean) {
  const result = { booking_reminders_due: 0, booking_reminders_sent: 0, booking_reminder_errors: 0 };
  const now = new Date(nowMs).toISOString();
  // Stored times are always UTC ISO strings, so text comparison orders them correctly.
  const { data: rows, error } = await client.from('envelopes')
    .select('id,org_id,signer_email,signer_name,signing_token,status,is_group_waiver,group_token,payload')
    .in('status', ['sent', 'viewed']).lte('payload->>remind_at', now).gt('payload->>event_start', now).order('created_at').limit(50);
  if (error) throw error;
  for (const w of rows || []) {
    if (!bookingReminderDue(w, nowMs)) continue;
    const due = String(w.payload.remind_at);
    try {
      // One reminder per scheduled time: a moved booking gets a new time and so one new reminder.
      const { data: done, error: doneError } = await client.from('envelope_events').select('id')
        .eq('envelope_id', w.id).eq('event_type', 'booking.reminder_sent').eq('metadata->>remind_at', due).limit(1);
      if (doneError) throw doneError;
      if (done?.length) continue;
      result.booking_reminders_due++;
      if (dryRun) continue;
      let signed = 0;
      if (w.is_group_waiver) {
        if (!w.group_token) continue;
        const { count } = await client.from('group_signatures').select('id', { count: 'exact', head: true }).eq('envelope_id', w.id);
        signed = count || 0;
      }
      const { data: org } = await client.from('organizations').select('name').eq('id', w.org_id).single();
      const title = String(w.payload.listing_title || 'your booking'), when = String(w.payload.date || '');
      const url = w.is_group_waiver ? `${SITE()}/waiver/${w.group_token}` : `${SITE()}/sign/${w.signing_token}`;
      const html = buildEmail({
        previewText: `Waiver reminder for ${title}`, orgName: org?.name || 'Rental Waivers', greeting: `Hi ${w.signer_name || 'there'},`,
        sections: [
          { type: 'text', content: w.is_group_waiver
            ? `<strong>${title}</strong>${when ? ` is on <strong>${when}</strong>` : ' is coming up'}. Each person attending needs to sign the waiver before the session. ${signed} ${signed === 1 ? 'person has' : 'people have'} signed so far. Please share the link with anyone who has not.`
            : `<strong>${title}</strong>${when ? ` is on <strong>${when}</strong>` : ' is coming up'}, and your waiver is not signed yet. It takes about a minute.` },
          { type: 'button', content: w.is_group_waiver ? 'Open the Group Waiver' : 'Review & Sign Now', href: url },
        ],
        footerText: 'This is an automated waiver notice.',
      });
      const sent = await sendEmail({ to: w.signer_email, subject: `Reminder: waiver for ${title}`, html, templateName: 'booking-reminder',
        envelopeId: w.id, idempotencyKey: `booking-reminder:${w.id}:${due}` });
      if (!sent.success) throw new Error('Reminder was not accepted');
      const { error: logError } = await client.from('envelope_events').insert({ envelope_id: w.id, event_type: 'booking.reminder_sent',
        metadata: { source: 'scheduling_integration', remind_at: due } });
      if (logError) throw logError;
      result.booking_reminders_sent++;
    } catch { result.booking_reminder_errors++; }
  }
  return result;
}
