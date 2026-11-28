import { createClient } from 'npm:@supabase/supabase-js@2';
export async function isTrustedServiceBearer(url:string,key:string,token:string|undefined){
 if(!token)return false;
 if(token===key)return true;
 // Validate alternate live service credentials through PostgREST, not decoded claims.
 // EXECUTE is granted exclusively to service_role; authenticated/anon cannot pass.
 const caller=createClient(url,key,{global:{headers:{Authorization:`Bearer ${token}`}},auth:{persistSession:false}});
 const {data,error}=await caller.rpc('authorize_document_maintenance');
 return !error && data===true;
}
