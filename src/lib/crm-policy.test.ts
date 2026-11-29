import { describe, it, expect } from 'vitest';
import { TRAFFIC_DEFAULTS, MANUAL_STAGES, canSyncMarketing, normalizeDomain, verifiedStage, reserveAiCredits, verifyEmailitSignature } from '../../supabase/functions/_shared/crm-policy';
describe('CRM approved traffic and security rules',()=>{
 it('limits visitor requests to 10 per minute',()=>expect(TRAFFIC_DEFAULTS.visitorPerMinute).toBe(10));
 it('limits IP requests to 50 per hour',()=>expect(TRAFFIC_DEFAULTS.ipPerHour).toBe(50));
 it('limits Muse requests to 120 per minute',()=>expect(TRAFFIC_DEFAULTS.musePerMinute).toBe(120));
 it('limits bulk prospects to 100 records',()=>expect(TRAFFIC_DEFAULTS.bulkMax).toBe(100));
 it('does not allow manually asserting paid customer stages',()=>expect(MANUAL_STAGES).not.toContain('paying_customer'));
 it('does not sync scraped prospects without opt-in',()=>expect(canSyncMarketing({email:'lead@example.com',marketing_consent:'unknown'},true,false)).toBe(false));
 it('requires admin approval even with voluntary consent',()=>expect(canSyncMarketing({email:'lead@example.com',marketing_consent:'opted_in',consent_at:'2026-11-29',consent_source:'visitor'},false,false)).toBe(false));
 it('suppression overrides opt-in',()=>expect(canSyncMarketing({email:'lead@example.com',marketing_consent:'opted_in',consent_at:'2026-11-29',consent_source:'visitor'},true,true)).toBe(false));
 it('merges normalized www domains',()=>expect(normalizeDomain('https://www.Example.com/path')).toBe('example.com'));
 it('advances only from verified purchase counts',()=>{expect(verifiedStage(0)).toBe('registered');expect(verifiedStage(1)).toBe('paying_customer');expect(verifiedStage(2)).toBe('repeat_customer');});
 it('reserves bounded output spend before inference',()=>expect(reserveAiCredits('hello',512)).toBeCloseTo(0.1026));
 it('rejects unsigned webhook events',async()=>expect(await verifyEmailitSignature('[]',null,null,'secret')).toBe(false));
 it('rejects replayed webhook timestamps',async()=>expect(await verifyEmailitSignature('[]','a'.repeat(64),'1','secret',1000)).toBe(false));
});