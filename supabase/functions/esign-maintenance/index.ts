import { createClient } from 'npm:@supabase/supabase-js@2';
import { authenticateCronRequest } from '../_shared/cron-auth.ts';
import { isTrustedServiceBearer } from '../_shared/service-auth.ts';
import { createSignatureService } from '../_shared/esign/service.ts';
Deno.serve(async req => {
  const url = Deno.env.get('SUPABASE_URL') ?? '', key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  const bearer = req.headers.get('authorization')?.replace(/^Bearer /, '');
  if (!await isTrustedServiceBearer(url, key, bearer)) { const denied = authenticateCronRequest(req); if (denied) return denied; }
  try {
    const result = await createSignatureService(createClient(url, key, { auth: { persistSession: false } })).recover();
    return Response.json(result, { status: result.errors ? 500 : 200 });
  } catch (e) { console.error('esign maintenance failed', e instanceof Error ? e.message : 'error'); return Response.json({ error: 'Signature recovery pending' }, { status: 500 }); }
});
