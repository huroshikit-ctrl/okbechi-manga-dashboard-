import assert from 'node:assert/strict';
import {drawReport,drawPaper,rotatePaper} from '../public/export.mjs';
function canvas(){
 const result={width:0,height:0,ownerDocument:{createElement:()=>canvas().result}};
 const calls=[],colors=[];
 const ctx={
  measureText(s){return {width:s.length*Number(this.font?.match(/(\d+)px/)?.[1]||10)*.58}},
  fillText(...a){calls.push([this.fillStyle,...a])},fillRect(){colors.push(this.fillStyle)},
  translate(...a){this.offset=a},rotate(a){this.angle=a},drawImage(a){this.source=a},
  getImageData(_,__,w,h){const data=new Uint8ClampedArray(w*h*4);data.set([249,245,245,255,13,15,13,255,251,3,12,255,251,253,4,255]);return {data}},
  putImageData(a){this.colors=a.data.slice(0,20)}
 };result.getContext=()=>ctx;return {result,calls,ctx,colors};
}
const jan=canvas();drawPaper(jan.result,{year:2027,month:1,total:999,goal:300});
assert.equal(jan.result.height,400);assert.equal(jan.result.width,300);
assert(jan.calls.find(x=>x[1]==='年初時点の累計'));
assert(jan.calls.some(x=>x[1]==='0'));assert(!jan.calls.some(x=>x[1]==='999'));
const day=(a,n)=>a.calls.find(x=>x[1]===String(n)&&x[3]>=270);
assert.equal(day(jan,1)[0],'#ff0000'); assert.equal(day(jan,11)[0],'#ff0000');
assert.equal(day(jan,2)[0],'#000000');assert.equal(day(jan,3)[0],'#ff0000'); assert.ok(day(jan,3)[2]<53);
assert.deepEqual([...jan.ctx.colors],[255,255,255,255,0,0,0,255,255,0,0,255,255,255,0,255,255,255,255,255]);
const transfer=rotatePaper(jan.result);
assert.deepEqual([transfer.width,transfer.height],[400,300]);assert.deepEqual(transfer.getContext().offset,[0,300]);assert.equal(transfer.getContext().angle,-Math.PI/2);assert.equal(transfer.getContext().source,jan.result);
const feb=canvas();drawPaper(feb.result,{year:2027,month:2,total:1,goal:null});
assert(feb.calls.some(x=>x[1]==='1月末までの累計'));assert(feb.calls.some(x=>x[1]==='目標未設定'));assert.equal(day(feb,11)[0],'#ff0000');
const aug=canvas();drawPaper(aug.result,{year:2026,month:8,total:300,goal:300});
assert(aug.calls.some(x=>x[1]==='目標達成'));assert.equal(day(aug,31)[3],387);
const after=canvas();drawPaper(after.result,{year:2028,month:1});assert(after.calls.some(x=>x[1].includes('日曜のみ赤')));
const rep=canvas();drawReport(rep.result,{days:{'2027-01-03':4,'2027-01-11':1,'2027-02-01':100},start:'2026-12-30',end:'2027-01-31',total:1,unit:'ページ'});
assert.deepEqual([rep.result.width,rep.result.height],[1600,1600]);assert(rep.calls.some(x=>x[1]==='2 日'));assert(rep.calls.some(x=>x[1]==='1 ページ'));assert(rep.colors.includes('#e6759e'));
const leap=canvas();drawReport(leap.result,{start:'2028-02-27',end:'2028-02-29'});assert(leap.calls.some(x=>x[1]==='29'));
assert.throws(()=>drawReport(canvas().result,{start:'2026-01-01',end:'2028-01-01'}),RangeError);
assert.throws(()=>drawReport(canvas().result,{start:'2027-02-29',end:'2027-04-01'}),RangeError);
console.log('PNG logic: January/February totals, holidays, Sunday-first, palette quantization, orientation transform, leap day, range and totals OK (mock Canvas).');
