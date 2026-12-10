'use strict';
const SyncModel=(()=>{
 const canonical=v=>JSON.stringify(normalize(v));
 function normalize(v){if(Array.isArray(v))return v.map(normalize);if(v&&typeof v==='object')return Object.fromEntries(Object.keys(v).sort().map(k=>[k,normalize(v[k])]));return v}
 const same=(a,b)=>canonical(a)===canonical(b);
 function diff(before,after){const ids=new Set([...before,...after].map(w=>w.id));return [...ids].flatMap(id=>{const a=before.find(w=>w.id===id)||null,b=after.find(w=>w.id===id)||null;return same(a,b)?[]:[{id,before:a,after:b}]})}
 function project(records,queue){const list=structuredClone(records);for(const op of queue)for(const c of op.changes){const i=list.findIndex(w=>w.id===c.id);if(c.after===null){if(i>=0)list.splice(i,1)}else if(i<0)list.push(structuredClone(c.after));else list[i]=structuredClone(c.after)}return list}
 function conflicts(records,changes){return changes.filter(c=>!same(records.find(w=>w.id===c.id)||null,c.before)).map(c=>c.id)}
 return {canonical,same,diff,project,conflicts};
})();
