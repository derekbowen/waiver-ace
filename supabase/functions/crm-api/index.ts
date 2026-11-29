import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { adminDb, json, failure, z, CrmError, settings, hash, limit, readBody, claimRequest, finishRequest, upsertProspect, Prospect } from '../_shared/crm-server.ts';
const SAFE='id,business_name,website,normalized_domain,business_category,location,contact_name,email,phone,estimated_volume,qualification_score,research_evidence,source,stage,created_at,updated_at';
Deno.serve(async req=>{
 let keyId:string|undefined;
 const run=async()=>{
 if(req.method==='OPTIONS')return new Response('ok',{headers:corsHeaders});
 try{
  const db=adminDb();const token=req.headers.get('authorization')?.replace(/^Bearer /i,'');if(!token?.startsWith('rw_muse_'))throw new CrmError(401,'A Muse API key is required');
  const k=await db.from('crm_api_keys').select('id,scopes,active,expires_at').eq('key_hash',await hash(token)).maybeSingle();
  if(k.error||!k.data||!k.data.active||Date.parse(k.data.expires_at)<=Date.now())throw new CrmError(401,'Invalid or expired API key');
  keyId=k.data.id;
  const s=await settings(db);if(!s.muse_enabled)throw new CrmError(503,'Muse access is paused');
  await limit(db,'muse',k.data.id,s.muse_per_minute,60);
  const path=new URL(req.url).pathname.split('/api/v1/crm/')[1]??'';const parts=path.split('/');const url=new URL(req.url);
  const needed=parts[0]==='health'?null:parts[0]==='metrics'?'metrics:read':parts[0]==='tasks'?(req.method==='GET'?'tasks:read':'tasks:write'):['notes','activities','research','outreach-drafts'].includes(parts[2])?'activities:write':req.method==='GET'?'prospects:read':'prospects:write';
  if(needed&&!k.data.scopes.includes(needed))throw new CrmError(403,'This API key does not have the required scope');
  await db.from('crm_api_keys').update({last_used_at:new Date().toISOString()}).eq('id',k.data.id);
  if(path==='health'&&req.method==='GET')return json({status:'ok',version:'1',bulk_limit:s.bulk_limit});
  const page=z.coerce.number().int().min(0).max(100000).parse(url.searchParams.get('page')??0);
  if(parts[0]==='prospects'&&req.method==='GET'){
    let q=db.from('crm_records').select(SAFE,{count:'exact'}).is('org_id',null).order('created_at',{ascending:false});
    if(parts[1])q=q.eq('id',z.string().uuid().parse(parts[1]));else{const domain=url.searchParams.get('domain');if(domain)q=q.eq('normalized_domain',domain.toLowerCase().replace(/^www\./,''));q=q.range(page*25,page*25+24);}
    const r=await q;if(r.error)throw r.error;return json({data:r.data??[],total:r.count,page});
  }
  if(parts[0]==='tasks'&&req.method==='GET'){
    const r=await db.from('crm_tasks').select('id,title,status,due_at,record_id,crm_records!inner(org_id)').eq('assigned_key_id',k.data.id).is('crm_records.org_id',null).range(page*25,page*25+24);if(r.error)throw r.error;return json({data:r.data??[],page});
  }
  if(path==='metrics'&&req.method==='GET'){const r=await db.from('crm_activities').select('id',{count:'exact',head:true}).eq('metadata->>api_key_id',k.data.id);return json({research_activities:r.count??0});}
  if(!['POST','PATCH'].includes(req.method))throw new CrmError(405,'Unsupported method');
  const body=await readBody(req);const key=z.string().min(8).max(128).parse(req.headers.get('idempotency-key'));
  const old=await claimRequest(db,k.data.id,key,{path,method:req.method,body});if(old)return json(old);
  let result:unknown;
  try{
    if(path==='prospects'&&req.method==='POST')result={id:await upsertProspect(db,body)};
    else if(path==='prospects/bulk'&&req.method==='POST'){
      const b=z.object({prospects:z.array(Prospect).min(1).max(s.bulk_limit)}).strict().parse(body);const results=[];
      for(const p of b.prospects){try{results.push({id:await upsertProspect(db,p),ok:true});}catch{results.push({business_name:p.business_name,ok:false,error:'Identity conflict; administrator review required'});}}
      result={results};
    }else if(parts[0]==='prospects'&&parts[1]){
      const id=z.string().uuid().parse(parts[1]);const rec=await db.from('crm_records').select('id').eq('id',id).is('org_id',null).maybeSingle();if(!rec.data)throw new CrmError(404,'Prospect not found');
      if(parts.length===2&&req.method==='PATCH'){
        const p=z.object({estimated_volume:z.number().int().min(0).max(10000000).optional(),qualification_score:z.number().int().min(0).max(100).optional(),research_evidence:Prospect.shape.research_evidence.optional(),stage:z.enum(['research_required','qualified_prospect']).optional()}).strict().parse(body);
        const r=await db.from('crm_records').update({...p,updated_at:new Date().toISOString()}).eq('id',id).is('org_id',null);if(r.error)throw r.error;result={id,ok:true};
      }else if(['activities','notes','research','outreach-drafts'].includes(parts[2])&&req.method==='POST'){
        const p=z.object({content:z.string().trim().min(1).max(4000),source_url:z.string().url().optional()}).strict().parse(body);
        const r=await db.from('crm_activities').insert({record_id:id,kind:parts[2]==='outreach-drafts'?'outreach_draft':parts[2],content:p.content,metadata:{api_key_id:k.data.id,source_url:p.source_url},event_key:`muse:${k.data.id}:${key}`});if(r.error)throw r.error;result={ok:true};
      }else throw new CrmError(404,'Endpoint not found');
    }else if(parts[0]==='tasks'&&parts[1]&&req.method==='PATCH'){
      const p=z.object({status:z.enum(['in_progress','completed'])}).strict().parse(body);const r=await db.from('crm_tasks').update(p).eq('id',z.string().uuid().parse(parts[1])).eq('assigned_key_id',k.data.id).select('id');if(r.error)throw r.error;if(!r.data?.length)throw new CrmError(404,'Assigned task not found');result={ok:true};
    }else throw new CrmError(404,'Endpoint not found');
  }catch(e){await finishRequest(db,k.data.id,key,{error:e instanceof CrmError?e.message:'Invalid request',failed:true});throw e;}
  await db.from('crm_activities').insert({kind:'muse.request',metadata:{api_key_id:k.data.id,path},event_key:`api:${k.data.id}:${key}`});
  await finishRequest(db,k.data.id,key,result);return json(result);
 }catch(e){return failure(e);}
 };
 const response=await run();
 if(keyId){const r=await adminDb().rpc('crm_record_api_usage',{p_key:keyId,p_status:response.status});if(r.error)console.error('CRM API usage recording failed');}
 return response;
});