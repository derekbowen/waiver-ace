import { supabase } from '@/integrations/supabase/client';
import { FunctionsHttpError } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
export type CrmRecord = Database['public']['Tables']['crm_records']['Row'];
export type Conversation = Pick<Database['public']['Tables']['crm_conversations']['Row'],'id'|'status'|'control'|'record_id'|'assigned_to'|'origin_path'|'last_activity_at'>;
export type Message = Pick<Database['public']['Tables']['crm_messages']['Row'],'id'|'role'|'content'|'created_at'>;
export type CrmSettings = Database['public']['Tables']['crm_settings']['Row'];
export type CrmTask = Database['public']['Tables']['crm_tasks']['Row'];
export type Campaign = Database['public']['Tables']['crm_campaigns']['Row'];
export type Activity = Database['public']['Tables']['crm_activities']['Row'];
export type MuseKey = Omit<Database['public']['Tables']['crm_api_keys']['Row'],'key_hash'|'created_by'>;
export async function crmCall<T>(action:string, params:Record<string,unknown>={}, fn='crm-admin'):Promise<T> {
  const {data,error}=await supabase.functions.invoke(fn,{body:{action,...params}});
  if(error){
    let message=error.message;
    if(error instanceof FunctionsHttpError){try {const body=await error.context.json();message=body.error??message;}catch{ /* Keep the safe original error */ }}
    throw new Error(message);
  }
  return data as T;
}
export interface ChatState {token?:string; conversation:{id:string;status:string;control:string}; messages:Message[];ai_enabled:boolean}
export function acquisitionSource() {
  const q=new URLSearchParams(window.location.search);
  return {referrer:document.referrer.slice(0,2048),utm_source:q.get('utm_source')?.slice(0,255),utm_medium:q.get('utm_medium')?.slice(0,255),utm_campaign:q.get('utm_campaign')?.slice(0,255)};
}