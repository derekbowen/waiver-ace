import { describe,it,expect,vi } from 'vitest';
import { deliverAndRecord } from '../../supabase/functions/_shared/queued-delivery';
describe('queue delivery failure recovery',()=>{
  it('reuses the same identity after a provider outage',async()=>{
    const send=vi.fn().mockRejectedValueOnce(new Error('503')).mockResolvedValueOnce({id:'accepted'}),log=vi.fn();
    await expect(deliverAndRecord('waiver-receipt-1',send,log)).rejects.toThrow('503');
    expect(log).not.toHaveBeenCalled();
    await deliverAndRecord('waiver-receipt-1',send,log);
    expect(send.mock.calls).toEqual([['waiver-receipt-1'],['waiver-receipt-1']]);expect(log).toHaveBeenCalledTimes(1);
  });
  it('does not acknowledge a receipt when durable success logging fails',async()=>{
    await expect(deliverAndRecord('receipt',async()=>({id:'accepted'}),async()=>{throw new Error('log unavailable');})).rejects.toThrow('log unavailable');
  });
  it('does not send a receipt without a stable identity',async()=>{
    const send=vi.fn();await expect(deliverAndRecord('',send,async()=>{})).rejects.toThrow('Persistent email identity required');expect(send).not.toHaveBeenCalled();
  });
  it('does not mark rate-limited delivery as sent',async()=>{
    const log=vi.fn();await expect(deliverAndRecord('receipt',async()=>{throw new Error('429');},log)).rejects.toThrow('429');expect(log).not.toHaveBeenCalled();
  });
});