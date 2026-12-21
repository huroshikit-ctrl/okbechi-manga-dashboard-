// Offline PNG renderers for the standalone tracker. No fonts or data are
// downloaded. Date arithmetic uses UTC only to handle civil calendar dates.
const DAY=86400000;
const WEEKDAY=['日','月','火','水','木','金','土'];
const FAMILY='"Noto Sans CJK JP","Hiragino Sans","Yu Gothic",system-ui,sans-serif';
const DIGITS='"DejaVu Sans","Arial",sans-serif';
const ROSE=['#f0f1f3','#f9dce6','#f2aec7','#e6759e','#bd386b','#7c1740'];
const PAPER={white:'#ffffff',black:'#000000',red:'#ff0000',yellow:'#ffff00'};
const HOLIDAYS={
  // Cabinet Office official published dates, including substitute holidays:
  // https://www8.cao.go.jp/chosei/shukujitsu/gaiyou.html
  2026:['01-01','01-12','02-11','02-23','03-20','04-29','05-03','05-04','05-05','05-06','07-20','08-11','09-21','09-22','09-23','10-12','11-03','11-23'],
  2027:['01-01','01-11','02-11','02-23','03-21','03-22','04-29','05-03','05-04','05-05','07-19','08-11','09-20','09-23','10-11','11-03','11-23']
};
function utc(s){
  if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s)) throw new RangeError('日付の形式が正しくありません。');
  const d=new Date(s+'T00:00:00Z');
  if(!Number.isFinite(+d)||d.toISOString().slice(0,10)!==s) throw new RangeError('日付が正しくありません。');
  return d;
}
const iso=(y,m,d)=>String(y).padStart(4,'0')+'-'+String(m).padStart(2,'0')+'-'+String(d).padStart(2,'0');
const number=(n)=>Number.isFinite(Number(n))&&Number(n)>=0?Number(n):0;
const txtNumber=(n)=>new Intl.NumberFormat('ja-JP',{maximumFractionDigits:2}).format(n);
function context(canvas,w,h,paper=false){
  canvas.width=w;canvas.height=h;
  const ctx=canvas.getContext('2d',paper?{willReadFrequently:true}:undefined);
  if(!ctx) throw new Error('画像を描画できませんでした。');
  ctx.fillStyle='#fff';ctx.fillRect(0,0,w,h);
  return ctx;
}
function text(ctx,value,x,y,size,{align='left',color='#161618',weight=700,family=FAMILY,max=Infinity,min=9}={}){
  ctx.fillStyle=color;
  ctx.textBaseline='alphabetic';
  ctx.textAlign=align;
  let s=size;
  ctx.font=weight+' '+s+'px '+family;
  while(s>min&&ctx.measureText(value).width>max){ctx.font=weight+' '+(--s)+'px '+family;}
  if(Number.isFinite(max))ctx.fillText(value,x,y,max); else ctx.fillText(value,x,y);
}
function filled(ctx,x,y,w,h,r,color){
  ctx.fillStyle=color;
  if(r>0&&typeof ctx.roundRect==='function'){ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fill();}
  else ctx.fillRect(x,y,w,h);
}
function rose(n){return ROSE[n===0?0:n<=1?1:n<=3?2:n<=5?3:n<=8?4:5];}
function rule(ctx,x,y,w,c='#e6e3e7'){ctx.fillStyle=c;ctx.fillRect(x,y,w,1);}

/**
 * 1600-square report for an inclusive civil-date interval. days contains
 * activity amounts using the selected unit, not completed totals.
 */
export function drawReport(canvas,{days={},workDays=[],start,end,total=0,unit='ページ',title='制作記録'}={}){
  const a=utc(start),b=utc(end);
  if(+a>+b)throw new RangeError('開始日は終了日以前にしてください。');
  const months=[];
  const d=new Date(a);d.setUTCDate(1);
  while(d<=b){
    months.push([d.getUTCFullYear(),d.getUTCMonth()+1]);
    if(months.length>24) throw new RangeError('画像にまとめる期間は24か月以内にしてください。');
    d.setUTCMonth(d.getUTCMonth()+1);
  }
  const computedOnly=new Set(workDays);
  let active=0;
  for(let t=+a;t<=+b;t+=DAY){
    const date=new Date(t).toISOString().slice(0,10);
    if(number(days[date])>0||computedOnly.has(date)) active++;
  }
  const ctx=context(canvas,1600,1600);
  ctx.fillStyle='#faf8f9';ctx.fillRect(0,0,1600,1600);
  const x=78,w=1444;
  text(ctx,'PRODUCTION REPORT',x,104,26,{color:'#782448',family:DIGITS});
  text(ctx,title||'制作記録',x,181,63,{max:1380});
  text(ctx,start.replaceAll('-','.')+'  –  '+end.replaceAll('-','.'),x,240,30,{color:'#68616a',weight:500});
  const tile=(w-24)/2;
  for(let i=0;i<2;i++)filled(ctx,x+(tile+24)*i,281,tile,132,20,'#fff');
  text(ctx,'完成',x+29,325,24,{color:'#68616a'});
  text(ctx,txtNumber(number(total))+' '+unit,x+30,385,49,{max:tile-55});
  text(ctx,'制作日数',x+tile+54,325,24,{color:'#68616a'});
  text(ctx,txtNumber(active)+' 日',x+tile+54,385,49,{max:tile-55});
  rule(ctx,x,455,w);
  text(ctx,'制作ヒートマップ',x,506,33);
  text(ctx,'作業量（'+unit+'）',x+w,503,24,{align:'right',color:'#68616a',max:520});
  const cols=months.length===1?1:months.length<=4?2:months.length<=12?3:4;
  const rows=Math.ceil(months.length/cols);
  const top=546, bottom=1459, gapX=22,gapY=14;
  const bw=(w-gapX*(cols-1))/cols;
  const bh=Math.min((bottom-top-gapY*(rows-1))/rows,months.length===1?730:months.length<=4?420:Infinity);
  months.forEach(([year,month],i)=>{
    const ox=x+(i%cols)*(bw+gapX),oy=top+Math.floor(i/cols)*(bh+gapY);
    filled(ctx,ox,oy,bw,bh,15,'#fff');
    const tiny=bh<185;
    const head=tiny?24:40;
    const monthSize=tiny?17:25;
    text(ctx,year+'年 '+month+'月',ox+(tiny?13:22),oy+head-5,monthSize);
    const gy=oy+head+(tiny?13:19);
    const cell=Math.min((bw-(tiny?29:50))/7,(bh-head-(tiny?19:27))/6,months.length===1?100:Infinity);
    const gx=ox+(bw-7*cell)/2;
    const first=new Date(iso(year,month,1)+'T00:00:00Z').getUTCDay();
    let next=new Date(iso(year,month,1)+'T00:00:00Z');next.setUTCMonth(month);next.setUTCDate(0);
    const last=next.getUTCDate();
    const inDayText=cell>=30;
    const gap=cell>=34?4:3;
    WEEKDAY.forEach((wd,j)=>text(ctx,wd,gx+(j+.5)*cell,gy-4,tiny?11:Math.min(19,cell*.42),{align:'center',color:'#6c656d'}));
    for(let day=1;day<=last;day++){
      const date=iso(year,month,day);
      if(date<start||date>end)continue;
      const amount=number(days[date]);
      const slot=first+day-1,xx=gx+slot%7*cell+gap/2,yy=gy+Math.floor(slot/7)*cell+gap/2;
      filled(ctx,xx,yy,cell-gap,cell-gap,cell>=35?4:2,rose(amount));
      if(inDayText)text(ctx,String(day),xx+(cell-gap)/2,yy+(cell-gap)*.66,Math.min(25,Math.round(cell*.40)),{align:'center',color:amount>=6?'#fff':'#393339',family:DIGITS});
      if(!amount&&computedOnly.has(date)){
        const marker=Math.min(7,Math.max(3,(cell-gap)/5));
        const where=inDayText?(cell-gap-marker-3):(cell-gap-marker)/2;
        filled(ctx,xx+where,yy+where,marker,marker,marker/2,'#9299a3');
      }
    }
  });
  let lx=x;
  for(const color of ROSE){filled(ctx,lx,1510,27,27,4,color);lx+=34;}
  text(ctx,'作業量：少ない → 多い',lx+13,1534,25,{color:'#68616a'});
  return canvas;
}
/** Convert each pixel to the nearest of solid white, black, red, yellow. */
function normalize(ctx,w,h){
  const frame=ctx.getImageData(0,0,w,h),a=frame.data;
  const palette=[[255,255,255],[0,0,0],[255,0,0],[255,255,0]];
  for(let i=0;i<a.length;i+=4){
    let best=Infinity,chosen=palette[0];
    const alpha=a[i+3]/255;
    const r=a[i]*alpha+255*(1-alpha),g=a[i+1]*alpha+255*(1-alpha),b=a[i+2]*alpha+255*(1-alpha);
    for(const c of palette){
      const error=(r-c[0])**2+(g-c[1])**2+(b-c[2])**2;
      if(error<best){best=error;chosen=c;}
    }
    a[i]=chosen[0];a[i+1]=chosen[1];a[i+2]=chosen[2];a[i+3]=255;
  }
  ctx.putImageData(frame,0,0);
}
function verticalUnit(ctx,unit){
  const chars=Array.from(unit);
  if(chars.length>4){text(ctx,unit,287,82,11,{align:'right',color:PAPER.black,max:111});return;}
  chars.forEach((c,i)=>{
    const cy=49+i*14;
    if(c==='ー'){ctx.fillStyle=PAPER.black;ctx.fillRect(281,cy-9,2,10);}
    else text(ctx,c,282,cy,13,{align:'center',color:PAPER.black});
  });
}
function scaledPair(ctx,left,right){
  let size=53;
  const max=111;
  ctx.font='800 '+size+'px '+DIGITS;
  while(size>16&&Math.max(ctx.measureText(left).width,ctx.measureText(right).width)>max) ctx.font='800 '+(--size)+'px '+DIGITS;
  text(ctx,left,75,79,size,{align:'center',color:PAPER.black,weight:800,family:DIGITS,max});
  text(ctx,'/',145,73,34,{align:'center',color:PAPER.black,weight:800,family:DIGITS});
  text(ctx,right,214,79,size,{align:'center',color:PAPER.black,weight:800,family:DIGITS,max});
}
/**
 * Portrait preview for a 4.2-inch EZ Sign. total must be the elapsed part
 * of the selected year (January always has an elapsed part of zero).
 */
export function drawPaper(canvas,{year,month,total=0,goal=null,unit='ページ',holidayDates=[]}={}){
  year=Number(year);month=Number(month);
  if(!Number.isInteger(year)||year<1900||year>9999||!Number.isInteger(month)||month<1||month>12)throw new RangeError('年・月を確認してください。');
  unit=String(unit||'ページ');
  const ctx=context(canvas,300,400,true);
  total=month===1?0:number(total);
  const target=goal!==null&&goal!==undefined&&goal!==''&&number(goal)>0?number(goal):null;
  const remaining=target===null?null:Math.max(0,target-total);
  const monthsLeft=13-month, pace=remaining===null?null:Math.ceil(remaining/monthsLeft);
  const center={align:'center',color:PAPER.black};
  text(ctx,month===1?'年初時点の累計':(month-1)+'月末までの累計',75,27,14,{...center,max:138});
  text(ctx,'年間目標',214,27,14,center);
  scaledPair(ctx,txtNumber(total),target===null?'—':txtNumber(target));
  verticalUnit(ctx,unit);
  if(target===null) text(ctx,'目標未設定',150,107,13,center);
  else if(remaining===0){
    filled(ctx,113,91,74,21,0,PAPER.yellow);
    text(ctx,'目標達成',150,106,13,center);
  } else text(ctx,'達成率 '+Math.floor(total/target*100)+'%',150,107,13,center);
  rule(ctx,14,118,272,PAPER.black);
  const smallUnit=unit==='ページ'?'p':unit;
  const stats=[['残り'+unit,remaining,smallUnit],['月あたり',pace,smallUnit],['残り月数',monthsLeft,'か月']];
  stats.forEach(([label,value,suffix],i)=>{
    const x=59+i*91;
    text(ctx,label,x,138,11,{...center,max:80});
    if(value===null){text(ctx,'—',x,167,23,{...center,family:DIGITS});return;}
    const n=txtNumber(value);
    ctx.font='800 25px '+DIGITS;const nw=Math.min(ctx.measureText(n).width,57);
    ctx.font='600 10px '+FAMILY;const sw=Math.min(ctx.measureText(suffix).width,25);
    const start=x-(nw+sw+3)/2;
    text(ctx,n,start,166,25,{color:PAPER.black,weight:800,family:DIGITS,max:57});
    text(ctx,suffix,start+nw+3,165,10,{color:PAPER.black,weight:600,max:25});
  });
  for(const x of [104,195]){ctx.fillStyle=PAPER.black;ctx.fillRect(x,131,1,34);}
  rule(ctx,14,177,272,PAPER.black);
  text(ctx,month+'月',14,212,29,{color:PAPER.black,weight:800});
  text(ctx,String(year),286,205,22,{align:'right',color:PAPER.black,weight:800,family:DIGITS});
  const col=272/7;
  filled(ctx,14,229,272,22,0,PAPER.black);
  filled(ctx,15,230,Math.floor(col)-1,20,0,PAPER.white);
  WEEKDAY.forEach((wd,i)=>text(ctx,wd,14+(i+.5)*col,245,11,{align:'center',color:i===0?PAPER.red:PAPER.white}));
  const first=new Date(Date.UTC(year,month-1,1)).getUTCDay();
  const last=new Date(Date.UTC(year,month,0)).getUTCDate();
  const weekSpacing=first+last>35?22:25;
  const custom=new Set(Array.isArray(holidayDates)?holidayDates:[]);
  const jp=HOLIDAYS[year];
  for(let i=1;i<=last;i++){
    const offset=first+i-1, dow=offset%7;
    const date=iso(year,month,i);
    const holiday=dow===0||!!jp?.includes(date.slice(5))||custom.has(date);
    text(ctx,String(i),14+(dow+.5)*col,277+Math.floor(offset/7)*weekSpacing,18,
      {align:'center',color:holiday?PAPER.red:PAPER.black,weight:800,family:DIGITS});
  }
  if(!jp&&!custom.size) text(ctx,'祝日データなし（日曜のみ赤）',150,397,10,center);
  normalize(ctx,300,400);
  return canvas;
}
/** Counterclockwise transfer orientation for a display mounted clockwise. */
export function rotatePaper(canvas){
  if(canvas.width!==300||canvas.height!==400)throw new RangeError('縦向きの300×400画像が必要です。');
  const out=canvas.ownerDocument.createElement('canvas');
  const ctx=context(out,400,300,true);
  ctx.imageSmoothingEnabled=false;
  ctx.translate(0,300);
  ctx.rotate(-Math.PI/2);
  ctx.drawImage(canvas,0,0);
  return out;
}
