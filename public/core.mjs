export const colors=['#886534','#526C50','#366E75','#935845','#6B608D'];
export const heatPalette=["#F0F2F4","#DCE7F0","#BCCDDD","#8EA8BF","#607D99","#3F5871"];
export const shade=n=>heatPalette[n===0?0:n<=2?1:n<=4?2:n<=6?3:n<9?4:5];
export const id=()=>globalThis.crypto.randomUUID();
export const dateKey=(d=new Date(), tz='Asia/Tokyo')=>new Intl.DateTimeFormat('sv-SE',{timeZone:tz,dateStyle:'short'}).format(d);
export const add=(day,n)=>{const d=new Date(day+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)};
export const weekday=day=>new Date(day+'T00:00:00Z').getUTCDay();
export const monthEnd=m=>{const d=new Date(m+'-01T00:00:00Z');d.setUTCMonth(d.getUTCMonth()+1);d.setUTCDate(0);return d.toISOString().slice(0,10)};
export const validDay=d=>typeof d==='string'&&/^20\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(d)&&Number.isFinite(Date.parse(d))&&add(d,0)===d;
export const defaultWorkflows=[
 {id:'manga',label:'漫画',unit:'ページ',stages:['ネーム','下書き','ペン入れ','仕上げ'],done:3}
];
export const fresh=()=>({version:1,timezone:'Asia/Tokyo',categories:['日記漫画','連載','商業書籍','同人誌','単発・PR'].map((name,i)=>({name,id:'c'+i,color:colors[i]})),workflows:structuredClone(defaultWorkflows),projects:[],records:[],goals:[]});
const line=(x,n)=>typeof x==='string'&&x.trim()===x&&x.length>0&&x.length<=n;
const key=x=>line(x,100)&&/^[\w-]+$/.test(x);
const integer=(x,min,max)=>Number.isSafeInteger(x)&&x>=min&&x<=max;
function index(list,check,max){
 if(!Array.isArray(list)||list.length>max)throw new Error('件数または形式が正しくありません。');
 const map=new Map();for(const x of list){if(!x||!key(x.id)||map.has(x.id)||!check(x))throw new Error('保存データの内容が正しくありません。');map.set(x.id,x)}return map;
}
export function normalizeRecords(records){
 const days=new Map();
 for(const r of records){
  const day=days.get(r.date)||{id:'day-'+r.date,date:r.date,entries:[],workMinutes:0};
  day.entries.push({id:r.id,project:r.project,counts:r.counts.slice(),workOnly:r.workOnly});
  day.workMinutes+=r.workMinutes||0;
  days.set(r.date,day);
 }
 return [...days.values()].sort((a,b)=>a.date.localeCompare(b.date));
}
export function parseState(s){
 if(!s||s.version!==1||!line(s.timezone,80))throw new Error('未対応のバックアップ形式です。');
 dateKey(new Date(),s.timezone);
 const cs=index(s.categories,c=>line(c.name,50)&&/^#[a-f0-9]{6}$/i.test(c.color),64);
 const ws=index(s.workflows,w=>line(w.label,50)&&line(w.unit,12)&&Array.isArray(w.stages)&&w.stages.length<=12&&w.stages.every(x=>line(x,32))&&new Set(w.stages).size===w.stages.length&&integer(w.done,0,w.stages.length-1),64);
 const ps=index(s.projects,p=>line(p.name,100)&&(p.episode===''||line(p.episode,60))&&cs.has(p.category)&&ws.has(p.workflow)&&typeof p.closed==='boolean',5000);
 const ids=new Set();
 if(!Array.isArray(s.records)||s.records.length>25000)throw new Error('記録の件数または形式が正しくありません。');
 for(const r of s.records){
  if(!r||!validDay(r.date))throw new Error('記録の日付が正しくありません。');
  const entries=Array.isArray(r.entries)?r.entries:[r];
  if(!entries.length||entries.length>5000)throw new Error('1日の作品数が正しくありません。');
  for(const x of entries){
   const p=ps.get(x.project),w=p&&ws.get(p.workflow);
   if(!x||!key(x.id)||ids.has(x.id)||!p||!Array.isArray(x.counts)||x.counts.length!==w.stages.length||!x.counts.every(n=>integer(n,0,99999))||( !x.counts.some(Boolean)&&x.workOnly!==true)||typeof x.workOnly!=='boolean')throw new Error('保存データの内容が正しくありません。');
   ids.add(x.id);
  }
  if(r.workMinutes!==undefined&&!integer(r.workMinutes,0,1440))throw new Error('作業時間の形式が正しくありません。');
 }
 if(!Array.isArray(s.goals)||s.goals.length>2000||s.goals.some(g=>!g||!integer(g.year,2000,2099)||!line(g.unit,12)||!integer(g.target,1,999999)||(g.month!==undefined&&!integer(g.month,1,12)))||new Set(s.goals.map(g=>g.year+'|'+(g.month??0)+'|'+g.unit)).size!==s.goals.length)throw new Error('目標の形式が正しくありません。');
 return s;
}
export const units=s=>[...new Set(s.workflows.map(w=>w.unit))];
const stagePoints={'ネーム':1,'下書き':2.5,'ペン入れ':2.5,'仕上げ':1.5};\nexport function metrics(s,from,to,unit){
 const projects=new Map(s.projects.map(p=>[p.id,p])), workflows=new Map(s.workflows.map(w=>[w.id,w]));
 const days=new Map(), totals=new Map(), categories=new Map(), workOnly=new Set(); let workMinutes=0; const activeDays=new Set();
 for(const record of s.records){
  if(record.date<from||record.date>to)continue;
  workMinutes+=record.workMinutes||0;
  const entries=record.entries||[record];
  for(const r of entries){
   const p=projects.get(r.project),w=workflows.get(p.workflow);
   if(unit && w.unit!==unit)continue;
   const completed=r.counts[w.done], amount=r.counts.reduce((sum,count,i)=>sum+count*(stagePoints[w.stages[i]]??1),0);
   if(amount||r.workOnly)activeDays.add(record.date);
   totals.set(w.unit,(totals.get(w.unit)||0)+completed);
   if(unit)categories.set(p.category,(categories.get(p.category)||0)+completed);
   days.set(record.date,(days.get(record.date)||0)+amount);
   if(r.workOnly)workOnly.add(record.date);
  }
 }
 return {days,totals,categories,workOnly,workMinutes,activeDays};
}
export const total=(s,a,b,u)=>metrics(s,a,b,u).totals.get(u)||0;
export const goalTarget=(s,year,month,unit)=>s.goals.find(g=>g.year===year&&(g.month??null)===(month??null)&&g.unit===unit)?.target||0;
export const goalProgress=(actual,target)=>({actual,target,rate:target?Math.round(actual/target*100):0,remaining:Math.max(0,target-actual)});
export const paperTotal=(s,m,u)=>m.endsWith('-01')?0:total(s,m.slice(0,4)+'-01-01',add(m+'-01',-1),u);
export function sample(){
 const s=fresh(), d=dateKey(), projects=[{id:'sample-m',name:'雨の日の書店',episode:'',category:'c1',workflow:'manga',closed:false}];
 s.projects=projects;
 for(let i=0;i<83;i++)if((i*17)%19>4)s.records.push({id:'demo-'+i,project:'sample-m',date:add(d,-i),counts:[i%3,0,i%4,(i+1)%4],workOnly:i%3===0});
 return parseState(s);
}
