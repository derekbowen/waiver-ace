import { useEffect, useRef, useState } from 'react';
import { X, Send, MessageSquare, Bot, UserRound, Trash2, Mail } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { useLocation } from 'react-router-dom';
import { crmCall, acquisitionSource, type ChatState } from '@/lib/crm-client';
import { getSignupPlatform } from '@/lib/platform';
import { useAuth } from '@/contexts/AuthContext';
import { chatStorageKey, isUnavailableChat } from '@/lib/chat-session';
export default function SupportChatWidget(){
 const {user,loading}=useAuth();
 if(loading)return null;
 return <SupportChatSession key={user?.id??'visitor'} storage={chatStorageKey(user?.id)} />;
}
function SupportChatSession({storage:STORAGE}:{storage:string}){
 const {pathname}=useLocation();const [open,setOpen]=useState(false);const [state,setState]=useState<ChatState|null>(null);const [token,setToken]=useState(()=>{try{return localStorage.getItem(STORAGE)??'';}catch{return '';}});const [input,setInput]=useState('');const [loading,setLoading]=useState(false);const [error,setError]=useState('');const [contactOpen,setContactOpen]=useState(false);const [email,setEmail]=useState('');const [name,setName]=useState('');const [company,setCompany]=useState('');const [marketing,setMarketing]=useState(false);const [followup,setFollowup]=useState(false);const scroll=useRef<HTMLDivElement>(null);
 const source=useRef(acquisitionSource());const pending=useRef<{id:string;message:string}|null>(null);const [retry,setRetry]=useState(0);const mounted=useRef(true);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 const call=async(action:string,params:Record<string,unknown>={})=>{
  try{return await crmCall<ChatState>(action,{...(token?{token}:{}),path:pathname,source:source.current,platform:getSignupPlatform(),...params},'crm-chat');}
  catch(e){
   if(token&&isUnavailableChat(e)&&mounted.current){
    // Forget only this browser's pointer, never delete or claim the other account's conversation.
    try{localStorage.removeItem(STORAGE);}catch{ /* Ignore storage failures */ }
    setState(null);setContactOpen(false);pending.current=null;setToken('');
    throw new Error('Your previous chat is unavailable. Starting a new conversation…');
   }
   throw e;
  }
 };
 useEffect(()=>{if(!open)return;let active=true;setLoading(true);setError('');void call('open').then(r=>{if(!active)return;setState(r);if(r.token){setToken(r.token);try{localStorage.setItem(STORAGE,r.token);}catch{ /* This visit still works without storage */ }}}).catch(e=>{if(active)setError(e.message);}).finally(()=>{if(active)setLoading(false);});return()=>{active=false;};},[open,token,retry]);
 useEffect(()=>{if(!open||!token||!state)return;const timer=setInterval(()=>{void call('read').then(setState).catch(()=>{});},15000);return()=>clearInterval(timer);},[open,token,pathname,state?.conversation.id]);
 useEffect(()=>{scroll.current?.scrollTo({top:scroll.current.scrollHeight,behavior:'auto'});},[state?.messages.length]);
 const send=async(e:React.FormEvent)=>{e.preventDefault();if(!input.trim()||loading||!state)return;const message=input.trim();if(pending.current?.message!==message)pending.current={id:crypto.randomUUID(),message};setLoading(true);setError('');try{const r=await call('message',{message,request_id:pending.current.id});setState(r);setInput('');pending.current=null;}catch(e){setError(e instanceof Error?e.message:'Message could not be sent.');}finally{setLoading(false);}};
 if(pathname==='/app'||pathname.startsWith('/admin/crm'))return null;
 const human=state?.conversation.control==='human';
 return <>
 {open&&<section aria-label="Support conversation" className="fixed bottom-24 right-4 z-[60] flex h-[min(34rem,calc(100dvh-9rem))] w-[min(24rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-lg border bg-background shadow-xl">
  <header className="flex items-center justify-between border-b bg-muted/50 px-4 py-3"><div className="flex items-center gap-3">{human?<UserRound className="h-5 w-5 text-primary"/>:<Bot className="h-5 w-5 text-primary"/>}<div><p className="text-sm font-semibold">{human?'RentalWaivers team':'RentalWaivers AI assistant'}</p><p className="text-xs text-muted-foreground">{human?(state?.conversation.status==='waiting'?'Waiting for a team member':'Human conversation'):'Sales & support'}</p></div></div><Button variant="ghost" size="icon" aria-label="Close chat" className="h-8 w-8" onClick={()=>setOpen(false)}><X className="h-4 w-4"/></Button></header>
  <p className="border-b px-4 py-2 text-xs text-muted-foreground">Conversations are stored. Don’t share card details, licenses or signed waiver contents. <a href="/privacy" className="underline">Privacy</a></p>
  <div ref={scroll} className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4"><p className="text-sm">Hi! What can we help you with today?</p>{state?.messages.map(m=><div key={m.id} className={m.role==='user'?'ml-6':'mr-4'}><p className="mb-1 text-xs text-muted-foreground">{m.role==='user'?'You':m.role==='human'?'Team member':'AI assistant'}</p><p className={`whitespace-pre-wrap break-words text-sm ${m.role==='user'?'rounded-md bg-primary px-3 py-2 text-primary-foreground':''}`}>{m.content}</p></div>)}{loading&&<p role="status" className="text-sm text-muted-foreground">Please wait…</p>}{error&&<p role="alert" className="text-sm text-destructive">{error}</p>}{error&&!state&&!loading&&<Button variant="outline" size="sm" onClick={()=>setRetry(v=>v+1)}>Retry connection</Button>}
  {contactOpen&&<form className="space-y-3 border-t pt-4" onSubmit={async e=>{e.preventDefault();setLoading(true);setError('');try{const r=await call('contact',{request_id:crypto.randomUUID(),contact:{email,name,business_name:company,marketing_consent:marketing,followup_permission:followup}});setState(r);setContactOpen(false);}catch(e){setError(e instanceof Error?e.message:'Unable to save contact');}finally{setLoading(false);}}}><Input aria-label="Your name (optional)" placeholder="Name (optional)" value={name} onChange={e=>setName(e.target.value)} maxLength={255}/><Input aria-label="Business name (optional)" placeholder="Business (optional)" value={company} onChange={e=>setCompany(e.target.value)} maxLength={255}/><Input aria-label="Your email" type="email" required placeholder="Email" value={email} onChange={e=>setEmail(e.target.value)} maxLength={255}/><Label className="flex items-start gap-2 text-xs"><Checkbox checked={followup} onCheckedChange={v=>setFollowup(v===true)}/>Email me about this conversation.</Label><Label className="flex items-start gap-2 text-xs"><Checkbox checked={marketing} onCheckedChange={v=>setMarketing(v===true)}/>Send me optional product news and offers. I can unsubscribe.</Label><Button size="sm" disabled={loading}>Save contact</Button></form>}
  </div>
  <form onSubmit={send} className="flex gap-2 border-t p-3"><Input aria-label="Chat message" value={input} onChange={e=>setInput(e.target.value)} placeholder="Ask a question…" maxLength={800} disabled={!state}/><Button type="submit" size="icon" aria-label="Send message" disabled={loading||!input.trim()||!state}><Send className="h-4 w-4"/></Button></form>
  <footer className="flex flex-wrap items-center justify-between gap-1 border-t p-2"><Button variant="ghost" size="sm" disabled={!state||loading||human} onClick={async()=>{setLoading(true);try{setState(await call('human',{request_id:crypto.randomUUID()}));}catch(e){setError(e instanceof Error?e.message:'Unable to request help');}finally{setLoading(false);}}}><UserRound className="mr-1 h-3 w-3"/>Human help</Button><Button variant="ghost" size="sm" disabled={!state} onClick={()=>setContactOpen(v=>!v)}><Mail className="mr-1 h-3 w-3"/>Leave email</Button><Button variant="ghost" size="icon" className="h-8 w-8" aria-label="Delete conversation" disabled={!state} onClick={async()=>{if(!window.confirm('Delete this conversation?'))return;try{await call('delete');localStorage.removeItem(STORAGE);setState(null);setToken('');}catch(e){setError(e instanceof Error?e.message:'Unable to delete');}}}><Trash2 className="h-3.5 w-3.5"/></Button></footer>
  <a href="sms:+19092728096" className="border-t py-2 text-center text-xs text-muted-foreground underline">Text support: 909-272-8096</a>
 </section>}
 <Button onClick={()=>setOpen(v=>!v)} aria-label="Open support chat" className="fixed bottom-20 right-4 z-[60] gap-2 rounded-full shadow-lg md:bottom-5"><MessageSquare className="h-5 w-5"/><span className="hidden sm:inline">Need help?</span></Button>
 </>;
}