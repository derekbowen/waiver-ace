import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { z } from 'npm:zod@3.25.76';
import { authenticateCronRequest } from '../_shared/cron-auth.ts';
import { isTrustedServiceBearer } from '../_shared/service-auth.ts';
import { buildEmail, sendEmail } from '../_shared/email-builder.ts';
import { reminderEligible } from '../_shared/reminder-policy.ts';
import { sendBookingReminders } from '../_shared/booking-reminders.ts';

Deno.serve(async (req: Request) => {
  const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...corsHeaders,'Content-Type':'application/json'}});
  if(req.method==='OPTIONS')return new Response('ok',{headers:corsHeaders});
  const url=Deno.env.get('SUPABASE_URL'),key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if(!url || !key)return reply({error:'Configuration unavailable'},500);
  const token=req.headers.get('authorization')?.replace(/^Bearer /,'');
  if(!await isTrustedServiceBearer(url,key,token)) {
    const authFailure=authenticateCronRequest(req);if(authFailure)return authFailure;
  }
  try {
    const input=z.object({dry_run:z.boolean().default(false),envelope_id:z.string().uuid().optional()}).parse(await req.json());
    const client=createClient(url,key);
    const {data:policy,error:policyError}=await client.from('waiver_reminder_policy').select('activated_at').eq('id',1).single();
    if(policyError || !policy)throw new Error('Prospective reminder policy unavailable');
    let query=client.from('envelopes').select('id,created_at,expires_at,signer_email,signer_name,signing_token,org_id,reminder_count,status,is_group_waiver,signed_at')
      .in('status',['sent','viewed']).eq('is_group_waiver',false).gte('created_at',policy.activated_at)
      .or(`and(reminder_count.lt.3,created_at.lte.${new Date(Date.now()-24*60*60*1000).toISOString()}),expires_at.lte.${new Date().toISOString()}`)
      .order('created_at').limit(50);
    if(input.envelope_id)query=query.eq('id',input.envelope_id);
    const {data:rows,error}=await query;if(error)throw error;
    const now=Date.now(),result={reminders_queued:0,expirations_queued:0,eligible:0,errors:0,dry_run:input.dry_run,prospective_since:policy.activated_at};
    for(const e of rows || []) {
      const expired=e.expires_at && Date.parse(e.expires_at)<=now;
      if(!expired && !reminderEligible(e,policy.activated_at,now))continue;
      result.eligible++;
      if(input.dry_run)continue;
      try {
        const kind=expired?'expired':'reminder';
        const {data:org,error:orgError}=await client.from('organizations').select('name').eq('id',e.org_id).single();if(orgError)throw orgError;
        const html=buildEmail({previewText:expired?'Your waiver link has expired':'Your waiver is waiting for your signature',orgName:org?.name || 'Rental Waivers',greeting:`Hi ${e.signer_name || 'there'},`,sections:expired?[{type:'text',content:'Your waiver link has expired. Please contact the rental operator for a new link.'}]:[{type:'text',content:'You have a waiver awaiting your signature.'},{type:'button',content:'Review & Sign Now',href:`${Deno.env.get('SITE_URL') || 'https://rentalwaivers.com'}/sign/${e.signing_token}`}],footerText:'This is an automated waiver notice.'});
        const sent=await sendEmail({to:e.signer_email,subject:expired?'Your waiver link has expired':'Reminder: Your waiver is waiting for your signature',html,templateName:`waiver-${kind}`,envelopeId:e.id,idempotencyKey:`waiver-${kind}-${e.id}-${expired?0:e.reminder_count+1}`,durable:true,lifecycle:{kind,expectedCount:e.reminder_count}});
        if(!sent.success)throw new Error('Queue rejected notice');
        if(sent.queued){if(expired)result.expirations_queued++;else result.reminders_queued++;}
      }catch {result.errors++;}
    }
    // Pre-session reminders for scheduling bookings. A failure here never hides the results above.
    let booking:Record<string,number>={};
    if(!input.envelope_id){try{booking=await sendBookingReminders(client,now,input.dry_run);}catch{booking={booking_reminder_errors:1};}}
    return reply({...result,...booking},result.errors||booking.booking_reminder_errors?500:200);
  }catch(error){console.error('Lifecycle processing failed',error instanceof Error?error.message:'Unknown error');return reply({error:'Lifecycle processing failed'},error instanceof z.ZodError?400:500);}
});
