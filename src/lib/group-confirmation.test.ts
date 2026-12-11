import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { z } from 'zod';
import { describe, expect, it, vi } from 'vitest';

// Execute the actual function entrypoint with isolated storage/email providers.
// Never contacts production, creates customer data, or sends real messages.
async function receipt(email: string, token = 'group-token') {
  const envelopeId = '11111111-1111-4111-8111-111111111111';
  const signature = { id: 'signature-1', signer_name: 'John Doe', signer_email: 'john@gmail.com', signed_at: '2026-12-05T10:00:00Z' };
  const rows: Record<string, unknown> = {
    envelopes: { id: envelopeId, org_id: 'org-1', group_token: 'group-token', is_group_waiver: true, signer_email: 'group@placeholder.local', template_versions: { template_id: 'template-1' } },
    organizations: { name: 'Test Operator' }, templates: { name: 'Test Waiver' },
    group_signatures: [signature], user_roles: [{ user_id: 'admin-1' }], profiles: [{ email: 'host@example.com' }],
  };
  const pdf = vi.fn().mockResolvedValue('signed.pdf');
  const send = vi.fn().mockResolvedValue({ success: true });
  const db = {
    from(table: string) {
      const result = { data: rows[table], error: null };
      const chain: Record<string, unknown> = {};
      for (const method of ['select', 'eq', 'order', 'limit', 'in']) chain[method] = () => chain;
      chain.single = async () => result;
      chain.then = (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve);
      return chain;
    },
    storage: { from: () => ({ createSignedUrl: async () => ({ data: { signedUrl: 'https://example.com/signed.pdf' }, error: null }) }) },
  };
  const source = readFileSync('supabase/functions/send-completion-email/index.ts', 'utf8').replace(/^import .*;\s*$/gm, '');
  const code = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None } }).outputText;
  let handler: ((request: Request) => Promise<Response>) | undefined;
  new Function('serve', 'createClient', 'buildEmail', 'escapeHtml', 'sendEmail', 'checkRateLimit', 'rateLimitResponse', 'corsHeaders', 'ensureWaiverDocument', 'z', 'isTrustedServiceBearer', 'Deno', code)(
    (fn: typeof handler) => { handler = fn; }, () => db, () => '<p>Receipt</p>', (v: unknown) => String(v ?? ''), send, () => true, () => new Response(null, { status: 429 }), {}, pdf, z, async () => false, { env: { get: () => 'test-only' } },
  );
  if (!handler) throw new Error('Function did not register its handler');
  const response = await handler(new Request('https://example.com/receipt', { method: 'POST', body: JSON.stringify({ envelope_id: envelopeId, group_token: token, group_signer_name: 'John Doe', group_signer_email: email }) }));
  return { response, pdf, send };
}

describe('group completion receipts match recorded email identity', () => {
  it.each(['John@Gmail.com', 'JOHN@GMAIL.COM', 'john@gmail.com', '  John@Gmail.com  '])('creates the PDF and both receipts for %s', async (email) => {
    const { response, pdf, send } = await receipt(email);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true, emails_queued: 2, pdf_generated: true });
    expect(pdf).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ to: 'john@gmail.com', idempotencyKey: expect.stringContaining(':signature-1:signer') }));
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ to: ['host@example.com'], idempotencyKey: expect.stringContaining(':signature-1:admin') }));
  });
  it('rejects a different email before generating a PDF or sending receipts', async () => {
    const { response, pdf, send } = await receipt('other@gmail.com');
    expect(response.status).toBe(409);
    expect(pdf).not.toHaveBeenCalled(); expect(send).not.toHaveBeenCalled();
  });
  it('still rejects an invalid signing token before any side effects', async () => {
    const { response, pdf, send } = await receipt('John@Gmail.com', 'wrong-token');
    expect(response.status).toBe(401);
    expect(pdf).not.toHaveBeenCalled(); expect(send).not.toHaveBeenCalled();
  });
});