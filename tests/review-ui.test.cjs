const {test}=require('node:test');const assert=require('node:assert/strict');
const {app,nii,entry}=require('./test-harness.cjs');const A=require('../src/review/annotation.js');
async function loaded(){const a=app();a.state.imageTree={P:{'P.nii':entry('P.nii')}};a.state.roiTree={P:{'rectum.nii':entry('rectum.nii'),'sigmoid.nii':entry('sigmoid.nii')}};a.doMatch();await a.selectPatient(a.state.patients[0]);return a;}
test('numeric directory is examination number, never an invented patient name',()=>{
  const a=app();a.state.imageTree={'900000000001':{'900000000001.nii':entry('900000000001.nii')}};a.doMatch();
  const p=a.state.patients[0];assert.equal(p.name,'');assert.equal(p.check,'900000000001');a.updateInfoPanel(p);
  assert.match(a.nodes.patientMeta.innerHTML,/检查号/);assert.doesNotMatch(a.nodes.patientMeta.innerHTML,/姓名/);
});
test('switching masks commits only the previous mask, not patient-wide pass',async()=>{
  const a=await loaded(),first=a.selectedMask(),second=a.state.masks.find(m=>m.id!==first.id);
  a.setDraftStatus('ok');a.selectMask(second.id);
  const c=a.state.annot[a.state.currentKey];assert.equal(c.masks[A.reviewKey('P',first.id)].status,'ok');assert.equal(c.masks[A.reviewKey('P',second.id)],undefined);
  assert.notEqual(a.caseSummary(a.state.current).status,'ok');assert.equal(a.state.draftStatus,'unreviewed');
});
test('structured mask feedback and current locations persist on switch',async()=>{
  const a=await loaded(),m=a.selectedMask(),key=A.reviewKey('P',m.id);
  a.setDraftStatus('bad');a.toggleIssue('欠分割');a.nodes.noteInput.value='上段漏标';a.nodes.requestInput.value='补齐上段';
  a.state.activePlane='axial';a.state.view.axial.slice=1;a.recordLocation();a.commitDraft();
  const r=a.state.annot[a.state.currentKey].masks[key];assert.equal(r.note,'上段漏标');assert.equal(r.request,'补齐上段');assert.deepEqual(Array.from(r.issues),['欠分割']);assert.equal(r.locations[0].sliceIndex,1);
  a.state.view.axial.slice=0;a.jumpLocation(0);assert.equal(a.state.view.axial.slice,1);
});
test('old patient-level annotations migrate to history without mask approvals',async()=>{
  const a=await loaded();a.store.delete('segqc_public_v4_'+a.state.signature);a.store.set('segqc_public_v4_'+a.state.signature,JSON.stringify({schemaVersion:2,datasetId:a.state.signature,annotations:{'case:P':{status:'ok',note:'legacy',ts:1}}}));
  a.loadPersistedAnnot();assert.equal(a.state.annot['case:P'].legacyPatientReview.note,'legacy');assert.equal(Object.keys(a.state.annot['case:P'].masks).length,0);
});
test('latest draft exports as per-mask long CSV and JSON restores it losslessly',async()=>{
  const a=await loaded();a.setDraftStatus('bad');a.nodes.noteInput.value='line1\nline2';a.nodes.requestInput.value='调整';a.toggleIssue('边界偏移');a.recordLocation();
  a.exportCSV();const csv=await a.downloads[0].text();assert.match(csv,/掩码ID/);assert.match(csv,/需修改/);assert.match(csv,/调整/);
  a.exportBackup();const backup=await a.downloads[1].text();assert.equal(JSON.parse(backup).schemaVersion,4);
  const b=await loaded();await b.restoreBackup({text:async()=>backup});assert.deepEqual(JSON.parse(JSON.stringify(b.state.annot)),JSON.parse(JSON.stringify(a.state.annot)));
  const rows=a.parseCsv(csv),c=await loaded();await c.applyChecklistRows(rows);
  assert.deepEqual(JSON.parse(JSON.stringify(c.state.annot)),JSON.parse(JSON.stringify(a.state.annot)));
});
test('only the selected valid mask can pass; unrelated broken mask does not block it',async()=>{
  const a=await loaded(),m=a.selectedMask(),other=a.state.masks.find(x=>x.id!==m.id);other.dimsOk=false;other.error='broken';a.refreshReviewReadiness();
  a.setDraftStatus('ok');assert.equal(a.state.draftStatus,'ok');a.selectMask(other.id);a.setDraftStatus('ok');assert.notEqual(a.state.draftStatus,'ok');
});
test('old location is not jumped to after image or mask content changes',async()=>{
  const a=await loaded();a.recordLocation();a.state.view.axial.slice=0;a.state.currentVol.contentHash='different';a.jumpLocation(0);assert.equal(a.state.view.axial.slice,0);assert.match(a.nodes.toast.textContent,/变化|版本/);
});
test('unreviewed and uncertain are different persisted judgments',async()=>{
  const a=await loaded(),key=A.reviewKey('P',a.selectedMask().id);a.setDraftStatus('uncertain');a.commitDraft();assert.equal(a.state.annot['case:P'].masks[key].status,'uncertain');
  a.setDraftStatus('unreviewed');a.nodes.noteInput.value='';a.commitDraft();assert.equal(a.state.annot['case:P'].masks[key].status,'unreviewed');
});
test('save failure retains structured feedback and prevents destructive rematching',async()=>{
  const a=await loaded();a.ctx.localStorage.setItem=()=>{throw Error('quota');};a.setDraftStatus('bad');a.nodes.noteInput.value='keep';
  a.doMatch();assert.equal(a.state.currentKey,'case:P');assert.equal(Object.values(a.state.annot['case:P'].masks)[0].note,'keep');assert.match(a.nodes.saveState.textContent,/失败/);
});
test('corrupt schema3 archive is protected from overwrite',async()=>{
  const a=await loaded(),key='segqc_public_v4_'+a.state.signature;a.store.set(key,'broken');a.loadPersistedAnnot();assert.equal(a.persistAnnot(),false);assert.equal(a.store.get(key),'broken');
});
test('enriching patient table preserves stable per-mask feedback and examination number',async()=>{
  const a=app();a.state.imageTree={'2018':{'2018.nii':entry('2018.nii')}};a.state.roiTree={'2018':{'rectum.nii':entry('rectum.nii')}};a.doMatch();await a.selectPatient(a.state.patients[0]);a.setDraftStatus('bad');a.nodes.noteInput.value='keep';a.commitDraft();
  a.state.xlsx={headers:['name','id','check'],dataRows:[['Alice','123','2018']]};a.state.colMap={name:0,id:1,checkno:2};a.doMatch();
  assert.equal(a.state.patients[0].key,'case:2018');assert.equal(a.state.patients[0].check,'2018');assert.equal(a.state.patients[0].name,'Alice');assert.equal(Object.values(a.state.annot['case:2018'].masks)[0].note,'keep');
});
test('legacy CSV uses original image folder and never marks all masks approved',async()=>{
  const a=await loaded();a.state.patients[0].name='Alice';a.state.patients[0].id='new';
  await a.applyChecklistRows([['姓名','状态','备注','Image目录'],['P','正确','old reference','P']]);
  assert.equal(a.state.annot['case:P'].legacyPatientReview.note,'old reference');assert.equal(Object.keys(a.state.annot['case:P'].masks).length,0);assert.notEqual(a.caseSummary(a.state.current).status,'ok');
});
test('different dataset backup is rejected without discarding existing per-mask reviews',async()=>{
  const a=await loaded();a.setDraftStatus('ok');a.exportBackup();const backup=JSON.parse(await a.downloads[0].text()),before=JSON.stringify(a.state.annot);backup.datasetId='different';
  await a.restoreBackup({text:async()=>JSON.stringify(backup)});assert.equal(JSON.stringify(a.state.annot),before);assert.match(a.nodes.saveState.textContent,/不匹配/);
});
test('CSV conflicts are transactional and do not replace selected mask feedback',async()=>{
  const a=await loaded();a.setDraftStatus('bad');a.nodes.noteInput.value='keep';a.exportCSV();const rows=a.parseCsv(await a.downloads[0].text()),headers=rows[0];
  const row=rows.find((r,i)=>i>0&&r[headers.indexOf('历史状态')]==='bad');row[headers.indexOf('问题描述')]='overwrite';
  await a.applyChecklistRows(rows);assert.equal(Object.values(a.state.annot['case:P'].masks)[0].note,'keep');assert.match(a.nodes.saveState.textContent,/冲突/);
});
test('last mask advances to the next case rather than looping back to first mask',async()=>{
  const a=await loaded();a.state.imageTree.Q={'Q.nii':entry('Q.nii')};a.state.roiTree.Q={'mask.nii':entry('mask.nii')};a.doMatch();await a.selectPatient(a.state.patients[0]);
  a.selectMask(a.state.masks[a.state.masks.length-1].id);await a.goNextMask();assert.equal(a.state.currentKey,'case:Q');
});
test('mask identity does not depend on root-directory versus separate-ROI import path',async()=>{
  const a=await loaded(),ids=a.state.masks.map(m=>m.id);for(const e of Object.values(a.state.roiTree.P))e.path='masks/'+e.path;
  await a.selectPatient(a.state.current);assert.deepEqual(Array.from(a.state.masks,m=>m.id),Array.from(ids));
});
test('CSV import does not create empty review cases for untouched masks',async()=>{
  const a=await loaded();a.state.imageTree.Q={'Q.nii':entry('Q.nii')};a.state.roiTree.Q={'mask.nii':entry('mask.nii')};a.doMatch();await a.selectPatient(a.state.patients[0]);
  a.setDraftStatus('ok');a.exportCSV();const b=await loaded();b.state.imageTree=a.state.imageTree;b.state.roiTree=a.state.roiTree;b.doMatch();
  await b.applyChecklistRows(a.parseCsv(await a.downloads[0].text()));assert.equal(b.state.annot['case:Q'],undefined);
});

test('next mask visits remaining sequences before leaving case',async()=>{const a=app();a.state.imageTree={P:{'T1.nii':entry('T1.nii'),'T2.nii':entry('T2.nii')}};a.state.roiTree={P:{'rectum.nii':entry('rectum.nii')}};a.doMatch();await a.selectPatient(a.state.patients[0]);assert.equal(a.state.currentSequence,'T1');await a.goNextMask();assert.equal(a.state.currentSequence,'T2');});

test('imported location outside original image is rejected rather than clamped',async()=>{const a=await loaded();a.recordLocation();a.state.draft.locations[0].sliceIndex=999;a.state.view.axial.slice=0;a.jumpLocation(0);assert.equal(a.state.view.axial.slice,0);assert.match(a.nodes.toast.textContent,/不匹配/);});
test('next unreviewed mask searches other sequences within same case',async()=>{const a=app();a.state.imageTree={P:{'T1.nii':entry('T1.nii'),'T2.nii':entry('T2.nii')}};a.state.roiTree={P:{'rectum.nii':entry('rectum.nii')}};a.doMatch();await a.selectPatient(a.state.patients[0]);a.setDraftStatus('ok');await a.goNextMask(true);assert.equal(a.state.currentSequence,'T2');});
