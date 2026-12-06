import { describe, expect, it } from 'vitest';
import { emailControlBlockers } from './crm-email-controls';

const verified = { webhook_verified_at: '2026-12-06', webhook_configured_at: '2026-12-06', dns_verified_at: '2026-12-06' };
describe('CRM email activation prerequisites', () => {
  it('blocks activation when the callback is unverified even after a signed test', () => {
    expect(emailControlBlockers({ ...verified, webhook_configured_at: null }).activation).toHaveLength(1);
  });
  it('blocks activation without a signed webhook test', () => {
    expect(emailControlBlockers({ ...verified, webhook_verified_at: null }).activation).toHaveLength(1);
  });
  it('requires DNS for inbound replies but not outbound activation', () => {
    const blockers = emailControlBlockers({ ...verified, dns_verified_at: null });
    expect(blockers.activation).toHaveLength(0);
    expect(blockers.inbound).toHaveLength(1);
  });
  it('removes UI blockers once all recorded prerequisites are verified', () => {
    expect(emailControlBlockers(verified)).toEqual({ activation: [], inbound: [] });
  });
});