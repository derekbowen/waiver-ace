import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { z } from 'npm:zod@3.25.76';
Deno.serve(async req=>{
  const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...corsHeaders,'Content-Type':'application/json'}});
  if(req.method==='OPTIONS')return new Response('ok',{headers:corsHeaders});
  try{
    const url=Deno.env.get('SUPABASE_URL'),key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if(!url || !key)return reply({error:'Server configuration error'},500);
    const client=createClient(url,key);
    const token=req.headers.get('authorization')?.replace(/^Bearer /,'');
    if(!token)return reply({error:'Unauthorized'},401);
    const {data:auth,error:authErr}=await client.auth.getUser(token);
    if(authErr || !auth.user)return reply({error:'Unauthorized'},401);
    const parsed=z.object({envelope_id:z.string().uuid()}).safeParse(await req.json());
    if(!parsed.success)return reply({error:'Valid waiver ID required'},400);
    const {data:profile}=await client.from('profiles').select('org_id').eq('user_id',auth.user.id).single();
    const {data:e}=await client.from('envelopes').select('org_id,pdf_storage_key,status').eq('id',parsed.data.envelope_id).single();
    if(!e || !profile?.org_id || e.org_id!==profile.org_id)return reply({error:'Waiver not found'},404);
    if(!e.pdf_storage_key)return reply({error:'Signed PDF needs recovery; contact the business'},409);
    const {data:file,error:fileErr}=await client.storage.from('waiver-pdfs').info(e.pdf_storage_key);
    if(fileErr || !file)return reply({error:'Signed PDF needs recovery; contact the business'},409);
    const {data:link,error}=await client.storage.from('waiver-pdfs').createSignedUrl(e.pdf_storage_key,60);
    if(error || !link)return reply({error:'Download unavailable'},500);
    return reply({download_url:link.signedUrl,expires_in:60});
  }catch(error){console.error('PDF download failed',error);return reply({error:'Download unavailable'},500);}
});
