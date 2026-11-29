'use strict';

function audit(pools, aliases, guard, matcher) {
 const hard=[], review=[];
 const cases=[];
 const stop=new Set('i am my me a an the of in on at to for and or is are was were it its as by from with that this have has had be been being often commonly known called named can could may many most one two'.split(' '));
 const tokens=s=>[...new Set(guard.words(s).split(' ').filter(x=>x.length>=3&&!stop.has(x)))];
 const variants=c=>[c[0],...(c[3]||[]),...(aliases[c[0]]||[])];
 const naming=/\b(?:also called|also known as|commonly called|commonly known as|my (?:name|initials|acronym|abbreviation) (?:is|are|stand|stands|means|refers)|my name (?:comes|derives)|nicknamed|nickname was|original (?:name|title)|officially (?:called|named|designated)|name translates|name is often translated)\b/i;
 const add=(arr,type,pool,name,detail)=>arr.push({type,pool,name,detail});
 for(const [pool,rows] of Object.entries(pools)){
  const seen=new Set();
  for(const c of rows){
   if(!Array.isArray(c)||typeof c[0]!=='string'||!c[0].trim()||typeof c[1]!=='string'||!c[1].trim()||!Array.isArray(c[2])||c[2].length!==5||c[2].some(v=>typeof v!=='string'||!v.trim())||(c[3]!=null&&(!Array.isArray(c[3])||c[3].some(v=>typeof v!=='string'||!v.trim())))){add(hard,'invalid-case',pool,String(c?.[0]),'Expected answer, category, five nonempty clues, optional string aliases');continue;}
   const [name,category,clues]=c, k=matcher.key(name);
   if(seen.has(k))add(hard,'duplicate-case',pool,name,k);
   seen.add(k); cases.push({pool,c});
   if(guard.leaks(c,aliases))add(hard,'answer-leak',pool,name,'At least one clue contains an accepted answer or protected name');
   for(const v of variants(c))if(!matcher.matches(v,variants(c)))add(hard,'unaccepted-alias',pool,name,v);
   const answerTokens=tokens(name);
   for(let i=0;i<5;i++){
    const t=tokens(clues[i]), overlap=answerTokens.filter(x=>t.includes(x));
    if(naming.test(clues[i]))add(review,'naming-hint',pool,name,'clue '+(i+1));
    if(answerTokens.length>=2&&overlap.length/answerTokens.length>=0.5)add(review,'partial-answer',pool,name,'clue '+(i+1)+': '+overlap.join(' '));
    for(let j=0;j<i;j++){
     if(guard.words(clues[i])===guard.words(clues[j]))add(hard,'duplicate-clue',pool,name,(j+1)+' and '+(i+1));
     else {const u=tokens(clues[j]);if(u.length&&t.length&&u.filter(x=>t.includes(x)).length/Math.min(u.length,t.length)>=0.67)add(review,'repeated-information',pool,name,(j+1)+' and '+(i+1));}
    }
   }
  }
 }
 const index=new Map();
 for(const {pool,c} of cases)for(const v of variants(c)){const k=matcher.key(v);if(!k)continue;const list=index.get(k)||new Map();list.set(c[0],{pool,name:c[0]});index.set(k,list);}
 for(const [key,owners] of index)if(owners.size>1){const names=[...owners.keys()].sort();add(review,'exact-answer-collision','all',names.join(' / '),key);}
 // Test the real matching engine in both directions for distinct official names.
 // Use length buckets to keep the quadratic scan tractable; exact/profile
 // collisions of aliases are separately checked above.
 const unique=[...new Map(cases.map(x=>[x.c[0],x.c])).values()];
 const buckets=new Map();
 for(const c of unique){const n=matcher.key(c[0]).length;const bucket=buckets.get(n)||[];bucket.push(c);buckets.set(n,bucket);}
 for(const c of unique){const n=matcher.key(c[0]).length;for(let len=Math.max(1,n-2);len<=n+2;len++)for(const x of buckets.get(len)||[]){if(c[0]>=x[0])continue;if(matcher.matches(c[0],[x[0]])||matcher.matches(x[0],[c[0]]))add(review,'fuzzy-answer-collision','all',c[0]+' / '+x[0],'official names');}}
 for(const [name,vs] of Object.entries(aliases))if(!Array.isArray(vs)||vs.some(v=>typeof v!=='string'||!v.trim()))add(hard,'invalid-alias-list','aliases',name,'Expected nonempty strings');
 return {caseCount:cases.length,clueCount:cases.length*5,hard,review};
}

const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const practice={};
require('node:vm').runInNewContext(fs.readFileSync(path.join(root,'data/practice.js'),'utf8'),{window:practice},{timeout:5000});
const pools={practice:practice.CLUE5_ADDITIONS,daily:require('../server/daily-pool.cjs'),expansion:require('../server/daily-expansion.cjs')};
const aliases=require('../assets/answer-aliases.js');
const guard=require('../assets/clue-safety.js');
const matcher=require('../assets/answer-match.js');
const report=audit(pools,aliases,guard,matcher);
const counts={};
for(const issue of report.review)counts[issue.type]=(counts[issue.type]||0)+1;
console.log(JSON.stringify({cases:report.caseCount,clues:report.clueCount,hardErrors:report.hard.length,reviewFlags:counts},null,2));
for(const issue of report.hard)console.error(JSON.stringify(issue));
const id=x=>JSON.stringify([x.type,x.pool,x.name,x.detail]);
const baseline=JSON.parse(fs.readFileSync(path.join(__dirname,'quality-baseline.json'),'utf8'));
const known=new Set(baseline.review);
const fresh=report.review.filter(x=>!known.has(id(x)));
for(const issue of fresh)console.error('NEW REVIEW FLAG '+JSON.stringify(issue));
if(process.argv.includes('--report'))for(const issue of report.review)console.log(JSON.stringify(issue));
if(report.hard.length||fresh.length)process.exitCode=1;
