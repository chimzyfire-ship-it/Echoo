const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const root=path.resolve(__dirname,'../..');
function load(file, modules={}, env={}, globals={}) {
 let handler; const exports={};
 const code=ts.transpileModule(fs.readFileSync(path.join(root,file),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 vm.runInNewContext(code,{exports,require:name=>modules[name]??require(name),URL,Request,Response,Headers,TextEncoder,TextDecoder,AbortSignal,Uint8Array,crypto:require('node:crypto').webcrypto,
 Deno:{env:{get:key=>env[key]},serve:fn=>{handler=fn}},...globals});
 return {exports,handler};
}
const jsonResponse=(body,status=200)=>Response.json(body,{status});
function edge(name,db,env={}) {
 const security=load('supabase/functions/_shared/security.ts',{},env).exports;
 return load(`supabase/functions/${name}/index.ts`,{'../_shared/security.ts':security,'../_shared/location.ts':{CORS_HEADERS:{},jsonResponse,getSupabaseAdmin:()=>db}},env).handler;
}
const request=(name,body,headers={})=>new Request(`https://test/${name}`,{method:body===undefined?'GET':'POST',headers:{'content-type':'application/json',...headers},body:body===undefined?undefined:JSON.stringify(body)});
test('my-tickets rejects anonymous, invalid, and unverified sessions before querying any tickets',async()=>{
 for(const user of [null,{id:'A',email:'a@example.invalid'}]) {
  const db={auth:{getUser:async()=>({data:{user}})},from:()=>assert.fail('no unauthenticated queries')};
  const handler=edge('my-tickets',db);
  assert.equal((await handler(request('my-tickets?email=victim@example.invalid'))).status,401);
  assert.equal((await handler(request('my-tickets?sessionId=guess',undefined,{authorization:'Bearer fake'}))).status,401);
 }
});
test('my-tickets ignores forged email/session selectors and filters by the verified user id',async()=>{
 const filters=[];
 const query={select(){return this},eq(...args){filters.push(args);return this},order(){return this},limit:async()=>({data:[]})};
 const db={auth:{getUser:async()=>({data:{user:{id:'A',email_confirmed_at:'now'}}})},from:()=>query};
 const response=await edge('my-tickets',db)(request('my-tickets?email=victim%2Cstatus.neq.pending&sessionId=another',undefined,{authorization:'Bearer valid'}));
 assert.equal(response.status,200);assert.deepEqual(filters,[['user_id','A'],['status','confirmed']]);
});
test('all confirmations require the operator secret, including free orders',async()=>{
 const handler=edge('ticket-confirm',{from:()=>assert.fail('must reject before read')},{TICKETING_ADMIN_TOKEN:'secret'});
 assert.equal((await handler(request('ticket-confirm',{orderId:'free-order'}))).status,401);
 assert.equal((await handler(request('ticket-confirm',{orderId:'free-order'},{'x-admin-token':'wrong'}))).status,401);
 assert.equal((await handler(request('ticket-confirm',{orderId:'free-order'},{'x-admin-token':'secret',origin:'https://attacker.invalid'}))).status,403);
});
test('ticket-reserve fails closed without a verified identity and when quota is exhausted',async()=>{
 const handler=edge('ticket-reserve',{auth:{getUser:async()=>({data:{user:null}})},rpc:()=>assert.fail('no reservation')});
 assert.equal((await handler(request('ticket-reserve',{eventId:'test'}))).status,401);
 const limited=edge('ticket-reserve',{auth:{getUser:async()=>({data:{user:{id:'A',email_confirmed_at:'now'}}})},rpc:async name=>{assert.equal(name,'consume_security_limit');return {data:false}}});
 assert.equal((await limited(request('ticket-reserve',{}, {authorization:'Bearer valid'}))).status,429);
});
test('check-in rejects filter syntax and rejects the losing simultaneous scan',async()=>{
 const env={TICKETING_ADMIN_TOKEN:'secret'};
 const headers={'x-admin-token':'secret'};
 assert.equal((await edge('ticket-checkin',{from:()=>assert.fail('filter injection must not query')},env)(request('checkin',{eventId:'event',code:'x,status.neq.cancelled'},headers))).status,422);
 const ticket={id:'ticket',event_id:'event',ticket_orders:{status:'confirmed'}};
 const filters=[];let isUpdate=false;
 const query={select(){return this},eq(...args){filters.push(args);return this},is(...args){filters.push(args);return this},update(){isUpdate=true;return this},maybeSingle:async()=>({data:isUpdate?null:ticket})};
 const response=await edge('ticket-checkin',{from:()=>query},env)(request('checkin',{eventId:'event',code:'TOR-ABCDEF12'},headers));
 assert.equal(response.status,409);assert.equal((await response.json()).status,'already_used');
 assert.ok(filters.some(([column,value])=>column==='checked_in_at'&&value===null));
});
