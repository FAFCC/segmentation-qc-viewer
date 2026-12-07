// Geometry/loading/direction regressions retained from batch04. Schema3 review scenarios live in review-ui.test.cjs.
const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('fs'),path=require('path'),vm=require('vm');const R=require('../src/imaging/core.js');const {app,nii,entry}=require('./test-harness.cjs');
test('successful mask loading validates dimensions and geometry',async()=>{
  const a=app();a.state.current={roiFolders:['P']};a.state.currentVol=await R.parseNii(nii());
  const m={fileName:'mask.nii',entry:entry('mask.nii'),name:'mask'};
  assert.ok(await a.ensureMaskVol(m));assert.equal(m.dimsOk,true);assert.equal(m.fgCount,8);
});
test('same dimensions but shifted world origin must not overlay',async()=>{
  const a=app();a.state.current={roiFolders:['P']};a.state.currentVol=await R.parseNii(nii());
  const m={fileName:'mask.nii',entry:entry('mask.nii',nii({offset:[10,0,0]}))};
  await a.ensureMaskVol(m);assert.equal(m.dimsOk,false);assert.match(m.error,/几何|空间/);
});
test('missing spatial transform blocks overlay',async()=>{
  assert.equal(R.compareGeometry(await R.parseNii(nii()),await R.parseNii(nii({form:0}))).ok,false);
});
test('qform rotation, qfac and translation are parsed',async()=>{
  const b=nii({form:0,spacing:[2,3,4]}),v=new DataView(b);
  v.setInt16(252,1,true);v.setFloat32(76,-1,true);v.setFloat32(264,Math.SQRT1_2,true);v.setFloat32(268,10,true);
  const n=await R.parseNii(b);assert.ok(Math.abs(n.affine[0][1]+3)<1e-5);assert.ok(Math.abs(n.affine[1][0]-2)<1e-5);assert.equal(n.affine[2][2],-4);assert.equal(n.affine[0][3],10);
});
test('malformed, truncated and 4D inputs are rejected',async()=>{
  await assert.rejects(()=>R.parseNii(nii().slice(0,360)));
  const b=nii();new DataView(b).setInt16(40,4,true);new DataView(b).setInt16(48,2,true);
  await assert.rejects(()=>R.parseNii(b),/3D|三维|4D/);
});
test('geometry unit conversion and physical pixel size',async()=>{
  const n=await R.parseNii(nii({spacing:[.001,.001,.002],units:1}));
  assert.ok(Math.abs(n.spacing[2]-2)<1e-5);
});
test('duplicate patient filename is a conflict, never silent overwrite',()=>{
  const a=app(),t={};a.addToTree(t,'P',{name:'x.nii',path:'image/x.nii'});
  assert.throws(()=>a.addToTree(t,'P',{name:'x.nii',path:'other/image/x.nii'}),/重复|冲突/);
});
test('LRU evicts real cache entries',()=>{
  const a=app();for(let i=0;i<10;i++){const k='P'+i+'/i.nii';a.state.volCache[k]={data:new Uint8Array(8)};a.lruTouch(k);}
  assert.ok(Object.keys(a.state.volCache).length<=3);
});
test('local storage failure is reported and not swallowed',()=>{
  const a=app();a.ctx.localStorage.setItem=()=>{throw Error('quota');};
  assert.equal(a.persistAnnot(),false);assert.match(a.nodes.saveState.textContent,/失败/);
});
test('loading a new dataset without archive clears previous annotations',()=>{
  const a=app();a.state.annot={P:{status:'bad'}};a.state.signature='new';a.loadPersistedAnnot();assert.equal(Object.keys(a.state.annot).length,0);
});
test('signature independent of enumeration order and distinguishes file size',()=>{
  const a=app();a.state.imageTree={B:{'B.nii':{name:'B.nii',size:100}},A:{'A.nii':{name:'A.nii',size:99}}};a.computeSignature();const one=a.state.signature;
  a.state.imageTree={A:a.state.imageTree.A,B:a.state.imageTree.B};a.computeSignature();assert.equal(a.state.signature,one);
  a.state.imageTree.A['A.nii'].size=101;a.computeSignature();assert.notEqual(a.state.signature,one);
});
test('fallback root import uses only direct image/masks, ignoring resampled copy',async()=>{
  const a=app();const file=(p)=>({name:p.split('/').pop(),webkitRelativePath:'data/'+p,size:384,arrayBuffer:async()=>nii()});
  await a.ingest([file('image/P.nii'),file('masks/P/rectum.nii'),file('resampled/images/P.nii'),file('resampled/masks/P/rectum.nii')],'root');
  assert.equal(Object.keys(a.state.imageTree.P).length,1);assert.match(a.state.imageTree.P['P.nii'].path,/^image\//);
  assert.equal(Object.keys(a.state.roiTree.P).length,1);
});
test('loading error clears previous image and blocks verdict controls',async()=>{
  const a=app();a.state.imageTree={B:{'b.nii':entry('b.nii',new ArrayBuffer(8))}};
  a.state.currentVol={dims:[2,2,2]};await a.selectPatient({key:'B',name:'B',imageFolders:['B'],roiFolders:[]});
  assert.equal(a.state.currentVol,null);assert.equal(a.state.ready,false);assert.equal(a.nodes.btnSaveAnnot.disabled,true);
});
test('rapid A to B selection ignores late A image and never saves old UI to B',async()=>{
  const a=app();let release;const delayed=new Promise(r=>release=r);
  const ea=entry('a.nii');ea.file.arrayBuffer=()=>delayed;
  a.state.imageTree={A:{'a.nii':ea},B:{'b.nii':entry('b.nii',nii({values:[2,2,2,2,2,2,2,2]}))}};
  const pa={key:'A',name:'A',imageFolders:['A'],roiFolders:[]},pb={key:'B',name:'B',imageFolders:['B'],roiFolders:[]};
  const promise=a.selectPatient(pa);await a.selectPatient(pb);release(nii());await promise;
  assert.equal(a.state.currentKey,'B');assert.equal(a.state.currentVol.data[0],2);assert.equal(a.nodes.noteInput.value,'');
});

test('corrupt persisted archive must never be overwritten on next save',()=>{
  const a=app();a.state.signature='x';a.store.set('segqc_public_v4_x','broken');a.loadPersistedAnnot();
  assert.equal(a.persistAnnot(),false);assert.equal(a.store.get('segqc_public_v4_x'),'broken');
});
test('new Image directory clears previously paired masks',()=>{
  const a=app();a.state.roiTree={old:{}};
  a.activateTrees({new:{'new.nii':entry('new.nii')}},{},'image','new-images');
  assert.equal(Object.keys(a.state.roiTree).length,0);
});
test('loaded probability mask is explicitly blocked, empty integer mask stays reviewable',async()=>{
  const a=app();a.state.current={roiFolders:['P']};a.state.currentVol=await R.parseNii(nii());
  const m={fileName:'prob.nii',entry:entry('prob.nii',nii({values:new Array(8).fill(.1)}))};
  await a.ensureMaskVol(m);assert.equal(m.dimsOk,false);assert.match(m.error,/概率/);
  const empty={fileName:'empty.nii',entry:entry('empty.nii',nii({values:new Array(8).fill(0)}))};
  await a.ensureMaskVol(empty);assert.equal(empty.dimsOk,true);assert.equal(empty.fgCount,0);
});
test('intensity min/max uses scaled physical values',async()=>{
  const a=app();const v=await R.parseNii(nii({values:[0,1,2,3,4,5,6,7],slope:2,inter:10}));
  a.ensureMinMax(v);assert.equal(v._mm[0],10);assert.equal(v._mm[1],24);
});
test('same-sized changed image receives a different content digest',async()=>{
  const a=app();const first=await a.resolveVol(entry('i.nii',nii()),'a');
  const second=await a.resolveVol(entry('i.nii',nii({values:new Array(8).fill(2)})),'b');
  assert.match(first.contentHash,/^[0-9a-f]{64}$/);assert.notEqual(first.contentHash,second.contentHash);
});
test('unknown mask units need explicit confirmation and only identical numeric grids qualify',async()=>{
  const image=await R.parseNii(nii()),mask=await R.parseNii(nii({units:0}));
  const pending=R.compareGeometry(image,mask);assert.equal(pending.ok,false);assert.equal(pending.requiresUnitConfirmation,true);
  assert.equal(R.compareGeometry(image,mask,.01,true).ok,true);
  assert.equal(R.compareGeometry(image,await R.parseNii(nii({units:0,offset:[10,0,0]})),.01,true).ok,false);
});
test('validated small discrete labels compact without merging label values',async()=>{
  const a=app();a.state.current={roiFolders:['P']};a.state.currentVol=await R.parseNii(nii());
  const m={fileName:'label.nii',entry:entry('label.nii',nii({values:[0,1,9,0,1,9,0,0]}))};
  await a.ensureMaskVol(m);assert.equal(m.vol.data.BYTES_PER_ELEMENT,1);assert.deepEqual(Array.from(m.labels),[1,9]);assert.equal(m.vol.data[2],9);
});
test('native directory handles isolate direct dataset from nested resampled data',async()=>{
  const a=app();const f=(name,b)=>({name,kind:'file',getFile:async()=>({size:b.byteLength,lastModified:1,arrayBuffer:async()=>b})});
  const dir=(name,entries)=>({name,kind:'directory',async *values(){yield* entries;}});
  const original=f('P.nii',nii()),bad=f('P.nii',new ArrayBuffer(8));
  const root=dir('data',[dir('image',[original]),dir('masks',[dir('P',[f('rectum.nii',nii())])]),dir('resampled',[dir('images',[bad])])]);
  await a.ingestHandle(root,'root');assert.equal(Object.keys(a.state.imageTree).length,1);
  const p=a.state.patients[0];await a.selectPatient(p);assert.equal(a.state.ready,true);
});
test('other-sequence masks never disable a valid sequence with a different grid',async()=>{
  const a=app();a.state.imageTree={P:{'T2.nii':entry('T2.nii'),'ADC.nii':entry('ADC.nii',nii({dims:[3,3,3]}))}};
  a.state.roiTree={P:{'T2_rectum.nii':entry('T2_rectum.nii'),'ADC_rectum.nii':entry('ADC_rectum.nii',nii({dims:[3,3,3]}))}};
  await a.selectPatient({key:'case:P',name:'P',imageFolders:['P'],roiFolders:['P']});
  assert.equal(a.state.ready,true);assert.equal(a.state.masks.filter(m=>m.applicable).length,1);
  await a.loadSequence('T2');assert.equal(a.state.ready,true);assert.equal(a.state.currentVol.dims[0],2);
});
test('unit assumption is persisted in exact review asset stamp',async()=>{
  const a=app();a.state.current={name:'P',imageFolders:['P'],roiFolders:['P']};a.state.currentKey='case:P';a.state.selectedMaskId='mask';a.state.currentVol=await a.resolveVol(entry('i.nii'),'image');
  const m={id:'mask',name:'m',color:[255,0,0],alpha:.45,fileName:'m.nii',entry:entry('m.nii',nii({units:0})),applicable:true};a.state.masks=[m];
  await a.ensureMaskVol(m);assert.equal(a.state.ready,false);a.confirmMaskUnits();assert.equal(a.state.ready,true);assert.equal(m.unitAssumed,true);assert.match(a.currentAssetStamp(),/inherited-image-units/);
});
test('cached normalized masks must not apply slope and intercept twice',async()=>{
  const a=app();a.state.current={roiFolders:['P']};a.state.currentVol=await R.parseNii(nii());
  const e=entry('scaled.nii',nii({values:[0,1,0,1,0,1,0,1],slope:2,inter:0}));
  const results=[];
  for(let i=0;i<3;i++){const m={fileName:'scaled.nii',entry:e};await a.ensureMaskVol(m);results.push(Array.from(m.vol.data));}
  assert.deepEqual(results[0],results[1]);assert.deepEqual(results[1],results[2]);assert.equal(results[2][1],2);
});
test('tiny nonzero probability values must never be rounded into valid labels',async()=>{
  const a=app();a.state.current={roiFolders:['P']};a.state.currentVol=await R.parseNii(nii());
  const m={fileName:'prob.nii',entry:entry('prob.nii',nii({values:new Array(8).fill(1e-8)}))};
  await a.ensureMaskVol(m);assert.equal(m.dimsOk,false);assert.match(m.error,/概率/);
});
test('positive RAS storage is flipped into the local ITK-SNAP display convention',async()=>{
  const a=app(),vol=await R.parseNii(nii({dims:[3,4,5]}));a.state.currentVol=vol;
  a.state.view.axial.slice=2;a.state.view.coronal.slice=1;a.state.view.sagittal.slice=1;
  const axial=a.planeGeom('axial',vol),coronal=a.planeGeom('coronal',vol),sagittal=a.planeGeom('sagittal',vol);
  assert.equal(axial.getIdx(0,0),2+3*3+2*12);assert.equal(axial.getIdx(2,3),2*12);
  assert.equal(coronal.getIdx(0,0),2+1*3+4*12);assert.equal(coronal.getIdx(2,4),1*3);
  assert.equal(sagittal.getIdx(0,0),1+3*3+4*12);assert.equal(sagittal.getIdx(3,4),1);
});
test('all 48 signed axis permutations have correct anatomical screen directions',()=>{
  const perms=[[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]];
  for(const perm of perms)for(let bits=0;bits<8;bits++)for(const plane of ['axial','coronal','sagittal']){
    const dims=[3,4,5],affine=[[0,0,0,10],[0,0,0,20],[0,0,0,30]],spacing=[1,2,3];
    for(let src=0;src<3;src++)affine[perm[src]][src]=spacing[src]*(bits&(1<<src)?-1:1);
    const g=R.makeDisplayGeometry({dims,affine,spacing},plane,1);
    const pos=(u,v)=>{const p=g.getVoxel(u,v);return affine.map(row=>row[0]*p[0]+row[1]*p[1]+row[2]*p[2]+row[3]);};
    const x=plane==='sagittal'?1:0,y=plane==='axial'?1:2;
    assert.ok(pos(1,0)[x]<pos(0,0)[x]);assert.ok(pos(0,1)[y]<pos(0,0)[y]);
    assert.deepEqual(g.edgeLabels,plane==='axial'?{left:'R',right:'L',top:'A',bottom:'P'}:plane==='coronal'?{left:'R',right:'L',top:'S',bottom:'I'}:{left:'A',right:'P',top:'S',bottom:'I'});
    for(let v=0;v<g.H;v++)for(let u=0;u<g.W;u++){const ijk=g.getVoxel(u,v);assert.ok(ijk.every((q,i)=>q>=0&&q<dims[i]));assert.equal(ijk[g.sliceAxis],1);assert.equal(g.getIdx(u,v),ijk[0]+dims[0]*(ijk[1]+dims[1]*ijk[2]));}
    assert.equal(g.spacing[0],spacing[perm.indexOf(x)]);assert.equal(g.spacing[1],spacing[perm.indexOf(y)]);
  }
});
test('LPS storage is not erroneously mirrored in the axial plane',()=>{
  const vol={dims:[3,4,5],affine:[[-1,0,0,0],[0,-1,0,0],[0,0,2,0]],spacing:[1,1,2]};
  const g=R.makeDisplayGeometry(vol,'axial',2);assert.deepEqual(g.getVoxel(0,0),[0,0,2]);assert.deepEqual(g.getVoxel(2,3),[2,3,2]);
});
test('unknown or ambiguous spatial axes cannot be presented as anatomical views',()=>{
  assert.throws(()=>R.makeDisplayGeometry({dims:[2,2,2]},'axial',0),/方向|空间/);
  assert.throws(()=>R.makeDisplayGeometry({dims:[2,2,2],affine:[[1,1,0,0],[.1,-.1,0,0],[0,0,1,0]]},'axial',0),/方向|空间/);
});
test('different form codes with the same physical grid allow overlay and retain warning',async()=>{
  const image=await R.parseNii(nii({form:2})),mask=await R.parseNii(nii({form:1}));
  const result=R.compareGeometry(image,mask);assert.equal(result.ok,true);assert.match(result.warning,/代码/);assert.match(result.warning,/2/);assert.match(result.warning,/1/);
});
test('code mismatch never overrides true translation, spacing or handedness mismatch',async()=>{
  const image=await R.parseNii(nii({form:2}));
  for(const options of [{offset:[10,0,0]},{spacing:[2,1,1]},{spacing:[-1,1,1]}]){
    const result=R.compareGeometry(image,await R.parseNii(nii({form:1,...options})));
    assert.equal(result.ok,false);assert.match(result.reason,/几何/);
  }
});
test('matching form codes and grid do not produce a code warning',async()=>{
  const v=await R.parseNii(nii());assert.equal(R.compareGeometry(v,v).ok,true);assert.equal(R.compareGeometry(v,v).warning,'');
});
test('different codes plus missing units still require explicit confirmation',async()=>{
  const image=await R.parseNii(nii({form:2})),mask=await R.parseNii(nii({form:1,units:0}));
  const pending=R.compareGeometry(image,mask);assert.equal(pending.ok,false);assert.equal(pending.requiresUnitConfirmation,true);
  const confirmed=R.compareGeometry(image,mask,.01,true);assert.equal(confirmed.ok,true);assert.match(confirmed.warning,/代码/);
});
test('application retains code warning while enabling a valid refined mask',async()=>{
  const a=app();a.state.current={roiFolders:['P']};a.state.currentVol=await R.parseNii(nii({form:2}));
  const m={fileName:'refined.nii',entry:entry('refined.nii',nii({form:1}))};await a.ensureMaskVol(m);
  assert.equal(m.dimsOk,true);assert.equal(m.error,'');assert.match(m.warning,/代码/);assert.equal(m.fgCount,8);
});
