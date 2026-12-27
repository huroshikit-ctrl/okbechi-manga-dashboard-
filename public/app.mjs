import {fresh,sample,parseState,units,dateKey,validDay,add,weekday,monthEnd,metrics,total,paperTotal,shade,heatPalette,id,colors,normalizeRecords,goalTarget} from './core.mjs';
import {drawReport,drawPaper,rotatePaper} from './export.mjs';
const $=s=>document.querySelector(s),e=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const slot='creative-production-tracker-v1';
let s=fresh(),storeMode='local',etag=null,active='',selected='',editing='',counts=[],workDate='',workMinutes=0,month,range,recordFilter='',selectedDay='',busy=false,broken=false,noteTimer=0;
const today=()=>dateKey(new Date(),s.timezone);
function note(t){$('#notice').textContent=t;clearTimeout(noteTimer);noteTimer=setTimeout(()=>$('#notice').textContent='',5000)}
function dialog(markup){const d=$('#modal');d.innerHTML=markup;if(!d.open)d.showModal()}
function close(){if($('#modal').open)$('#modal').close()}
function resetCalendar(){month=today().slice(0,7);range=[month+'-01',monthEnd(month)];workDate=today();selectedDay=today()}
function go(hash){close();if(location.hash==='#'+hash)render();else location.hash=hash}
function swatch(c){return '<i class="swatch" style="--cat:'+c.color+'" aria-hidden="true"></i>'}
const project=p=>p.name;
const of=p=>s.workflows.find(w=>w.id===p.workflow);
const cat=p=>s.categories.find(c=>c.id===p.category);
const stat=(name,map)=>'<div class="card"><h2>'+name+'</h2><div class="numberline">'+units(s).map(u=>'<div class="number">'+(map.get(u)||0)+'<small>'+e(u)+'</small></div>').join('')+'</div></div>';
const opt=(a,value)=>a.map(([v,t])=>'<option value="'+e(v)+'"'+(v===value?' selected':'')+'>'+e(t)+'</option>').join('');
const unitField=(allowAll=false)=>'<label class="tool-label">単位 <select data-field="unit">'+opt([...(allowAll?[['','作業日']]:[]),...units(s).map(u=>[u,u])],selected)+'</select></label>';
function heat(from,to,overview=false,clickable=false){
 const mondayOffset=d=>(weekday(d)+6)%7;
 const first=add(from,-mondayOffset(from)),last=add(to,6-mondayOffset(to));
 const weeks=[];for(let w=first;w<=last;w=add(w,7))weeks.push(w);
 const {days,workOnly}=metrics(s,from,to,selected);
 const cells=weeks.map(w=>Array.from({length:7},(_,i)=>{
  const d=add(w,i),v=days.get(d)||0,blank=d<from||d>to,x=selected?v:(v?1:0);
  return clickable?'<button type="button" class="cell day-cell'+(blank?' blank':'')+(d===selectedDay?' picked':'')+'" data-action="selectDay" data-day="'+d+'" '+(blank?'disabled':'')+' style="--tone:'+shade(x)+'" title="'+e(d+(selected?'：'+v+selected+'分の工程':v?'：作業あり':'：作業なし'))+'" aria-label="'+d+'を選択"></button>':'<i class="cell'+(blank?' blank':(!v&&workOnly.has(d)?' dot':''))+'" style="--tone:'+shade(x)+'" title="'+e(d+(selected?'：'+v+selected+'分の工程':v?'：作業あり':'：作業なし'))+'" aria-hidden="true"></i>';
 }).join('')).join('');
 const labels=weeks.map(w=>{
  const monthDay=Array.from({length:7},(_,i)=>add(w,i)).find(d=>d.slice(8)==='01');
  return '<span class="month-label">'+(monthDay?Number(monthDay.slice(5,7))+'月':'')+'</span>';
 }).join('');
 return '<div class="heatmap-wrap">'+(overview?'<div class="heatmap-months" style="grid-template-columns:repeat('+weeks.length+',minmax(0,1fr))">'+labels+'</div>':'')+'<div class="grid'+(overview?' heat':'')+(clickable?' selectable-heat':'')+'" '+(clickable?'role="group"':'role="img"')+' aria-label="'+from+'から'+to+'までの制作ヒートマップ" style="grid-template-columns:repeat('+weeks.length+',minmax(0,1fr));grid-template-rows:repeat(7,auto)">'+cells+'</div></div>'
}
async function persist(next){
 parseState(next);
 if(broken)throw new Error('保存先へ接続できていません。再読み込みしてから操作してください。');
 if(storeMode==='server'){
  const h={'Content-Type':'application/json','X-Tracker-Request':'1'};
  if(etag)h['If-Match']=etag;
  const r=await fetch('./api/state',{method:'PUT',headers:h,body:JSON.stringify(next)});
  if(r.status===409||r.status===412)throw new Error('別の端末で更新されました。保存していない内容を控えて、再読み込みしてください。');
  if(!r.ok)throw new Error('サーバーに保存できませんでした。');
  etag=r.headers.get('etag')||etag;
 }else localStorage.setItem(slot,JSON.stringify(next));
 s=next;
}
async function save(next,text,after){if(busy)return;busy=true;try{await persist(next);if(after)after();else render();note(text)}catch(x){note(x.message||'保存できませんでした。')}finally{busy=false}}
function top(){
 const t=today(),m=t.slice(0,7),weekStart=add(t,-((weekday(t)+6)%7)),weekEnd=add(weekStart,6),to=weekEnd,from=add(weekStart,-98);
 const year=Number(t.slice(0,4)),annualM=metrics(s,year+'-01-01',t,selected),monthlyM=metrics(s,m+'-01',monthEnd(m),selected);
 const annual=annualM.totals,monthly=monthlyM.totals,u=selected||units(s)[0]||'ページ';
 const stageTotals=new Map();
 for(const w of s.workflows)for(const stage of w.stages)stageTotals.set(stage,0);
 const projects=new Map(s.projects.map(p=>[p.id,p])),workflows=new Map(s.workflows.map(w=>[w.id,w]));
 for(const day of s.records){if(day.date<weekStart||day.date>weekEnd)continue;for(const r of day.entries||[day]){const p=projects.get(r.project),w=p&&workflows.get(p.workflow);if(!w)continue;w.stages.forEach((stage,i)=>stageTotals.set(stage,(stageTotals.get(stage)||0)+(r.counts[i]||0)))}}
 const weeklyStages=[...stageTotals.entries()];
 const {categories}=monthlyM,max=Math.max(1,...categories.values());
 const seen=s.projects.filter(p=>!p.closed);
 return '<section class="dashboard-summary"><article class="card annual-completion"><h2>'+year+'年の完成ページ数</h2><div class="number">'+(annual.get(u)||0)+'<small>'+e(u)+'</small></div></article><article class="card monthly-completion"><h2>今月の完成ページ数</h2><div class="number">'+(monthly.get(u)||0)+'<small>'+e(u)+'</small></div></article></section>'+
 '<section class="weekly-panel"><h2>今週の制作</h2><div class="weekly-stats">'+weeklyStages.map(([stage,value])=>'<article class="weekly-stat"><h3>'+e(stage)+'</h3><div class="number">'+value+'<small>'+e(u)+'</small></div></article>').join('')+'</div><p class="muted weekly-range">'+weekStart+' ～ '+weekEnd+'（月曜始まり）</p></section>'+
 '<div class="dash dashboard-main"><article class="card"><div class="toolbar"><h2>制作ヒートマップ</h2><button data-action="past">過去を見る</button></div><p class="muted">月ごと・月曜始まり</p>'+heat(from,to,true)+(selected?'<div class="legend"><small>少</small>'+heatPalette.map(c=>'<i style="--tone:'+c+'"></i>').join('')+'<small>多</small></div>':'<p class="muted">作業した日を表示しています。</p>')+'</article>'+
 '<article class="card"><div class="toolbar"><h2>今月の完成ページ</h2></div>'+(selected?s.categories.map(c=>{const value=categories.get(c.id)||0;return '<div class="category-progress"><div class="flex between"><span>'+swatch(c)+e(c.name)+'</span><strong>'+value+e(u)+'</strong></div><div class="memory-track" role="img" aria-label="'+e(c.name)+'：'+value+'ページ、30メモリ中'+Math.min(30,value)+'点灯">'+Array.from({length:30},(_,i)=>'<i class="memory'+(i<Math.min(30,value)?' lit':'')+'" style="--cat:'+c.color+'"></i>').join('')+'</div></div>'}).join(''):'<p class="muted">単位を選ぶと表示されます。</p>')+'</article></div>'+
 '<section><div class="toolbar"><h2>制作を記録する</h2><div class="flex"><button data-action="summary" data-id="month">月間レポート</button><button data-action="summary" data-id="year">年間レポート</button><button data-action="new">＋ 作品を追加</button></div></div>'+
 '<div class="cards">'+s.categories.map(c=>{const ps=seen.filter(p=>p.category===c.id);return '<article class="card"><strong>'+swatch(c)+e(c.name)+'</strong>'+ps.map(p=>'<button class="choose" data-action="input" data-id="'+p.id+'">'+e(project(p))+'</button>').join('')+(ps.length?'':'<p class="muted">進行中の作品なし</p>')+'</article>'}).join('')+'</div>'+
 (!s.records.length&&!s.projects.length?'<p class="footer">まず作品を追加するか、<button data-action="sample">架空サンプルで試す</button></p>':'')+
 '</section><div class="footer"><button data-action="records">記録の確認・訂正</button> <small>'+(storeMode==='server'?'サーバー保存':'このブラウザに保存')+'</small></div>'
}
function viewInput(){
 const p=s.projects.find(p=>p.id===active); if(!p)return top(); const c=cat(p),w=of(p);
 const earlier=w.stages.map((_,i)=>s.records.flatMap(day=>day.entries||[day]).filter(r=>r.project===p.id&&r.id!==editing).reduce((n,r)=>n+r.counts[i],0));
 return '<div class="headrow"><button data-action="top">〈 戻る</button><strong>'+swatch(c)+e(c.name)+'</strong><select aria-label="作品・話" data-field="active">'+opt(s.projects.filter(x=>(!x.closed||x.id===p.id)&&x.category===p.category).map(x=>[x.id,project(x)]),p.id)+'</select><button data-action="new">＋ 追加</button><button data-action="closeProject">'+(p.closed?'制作中に戻す':'この話を完了')+'</button></div>'+
 '<div class="inputgrid"><aside class="sidebar"><p class="muted">作業日</p><p class="date">'+e(workDate)+'</p><div class="flex"><button data-action="dateToday">今日</button><button data-action="dateYesterday">昨日</button><input type="date" aria-label="別の作業日" data-field="date" value="'+e(workDate)+'"></div><label>その日の作業時間（分）<input type="number" min="0" max="1440" data-field="workMinutes" value="'+workMinutes+'"></label><p class="footer"><button data-action="records">直前の記録・訂正</button></p></aside>'+
 '<section style="margin:0;--cat:'+c.color+'"><div class="stage muted"><span>工程</span><span>累計</span><span>今回の追加</span></div>'+w.stages.map((x,i)=>'<div class="stage"><strong>'+e(x)+'</strong><span class="progress">'+earlier[i]+' '+e(w.unit)+'</span><div class="count"><button aria-label="'+e(x)+'を1減らす" data-action="minus" data-id="'+i+'" '+(!counts[i]?'disabled':'')+'>−</button><input type="number" min="0" max="99999" inputmode="numeric" aria-label="'+e(x)+'の追加数" data-stage="'+i+'" value="'+(counts[i]||0)+'"><button aria-label="'+e(x)+'を1増やす" data-action="plus" data-id="'+i+'">＋</button></div></div>').join('')+'</section></div>'+
 '<div class="actions">'+(!editing?'<button data-action="workOnly">作業のみ記録</button>':'')+'<button data-action="cancelEdit">取消</button><button id="review" class="primary" data-action="confirm" '+(counts.some(Boolean)?'':'disabled')+'>'+(editing?'訂正を確認':'まとめて確認 →')+'</button></div>'
}
function records(){
 const rows=s.records.filter(day=>(day.entries||[day]).some(r=>!recordFilter||r.project===recordFilter)).slice().sort((a,b)=>b.date.localeCompare(a.date)).slice(0,250);
 return '<section><div class="toolbar"><h2>記録の確認・訂正</h2><button data-action="top">閉じる</button></div><label>作品 <select data-field="recordFilter">'+opt([['','すべて'],...s.projects.map(p=>[p.id,project(p)])],recordFilter)+'</select></label>'+
 rows.map(day=>'<div class="historyrow"><strong>'+day.date+'</strong> <small>作業時間 '+(day.workMinutes||0)+'分</small>'+ (day.entries||[day]).filter(r=>!recordFilter||r.project===recordFilter).map(r=>{const p=s.projects.find(p=>p.id===r.project),w=of(p);return '<div class="toolbar"><div><strong>'+swatch(cat(p))+e(project(p))+'</strong><p>'+e(r.workOnly?'作業のみ':r.counts.map((n,i)=>n?w.stages[i]+' '+n+w.unit:'').filter(Boolean).join(' ／ '))+'</p></div><div class="flex"><button data-action="edit" data-id="'+r.id+'">訂正</button><button data-action="remove" data-id="'+r.id+'">取り消す</button></div></div>'}).join('')+'</div>').join('')+
 '<p class="footer">'+(rows.length?'最大250件を表示。必要なら作品を絞り込んでください。':'記録はありません。')+'</p></section>'
}
function archive(){
 const a=range[0],b=range[1],blocks=[];let m=a.slice(0,7);
 for(let n=0;m<=b.slice(0,7)&&n<36;n++){const lo=m+'-01',hi=monthEnd(m);blocks.push('<article class="monthcard"><h3>'+e(m)+'</h3>'+heat(lo<a?a:lo,hi>b?b:hi,false,true)+'</article>');m=add(hi,1).slice(0,7)}
 const day=s.records.find(x=>x.date===selectedDay),entries=day?(day.entries||[day]):[];
 return '<section><div class="toolbar"><h2>カレンダー</h2><button data-action="top">閉じる</button></div><div class="toolbar"><div class="flex"><button data-action="period" data-id="this">今年</button><button data-action="period" data-id="prev">去年</button><button data-action="period" data-id="rolling">直近1年</button></div>'+unitField(true)+'</div><div class="range"><label>開始 <input data-field="start" type="date" value="'+a+'"></label><label>終了 <input data-field="end" type="date" value="'+b+'"></label></div></section>'+
 '<div class="months">'+blocks.join('')+'</div>'+
 (selectedDay?'<section class="card"><div class="toolbar"><h2>'+e(selectedDay)+'の記録</h2><button data-action="addDayEntry">＋ この日に作品を追加</button></div><p class="muted">作業時間 '+(day?.workMinutes||0)+'分</p>'+(entries.length?entries.map(r=>{const p=s.projects.find(x=>x.id===r.project),w=of(p);return '<div class="historyrow toolbar"><div><strong>'+swatch(cat(p))+e(project(p))+'</strong><p>'+e(r.workOnly?'作業のみ':r.counts.map((v,i)=>v?w.stages[i]+' '+v+w.unit:'').filter(Boolean).join(' ／ '))+'</p></div><button data-action="edit" data-id="'+r.id+'">訂正</button></div>'}).join(''):'<p class="muted">この日の記録はありません。</p>')+'</section>':'<p class="muted">カレンダーの日付を選ぶと、その日の記録を編集できます。</p>')+
 '<div class="actions"><button data-action="paper">電子ペーパー用</button><button class="primary" data-action="report">画像を保存</button></div>'
}
function render(){
 const h=location.hash.slice(1);$('#clock').textContent=today().replaceAll('-',' / ');$('#app').innerHTML=h==='input'?viewInput():h==='history'?archive():h==='records'?records():top();
}
function selectProject(p,r,dateOverride=''){active=p.id;editing=r?.id||'';workDate=r?.date||dateOverride||today();counts=r?r.counts.slice():of(p).stages.map(()=>0);const day=s.records.find(x=>x.date===workDate);workMinutes=r?.workMinutes??day?.workMinutes??0;go('input')}
function confirmInput(only=false){const p=s.projects.find(x=>x.id===active);if(!p||!validDay(workDate)||(!only&&!counts.some(Boolean)))return;
 const w=of(p),c=cat(p),d=counts.slice(),entry={id:editing||id(),project:p.id,counts:only?d.map(()=>0):d,workOnly:only};
 dialog('<h2>この内容で'+(editing?'訂正':'登録')+'しますか？</h2><div class="details">'+swatch(c)+e(project(p))+'　<small>'+e(workDate)+'</small></div>'+
 (only?'<p>作業のみ（数量なし）</p>':d.map((n,i)=>n?'<div class="stage"><strong>'+swatch(c)+e(w.stages[i])+'</strong><span></span><strong>'+n+' '+e(w.unit)+'</strong></div>':'').join(''))+'<div class="actions"><button data-action="dismiss">戻る</button><button class="primary" id="doSave">'+(editing?'訂正する':only?'作業を登録する':d.filter(Boolean).length+'工程を登録する')+'</button></div>');
 $('#doSave').onclick=()=>{const next=structuredClone(s);if(editing){for(const x of next.records){if(!x.entries)x.entries=[{id:x.id,project:x.project,counts:x.counts,workOnly:x.workOnly}];x.entries=x.entries.filter(y=>y.id!==editing)}next.records=next.records.filter(x=>(x.entries||[]).length||x.date===workDate)}let day=next.records.find(x=>x.date===workDate);if(!day){day={id:'day-'+workDate,date:workDate,entries:[],workMinutes:0};next.records.push(day)}if(!day.entries)day.entries=[{id:day.id,project:day.project,counts:day.counts,workOnly:day.workOnly}];day.entries.push(entry);day.workMinutes=workMinutes;next.records=next.records.filter(x=>(x.entries||[]).length);save(next,'保存しました',()=>{const wasEditing=editing;editing='';counts=w.stages.map(()=>0);if(wasEditing)go('records');else{close();render()}})}
}
function newProject(){
 dialog('<h2>作品を追加</h2><form class="form"><label>作品名<input required maxlength="100" name="name"></label><label>カテゴリー<select name="category">'+opt(s.categories.map(c=>[c.id,c.name]))+'</select></label><label>メモ<textarea name="memo" rows="3"></textarea></label><div class="actions"><button type="button" data-action="dismiss">戻る</button><button class="primary">追加する</button></div></form>');
 $('#modal form').onsubmit=ev=>{ev.preventDefault();const f=new FormData(ev.target);const p={id:id(),name:f.get('name').trim(),episode:'',category:f.get('category'),workflow:'manga',closed:false,memo:f.get('memo').trim()};const n=structuredClone(s);n.projects.push(p);save(n,'作品を追加しました',()=>selectProject(p))}
}
function settings(){
 dialog('<h2>設定とバックアップ</h2><div class="form"><p>'+(storeMode==='local'?'ブラウザのデータを消す前にJSONを保存してください。':'このサーバーに保存します。定期的にJSONを保存してください。')+'</p><div class="toolbar"><strong>作品カテゴリー</strong><button data-action="category">＋ 追加</button></div>'+categorySettings()+'<div class="flex"><button data-action="workflow">工程セットを追加</button></div><div class="flex"><button data-action="backup">JSONを保存</button><label>JSONから置き換える <input id="restore" type="file" accept=".json,application/json"></label></div><form id="tzForm"><label>タイムゾーン<input required id="tz" maxlength="80" value="'+e(s.timezone)+'"></label><button>タイムゾーンを保存</button></form><div class="actions"><button data-action="dismiss">閉じる</button></div></div>');
 $('#tzForm').onsubmit=ev=>{ev.preventDefault();const n=structuredClone(s);n.timezone=$('#tz').value.trim();save(n,'タイムゾーンを保存しました',()=>{resetCalendar();close();render()})};
 $('#restore').onchange=async ev=>{const file=ev.target.files[0];if(!file)return;try{if(file.size>5000000)throw new Error('ファイルが大きすぎます。');const n=parseState(JSON.parse(await file.text()));dialog('<h2>バックアップから置き換えますか？</h2><p class="details">現在 '+s.records.length+'件 → バックアップ '+n.records.length+'件。合算はしません。必要なら先に現在のJSONを保存してください。</p><div class="actions"><button data-action="backup">現在のJSONを保存</button><button data-action="settings">戻る</button><button class="primary" id="applyImport">置き換える</button></div>');$('#applyImport').onclick=()=>save(n,'バックアップを復元しました',()=>{selected=units(s)[0]||'';resetCalendar();go('top')})}catch(x){note(x.message||'バックアップを読み込めませんでした。')}};
}
function categorySettings(){return '<div class="form">'+s.categories.map(x=>'<div class="toolbar"><span>'+swatch(x)+e(x.name)+'</span><div class="flex"><button data-action="editCategory" data-id="'+x.id+'">編集</button><button data-action="deleteCategory" data-id="'+x.id+'">削除</button></div></div>').join('')+'</div>'}
function deleteCategory(k){const item=s.categories.find(x=>x.id===k);if(!item)return;const used=s.projects.some(p=>p.category===k);if(used){note('このカテゴリーを使用中の作品があります。先に作品を別カテゴリーへ移してください。');return}placeholderConfirm('カテゴリーを削除しますか？',item.name+' を削除します。作品や制作記録は削除されません。',()=>{const n=structuredClone(s);n.categories=n.categories.filter(x=>x.id!==k);save(n,'カテゴリーを削除しました',()=>settings())})}
function editCategory(k){
 const item=s.categories.find(x=>x.id===k);if(!item)return;
 dialog('<h2>カテゴリーを編集</h2><form id="editCategoryForm" class="form"><label>名前<input name="name" required maxlength="50" value="'+e(item.name)+'"></label><label>表示色<input name="color" type="color" value="'+item.color+'"></label><div class="actions"><button type="button" data-action="settings">戻る</button><button class="primary">保存する</button></div></form>');
 $('#editCategoryForm').onsubmit=ev=>{ev.preventDefault();const f=new FormData(ev.target),n=structuredClone(s),target=n.categories.find(x=>x.id===k);target.name=f.get('name').trim();target.color=f.get('color');save(n,'カテゴリーを更新しました',()=>settings())}
}
function custom(type){
 const isCat=type==='category';
 dialog('<h2>'+ (isCat?'作品種別':'工程セット')+'を追加</h2><form class="form"><label>名前<input required maxlength="50" name="name"></label>'+
 (isCat?'<label>表示色<input type="color" name="color" value="'+colors[s.categories.length%colors.length]+'"></label>':'<label>単位（例：ページ、枚、カット）<input required maxlength="12" name="unit"></label><label>工程（1行に1つ）<textarea name="stages" required rows="5" placeholder="ラフ&#10;線画&#10;着彩&#10;納品"></textarea></label><label>完成と数える工程の番号（先頭は1）<input type="number" name="done" required min="1" max="12" value="4"></label>')+
 '<div class="actions"><button type="button" data-action="settings">戻る</button><button class="primary">追加する</button></div></form>');
 $('#modal form').onsubmit=ev=>{ev.preventDefault();const n=structuredClone(s),f=new FormData(ev.target),name=f.get('name').trim();
 if(isCat)n.categories.push({id:id(),name,color:f.get('color')});
 else n.workflows.push({id:id(),label:name,unit:f.get('unit').trim(),stages:f.get('stages').split(/\r?\n/).map(x=>x.trim()).filter(Boolean),done:Number(f.get('done'))-1});
 save(n,'追加しました',()=>{render();settings()})}
}
function download(blob,name){
 const href=URL.createObjectURL(blob),a=document.createElement('a');a.href=href;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(href),60000)
}
function preparePng(button,canvas,name){
 button.disabled=true;
 canvas.toBlob(blob=>{
  if(!blob){note('PNGを作れませんでした。');return}
  const file=new File([blob],name,{type:'image/png'});
  button.disabled=false;
  button.onclick=async()=>{
   if(navigator.standalone===true&&navigator.canShare?.({files:[file]})){
    try{await navigator.share({files:[file]})}catch(x){if(x.name!=='AbortError')note('共有できませんでした。通常のブラウザでお試しください。')}
   }else download(file,name)
  };
 },'image/png')
}
function report(){
 if(!selected){note('画像に含める単位を選んでください。');return}
 dialog('<h2>制作レポート</h2><p class="muted">'+range.join(' 〜 ')+'・'+e(selected)+'</p><canvas id="out"></canvas><div class="actions"><button data-action="dismiss">閉じる</button><button class="primary" id="saveImg">正方形PNGを保存</button></div>');
 const c=$('#out'),m=metrics(s,...range,selected);
 try{drawReport(c,{days:Object.fromEntries(m.days),workDays:[...m.workOnly],start:range[0],end:range[1],total:m.totals.get(selected)||0,unit:selected,title:'制作レポート'});preparePng($('#saveImg'),c,'制作レポート_'+range[0]+'_'+range[1]+'.png')}catch(x){close();note(x.message)}
}
function summary(period){
 const t=today(),year=t.slice(0,4),m=t.slice(0,7),from=period==='year'?year+'-01-01':m+'-01',to=period==='year'?t:monthEnd(m),title=period==='year'?year+'年の制作レポート':m+'の制作レポート';
 const u=selected||units(s)[0]||'ページ',all=metrics(s,from,to,u),actual=all.totals.get(u)||0,goal=goalTarget(s,Number(year),period==='year'?null:Number(t.slice(5,7)),u),wf=s.workflows.find(w=>w.unit===u),stageTotals=new Map();
 for(const day of s.records){if(day.date<from||day.date>to)continue;for(const r of day.entries||[day]){const p=s.projects.find(x=>x.id===r.project),w=of(p);if(w.unit===u)w.stages.forEach((stage,i)=>stageTotals.set(stage,(stageTotals.get(stage)||0)+r.counts[i]))}}
 dialog('<h2>'+title+'</h2><label>集計単位 <select id="summaryUnit">'+opt(units(s).map(x=>[x,x]),u)+'</select></label><div class="stats"><article class="card"><small>完成数</small><div class="number">'+actual+'<small>'+e(u)+'</small></div><p>'+(goal?'目標 '+goal+'・達成率 '+Math.round(actual/goal*100)+'%':'目標未設定')+'</p></article><article class="card"><small>制作日数・作業時間</small><div class="number">'+all.activeDays.size+'<small>日</small></div><p>'+Math.floor(all.workMinutes/60)+'時間'+all.workMinutes%60+'分</p></article></div><article class="card"><h3>工程別作業量</h3>'+wf.stages.map(stage=>'<div class="flex between"><span>'+e(stage)+'</span><strong>'+(stageTotals.get(stage)||0)+' '+e(u)+'</strong></div>').join('')+'</article><div class="actions"><button data-action="dismiss">閉じる</button></div>');
 $('#summaryUnit').onchange=()=>{selected=$('#summaryUnit').value;summary(period)}
}
function goals(){
 const y=Number(today().slice(0,4)),m=Number(today().slice(5,7)),u=selected||units(s)[0]||'ページ';
 const annual=s.goals.find(g=>g.year===y&&(g.month??null)===null&&g.unit===u)?.target||'';
 const monthly=s.goals.find(g=>g.year===y&&g.month===m&&g.unit===u)?.target||'';
 dialog('<h2>目標設定</h2><form id="goalForm" class="form"><label>対象単位<select id="goalUnit">'+opt(units(s).map(x=>[x,x]),u)+'</select></label><label>'+y+'年の年間目標<input name="annual" type="number" min="1" max="999999" value="'+annual+'" placeholder="未設定"></label><label>'+y+'年'+m+'月の月間目標<input name="monthly" type="number" min="1" max="999999" value="'+monthly+'" placeholder="未設定"></label><p class="muted">空欄にすると、その目標を解除します。</p><div class="actions"><button type="button" data-action="dismiss">戻る</button><button class="primary">保存する</button></div></form>');
 $('#goalForm').onsubmit=ev=>{ev.preventDefault();const n=structuredClone(s),f=new FormData(ev.target),unit=$('#goalUnit').value;n.goals=n.goals.filter(g=>!(g.year===y&&g.unit===unit&&(g.month??null)===null)&&!(g.year===y&&g.month===m&&g.unit===unit));if(f.get('annual'))n.goals.push({year:y,unit,target:Number(f.get('annual'))});if(f.get('monthly'))n.goals.push({year:y,month:m,unit,target:Number(f.get('monthly'))});selected=unit;save(n,'目標を保存しました',()=>{close();render()})}
}
function paper(u=selected||units(s)[0]){
 if(!u){note('まず工程セットを作ってください。');return}
 const y=Number(month.slice(0,4)),mo=Number(month.slice(5)),g=s.goals.find(x=>x.year===y&&x.unit===u);
 dialog('<h2>電子ペーパー用</h2><div class="flex"><label>表示月 <input id="paperMonth" type="month" value="'+month+'"></label><label>単位 <select id="paperUnit">'+opt(units(s).map(x=>[x,x]),u)+'</select></label></div><canvas id="out" width="300" height="400"></canvas><p class="muted">縦置きプレビュー。PNGは反時計回りに90°回転して保存します。実機への転送は別途行ってください。</p><form id="goal" class="flex"><label>年間目標 <input type="number" min="1" max="999999" value="'+(g?.target||'')+'" placeholder="未設定"></label><button>設定を保存</button></form><div class="actions"><button data-action="dismiss">閉じる</button><button id="saveImg" class="primary">実機用PNGを保存</button></div>');
 const c=$('#out');drawPaper(c,{year:y,month:mo,total:paperTotal(s,month,u),goal:g?.target??null,unit:u});
 preparePng($('#saveImg'),rotatePaper(c),'制作カレンダー_'+month+'_400x300.png');
 $('#paperMonth').onchange=ev=>{if(validDay(ev.target.value+'-01')){month=ev.target.value;paper(u)}};
 $('#paperUnit').onchange=ev=>paper(ev.target.value);
 $('#goal').onsubmit=ev=>{ev.preventDefault();const n=structuredClone(s),val=ev.target.querySelector('input').value;n.goals=n.goals.filter(x=>x.year!==y||x.unit!==u);if(val)n.goals.push({year:y,unit:u,target:Number(val)});save(n,'年間目標を保存しました',()=>paper(u))}
}
function placeholderConfirm(title,body,apply){dialog('<h2>'+title+'</h2><p class="details">'+body+'</p><div class="actions"><button data-action="dismiss">戻る</button><button id="apply" class="primary">確定する</button></div>');$('#apply').onclick=apply}
$('#settings').onclick=settings;
document.addEventListener('click',ev=>{
 const b=ev.target.closest('[data-action]');if(!b||busy)return;const a=b.dataset.action,k=b.dataset.id,p=s.projects.find(x=>x.id===active);
 switch(a){
 case 'top': return go('top');case 'past':return go('history');case 'selectDay':selectedDay=b.dataset.day;return render();case 'addDayEntry':{const ps=s.projects.filter(x=>!x.closed);if(!ps.length)return newProject();dialog('<h2>'+e(selectedDay)+'に追加する作品</h2><div class="form">'+ps.map(x=>'<button data-action="chooseDayProject" data-id="'+x.id+'">'+e(x.name)+'</button>').join('')+'<button data-action="dismiss">戻る</button></div>');return;}case 'chooseDayProject':{const p=s.projects.find(x=>x.id===k);if(p){selectProject(p,null,selectedDay)}return;}case 'goals':return goals();case 'records':return go('records');case 'new':return newProject();case 'settings':return settings();
 case 'input':return selectProject(s.projects.find(x=>x.id===k));case 'dismiss':return close();case 'confirm':return confirmInput();case 'workOnly':return confirmInput(true);
 case 'plus':case 'minus':{const i=Number(k);counts[i]=Math.min(99999,Math.max(0,(counts[i]||0)+(a==='plus'?1:-1)));render();document.querySelector('[data-action="'+a+'"][data-id="'+k+'"]')?.focus();return}
 case 'dateToday':case 'dateYesterday':workDate=a==='dateToday'?today():add(today(),-1);return render();
 case 'cancelEdit':{const h=editing?'records':'top';editing='';counts=[];return go(h)}
 case 'edit':{const day=s.records.find(x=>(x.entries||[x]).some(y=>y.id===k));const r=(day.entries||[day]).find(y=>y.id===k);return selectProject(s.projects.find(p=>p.id===r.project),{...r,date:day.date,workMinutes:day.workMinutes})}
 case 'remove':return placeholderConfirm('この記録を取り消しますか？','確定すると、この記録が集計から外れます。',()=>{const n=structuredClone(s);n.records=n.records.map(day=>({...day,entries:(day.entries||[day]).filter(x=>x.id!==k)})).filter(day=>(day.entries||[]).length);save(n,'記録を取り消しました',()=>{close();render()})});
 case 'closeProject':return placeholderConfirm(p.closed?'制作中に戻しますか？':'この話を完了しますか？','登録済みの制作記録はそのまま残ります。',()=>{const n=structuredClone(s);n.projects.find(x=>x.id===active).closed=!p.closed;save(n,'作品を更新しました',()=>go('top'))});
 case 'period':{const t=today(),y=Number(t.slice(0,4));range=k==='this'?[y+'-01-01',y+'-12-31']:k==='prev'?[(y-1)+'-01-01',(y-1)+'-12-31']:[add(t,-364),t];return render()}
 case 'backup':return download(new Blob([JSON.stringify(s,null,2)],{type:'application/json'}),'制作記録_'+today()+'.json');
 case 'category':case 'workflow':return custom(a);case 'editCategory':return editCategory(k);case 'deleteCategory':return deleteCategory(k);case 'report':return report();case 'summary':return summary(k);case 'paper':return paper();
 case 'sample': return placeholderConfirm('架空サンプルを入れますか？','実在の制作データは含まれていません。',()=>save(sample(),'架空サンプルを入れました',()=>{close();render()}));
 }
});
document.addEventListener('input',ev=>{
 if(ev.target.dataset.stage!=null){const k=Number(ev.target.dataset.stage),n=Number(ev.target.value);counts[k]=Math.min(99999,Math.max(0,Number.isFinite(n)?Math.trunc(n):0));$('#review').disabled=!counts.some(Boolean); const minus=$('[data-action="minus"][data-id="'+k+'"]');if(minus)minus.disabled=!counts[k]}
});
document.addEventListener('change',ev=>{const f=ev.target.dataset.field,v=ev.target.value;
 if(f==='active'){const p=s.projects.find(x=>x.id===v);if(p)selectProject(p)}
 else if(f==='date'&&validDay(v)){workDate=v;render()}
 else if(f==='unit'){selected=v;render()} else if(f==='workMinutes'){workMinutes=Math.min(1440,Math.max(0,Math.trunc(Number(v)||0)))}
 else if(f==='recordFilter'){recordFilter=v;render()}
 else if((f==='start'||f==='end')&&validDay(v)){const n=range.slice();n[f==='start'?0:1]=v; if(n[0]>n[1]||(Date.parse(n[1])-Date.parse(n[0]))/86400000>1095){note('開始日から終了日まで最大3年を選べます。');render();return}range=n;render()}
});
window.addEventListener('hashchange',render);
async function init(){
 try{
  const r=await fetch('./mode.json',{cache:'no-store'});
  if(!r.ok)throw new Error('保存方式を確認できませんでした。起動手順をご確認ください。');
  const config=await r.json();
  if(config.mode==='server'){
   storeMode='server';const data=await fetch('./api/state',{cache:'no-store'});if(!data.ok)throw new Error('サーバーから記録を読み込めませんでした。');
   etag=data.headers.get('etag');const v=await data.json();if(v)s=parseState(v);
  }else if(config.mode==='local'){const v=localStorage.getItem(slot);if(v)s=parseState(JSON.parse(v))}
  else throw new Error('保存方式が正しくありません。');
 }catch(x){broken=true;note(x.message)}
 resetCalendar();selected=units(s)[0]||'';render();
}
init();
