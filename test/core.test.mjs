import test from 'node:test';
import assert from 'node:assert/strict';
import {fresh,parseState,metrics,total,paperTotal,weekday,shade,add,monthEnd,validDay,goalTarget,goalProgress,normalizeRecords} from '../public/core.mjs';
const fixture=()=>{
 const s=fresh();
 s.workflows.push({id:'illust',label:'イラスト',unit:'枚',stages:['ラフ','線画','着彩','完成'],done:3});
 s.projects=[
  {id:'m',name:'連載A',episode:'第1話',workflow:'manga',category:'c1',closed:false},
  {id:'i',name:'イラストA',episode:'',workflow:'illust',category:'c4',closed:false}
 ];
 s.records=[
  {id:'one',project:'m',date:'2026-12-31',counts:[0,0,0,2],workOnly:false},
  {id:'two',project:'m',date:'2027-01-03',counts:[1,1,1,1],workOnly:false},
  {id:'three',project:'i',date:'2027-01-03',counts:[0,0,0,3],workOnly:false},
  {id:'four',project:'m',date:'2027-01-04',counts:[0,0,0,0],workOnly:true}
 ];
 return s;
};
test('year rollover, unit groups, and work-only days',()=>{
 const s=parseState(fixture()),a='2027-01-01',b='2027-01-31';
 const all=metrics(s,a,b,null);
 assert.deepEqual(Object.fromEntries(all.totals),{ページ:1,枚:3});
 assert.equal(metrics(s,a,b,'ページ').days.get('2027-01-03'),7.5);
 assert.equal(metrics(s,a,b,'ページ').days.get('2027-01-04'),0);
 assert(metrics(s,a,b,'ページ').workOnly.has('2027-01-04'));
 assert.equal(weekday('2027-01-03'),0);
 assert.equal(paperTotal(s,'2027-01','ページ'),0);
 assert.equal(paperTotal(s,'2027-02','ページ'),1);
 assert.equal(total(s,'2026-01-01','2026-12-31','ページ'),2);
 assert.equal(shade(4),'#BCCDDD');\n assert.equal(shade(8.5),'#607D99');\n assert.equal(shade(9),'#3F5871');
});
test('versioned backup restores exactly, rejects broken rows and duplicate IDs',()=>{
 const s=fixture();
 assert.deepEqual(parseState(JSON.parse(JSON.stringify(s))),s);
 const bad=structuredClone(s);bad.records[0].counts[2]=-1;
 assert.throws(()=>parseState(bad));
 bad.records[0]=bad.records[1];
 assert.throws(()=>parseState(bad));
 assert.throws(()=>parseState({...s,version:99}));
 assert.equal(total(s,'2026-01-01','2026-12-31','ページ'),2);
});
test('calendar UTC arithmetic is leap-safe',()=>{
 assert.equal(monthEnd('2028-02'),'2028-02-29');
 assert.equal(add('2026-12-31',1),'2027-01-01');
 assert(!validDay('2027-02-29'));
 assert(validDay('2028-02-29'));
});

test('monthly and annual goal helpers remain separate',()=>{
 const s=fresh();s.goals=[{year:2027,unit:'ページ',target:300},{year:2027,month:1,unit:'ページ',target:25}];
 assert.equal(goalTarget(s,2027,null,'ページ'),300);
 assert.equal(goalTarget(s,2027,1,'ページ'),25);
 assert.deepEqual(goalProgress(12,20),{actual:12,target:20,rate:60,remaining:8});
});

test('daily records can contain multiple project entries',()=>{
 const rows=[
  {id:'a',project:'m',date:'2027-02-01',counts:[1,0,0,2],workOnly:false,workMinutes:35},
  {id:'b',project:'m',date:'2027-02-01',counts:[0,1,0,1],workOnly:false,workMinutes:20},
  {id:'c',project:'m',date:'2027-02-02',counts:[0,0,0,0],workOnly:true}
 ];
 const days=normalizeRecords(rows);
 assert.equal(days.length,2);
 assert.equal(days[0].entries.length,2);
 assert.equal(days[0].workMinutes,55);
 assert.equal(days[1].entries[0].workOnly,true);
 const s=fixture();
 s.records=[{id:'day-2027-02-01',date:'2027-02-01',workMinutes:55,entries:days[0].entries}];
 assert.equal(parseState(s).records[0].entries.length,2);
});

test('category colors accept six hexadecimal digits only',()=>{
 const s=fresh();
 s.categories[0].color='#12aBcF';
 assert.doesNotThrow(()=>parseState(s));
 s.categories[0].color='#12abcz';
 assert.throws(()=>parseState(s));
});
test('daily record work time is validated',()=>{
 const s=fresh();
 s.projects=[{id:'p',name:'作品',episode:'',workflow:'manga',category:'c1',closed:false}];
 s.records=[{id:'day-2027-01-01',date:'2027-01-01',workMinutes:90,entries:[{id:'entry-1',project:'p',counts:[1,0,0,1],workOnly:false}]}];
 assert.doesNotThrow(()=>parseState(s));
 s.records[0].workMinutes=1441;
 assert.throws(()=>parseState(s));
});
\ntest('heatmap points use weighted manga stages',()=>{\n const s=fresh();\n s.projects=[{id:'p',name:'作品',episode:'',workflow:'manga',category:'c1',closed:false}];\n s.records=[\n  {id:'a',project:'p',date:'2027-01-01',counts:[1,0,0,0],workOnly:false},\n  {id:'b',project:'p',date:'2027-01-02',counts:[0,1,0,0],workOnly:false},\n  {id:'c',project:'p',date:'2027-01-03',counts:[0,0,1,0],workOnly:false},\n  {id:'d',project:'p',date:'2027-01-04',counts:[0,0,0,1],workOnly:false}\n ];\n const days=metrics(s,'2027-01-01','2027-01-31','ページ').days;\n assert.equal(days.get('2027-01-01'),1);\n assert.equal(days.get('2027-01-02'),2.5);\n assert.equal(days.get('2027-01-03'),2.5);\n assert.equal(days.get('2027-01-04'),1.5);\n});\n