import { CrmError } from './crm-server.ts';
export async function emailitProvider(path:string,method='GET',body?:unknown,extra:Record<string,string>={}){
  const key=Deno.env.get('UDC_EMAILIT_API_KEY'),gateway=Deno.env.get('LOVABLE_API_KEY');
  if(!key||!gateway)throw new CrmError(503,'Emailit connection is not configured');
  const r=await fetch(`https://connector-gateway.lovable.dev/udc_emailit${path}`,{method,headers:{Authorization:`Bearer ${gateway}`,'X-Connection-Api-Key':key,'Content-Type':'application/json',...extra},body:body?JSON.stringify(body):undefined});
  const raw=await r.text();if(!r.ok){console.error('Emailit provider failure',r.status,raw.slice(0,600));throw new CrmError(r.status,`Emailit ${r.status}: ${raw.slice(0,600)}`);}
  try{return JSON.parse(raw);}catch{throw new CrmError(502,'Emailit returned an invalid response');}
}