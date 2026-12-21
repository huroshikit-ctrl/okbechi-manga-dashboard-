import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer, request } from 'node:http';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fresh } from './public/core.mjs';

const origin = 'https://tracker.example.test';
const host = 'tracker.example.test';
const key = 'FictionalProxyKey-ForSmokeTestOnly123456789';
const fixture = fresh();
fixture.projects.push({id:'fictional', name:'架空の作品', episode:'', category:'c0', workflow:'manga', closed:false});
const later = fresh();
async function launch(t, dir, mode) {
  const probe = createServer().listen(0, '127.0.0.1');
  await once(probe,'listening');
  const port = probe.address().port;
  await new Promise((resolve,reject) => probe.close(err => err ? reject(err) : resolve()));
  const child = spawn(process.execPath,[join(dir,'server.mjs')], {
    env:{...process.env,TRACKER_MODE:mode,TRACKER_PORT:String(port),TRACKER_ORIGIN:origin,TRACKER_PROXY_KEY:key,TRACKER_STATE_FILE:join(dir,'app-state.json')},
    stdio:['ignore','pipe','pipe'],
  });
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) {
      child.kill();
      await once(child,'exit');
    }
  });
  await Promise.race([
    once(child.stdout,'data'),
    once(child,'exit').then(([code]) => {throw new Error('server exited before startup: ' + code)}),
    new Promise((_,reject) => { const timer = setTimeout(()=>reject(new Error('startup timeout')),5000); timer.unref(); }),
  ]);
  return (path, method='GET', headers={}, body) => new Promise((resolve,reject)=>{
    const req = request({host:'127.0.0.1',port,path,method,headers}, res=>{
      const chunks=[];
      res.on('data',d=>chunks.push(d));
      res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,body:Buffer.concat(chunks).toString()}));
      res.on('error',reject);
    });
    req.on('error',reject);
    req.end(body);
  });
}
async function setup(t) {
  const dir=await mkdtemp(join(tmpdir(),'tracker-smoke-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  await mkdir(join(dir,'public'));
  await writeFile(join(dir,'public','index.html'),'<!doctype html><title>tracker smoke</title>');
  await copyFile(new URL('server.mjs',import.meta.url),join(dir,'server.mjs'));
  await copyFile(new URL('public/core.mjs',import.meta.url),join(dir,'public','core.mjs'));
  return dir;
}
test('browser mode serves static assets only', async t=>{
  const dir=await setup(t);
  const hit=await launch(t,dir,'browser');
  assert.equal((await hit('/')).status,200);
  assert.equal((await hit('/api/state')).status,404);
  assert.deepEqual(JSON.parse((await hit('/mode.json')).body),{mode:'local'});
});
test('self-host mode checks the proxy and serves versioned shared state',async t=>{
  const dir=await setup(t);
  const hit=await launch(t,dir,'server');
  assert.equal((await hit('/')).status,403);
  assert.equal((await hit('/api/state')).status,403);
  assert.equal((await hit('/mode.json')).status,403);
  const via={host,'x-tracker-proxy-key':key};
  assert.equal((await hit('/','GET',via)).status,200);
  assert.equal((await hit('/','GET',{...via,host:'localhost'})).status,403);
  const modeResponse=await hit('/mode.json','GET',via);
  assert.deepEqual(JSON.parse(modeResponse.body),{mode:'server'});
  assert.ok(!Object.hasOwn(modeResponse.headers,'x-tracker-proxy-key'));
  const initial=await hit('/api/state','GET',via);
  assert.equal(initial.body,'null');
  const json={...via,'content-type':'application/json','x-tracker-request':'1'};
  assert.equal((await hit('/api/state','PUT',json,JSON.stringify(fixture))).status,403);
  assert.equal((await hit('/api/state','PUT',{...json,origin},'{')).status,400);
  assert.equal((await hit('/api/state','PUT',{...json,origin},JSON.stringify({version:1}))).status,400);
  const saved=await hit('/api/state','PUT',{...json,origin,'if-match':initial.headers.etag},JSON.stringify(fixture));
  assert.equal(saved.status,200);
  assert.deepEqual(JSON.parse(saved.body),fixture);
  assert.equal((await hit('/api/state','PUT',{...json,origin,'if-match':initial.headers.etag},JSON.stringify(later))).status,412);
  assert.deepEqual(JSON.parse((await hit('/api/state','GET',via)).body),fixture);
  assert.deepEqual(JSON.parse(await readFile(join(dir,'app-state.json'),'utf8')),fixture);
});

