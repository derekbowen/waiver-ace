// Queue acknowledgement is allowed only after provider acceptance AND durable logging.
export async function deliverAndRecord<T>(identity:string, send:(identity:string)=>Promise<T>, record:(result:T)=>Promise<void>) {
  if(!identity)throw new Error('Persistent email identity required');
  const result=await send(identity);
  await record(result);
  return result;
}