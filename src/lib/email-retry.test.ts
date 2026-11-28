import { describe,it,expect } from 'vitest';
import { MAX_EMAIL_ATTEMPTS,retryDelaySeconds } from '../../supabase/functions/_shared/email-retry';
describe('bounded email retry policy',()=>{
 it('permits at most five attempts',()=>expect(MAX_EMAIL_ATTEMPTS).toBe(5));
 it('backs off exponentially',()=>expect([1,2,3,4,5].map(n=>retryDelaySeconds(n))).toEqual([30,60,120,240,480]));
 it('caps cooldown at fifteen minutes',()=>expect(retryDelaySeconds(30,10000)).toBe(900));
});
