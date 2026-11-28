import { describe, it, expect } from 'vitest';
import { reminderEligible } from '../../supabase/functions/_shared/reminder-policy';
const boundary='2026-11-28T02:00:00Z',now=Date.parse('2026-11-30T02:00:00Z');
const waiver={created_at:'2026-11-28T03:00:00Z',status:'sent',reminder_count:0};
describe('prospective waiver reminders',()=>{
  it('never replays historical waivers',()=>expect(reminderEligible({...waiver,created_at:'2026-11-27T03:00:00Z'},boundary,now)).toBe(false));
  it('waits 24 hours before the first reminder',()=>{expect(reminderEligible(waiver,boundary,Date.parse('2026-11-29T02:59:59Z'))).toBe(false);expect(reminderEligible(waiver,boundary,Date.parse('2026-11-29T03:00:00Z'))).toBe(true);});
  it('allows no more than three automatic reminders',()=>{expect(reminderEligible({...waiver,reminder_count:2},boundary,now)).toBe(true);expect(reminderEligible({...waiver,reminder_count:3},boundary,now)).toBe(false);});
  it('spaces reminders by 24 hours',()=>{expect(reminderEligible(waiver,boundary,now,'2026-11-29T02:00:01Z')).toBe(false);expect(reminderEligible(waiver,boundary,now,'2026-11-29T02:00:00Z')).toBe(true);});
  it('does not remind signed waivers',()=>expect(reminderEligible({...waiver,status:'completed'},boundary,now)).toBe(false));
  it('does not remind expired waivers',()=>expect(reminderEligible({...waiver,expires_at:'2026-11-30T02:00:00Z'},boundary,now)).toBe(false));
});