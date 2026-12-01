import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const script=[...readFileSync('book.html','utf8').matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(x=>x[1]).find(x=>x.includes('var API'));
const flush=async()=>{for(let i=0;i<12;i++)await Promise.resolve();};
function setup(){
 const handlers={}, requests=[], events=[];
 const el=()=>({value:'',textContent:'',hidden:false,disabled:false,children:[],setAttribute(){},appendChild(x){this.children.push(x);},set innerHTML(v){this.children=[];},addEventListener(n,fn){this[n]=fn;}});
 const nodes=Object.fromEntries(['bk','days','times','slotsNote','est','submit','msg'].map(k=>[k,el()]));
 const f=nodes.bk;
 for(const k of ['service','size','condition','vehicle','notes','address','zip','name','phone','email','company','consent'])f[k]=el();
 Object.assign(f,{addEventListener:(n,fn)=>handlers[n]=fn});
 for(const k of ['vehicle','zip','name','phone','email'])f[k].value='TEST';
 vm.runInNewContext(script,{document:{getElementById:id=>nodes[id],createElement:el,querySelector:el},location:{search:''},URLSearchParams,Date,encodeURIComponent,gtag:(...args)=>events.push(args),fetch:(url,options)=>new Promise((resolve,reject)=>requests.push({url,options,resolve:r=>resolve({json:()=>Promise.resolve(r)}),reject}))});
 const load=s=>{f.service.value=s;f.service.change();};
 const submit=()=>handlers.submit({preventDefault(){}});
 const ready=async()=>{load('Interior Detailing'); requests.at(-1).resolve({status:'ok',days:{'2026-12-05':['10:00']},durationHours:3,estimate:'$250'});await flush();nodes.days.children[0].onclick();nodes.times.children[0].onclick();};
 return {nodes,f,requests,events,load,submit,ready};
}
{
 const t=setup();t.load('Interior Detailing');t.load('Headlight Restoration');
 t.requests[1].resolve({status:'ok',days:{'2026-12-06':['12:00']},durationHours:1,estimate:'$100'});await flush();
 t.requests[0].resolve({status:'ok',days:{'2026-12-05':['10:00']},durationHours:3,estimate:'$250'});await flush();
 assert.match(t.nodes.est.textContent,/100/);assert.match(t.nodes.days.children[0].textContent,/Dec 6/);
 t.load('');assert.equal(t.nodes.est.hidden,true);assert.equal(t.nodes.submit.disabled,true);
}
{
 const t=setup();t.load('old');t.load('new');t.requests[1].resolve({status:'ok',days:{},durationHours:1});await flush();t.requests[0].reject(Error('old failure'));await flush();assert.match(t.nodes.slotsNote.textContent,/No open times/);
}
for(const success of [true,false]){
 const t=setup();await t.ready();t.submit();t.submit();assert.equal(t.requests.length,2);
 t.load('Headlight Restoration');assert.equal(t.nodes.submit.disabled,true);
 if(success)t.requests[1].resolve({status:'ok'});else t.requests[1].reject(Error('response lost'));
 await flush();t.submit();assert.equal(t.requests.length,3);assert.equal(t.nodes.submit.disabled,true);
 if(success){assert.match(t.nodes.msg.textContent,/Dec 5 at 10:00 AM/);assert.equal(t.events.filter(x=>x[1]==='conversion').length,1);}
 else {assert.match(t.nodes.msg.textContent,/could not confirm whether/);assert.equal(t.events.length,0);}
}
console.log('PASS: booking stale success/error, cleared selection, duplicate submit, submitted-date snapshot, uncertain delivery and conversion gating.');
