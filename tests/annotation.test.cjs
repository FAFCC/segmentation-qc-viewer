const {test}=require('node:test');const assert=require('node:assert/strict');
const A=require('../src/review/annotation.js');
const review=(extra={})=>({status:'ok',issues:[],note:'',request:'',locations:[],assets:'stamp',ts:1,...extra});
test('review identity separates mask file and sequence',()=>{
  assert.notEqual(A.reviewKey('T2','rectum.nii'),A.reviewKey('ADC','rectum.nii'));
  assert.notEqual(A.reviewKey('T2','rectum.nii'),A.reviewKey('T2','sigmoid.nii'));
});
test('legacy patient pass remains reference without approving any mask',()=>{
  const old={P:{status:'ok',note:'old',ts:12,assets:'legacy'}};
  const migrated=A.normalizeAnnotations(old,2);assert.equal(Object.keys(migrated.P.masks).length,0);assert.deepEqual(migrated.P.legacyPatientReview,old.P);
});
test('effective review needs matching content stamp',()=>{
  assert.equal(A.effectiveStatus(null,null),'unreviewed');assert.equal(A.effectiveStatus(review(),null),'pending');
  assert.equal(A.effectiveStatus(review(),'changed'),'stale');assert.equal(A.effectiveStatus(review(),'stamp'),'ok');
  assert.equal(A.effectiveStatus(review({status:'unreviewed'}),'stamp'),'unreviewed');
});
test('case completion requires every expected mask',()=>{
  const expected=['r','s','o'],records={r:review(),s:review({status:'bad'})},verified={r:'stamp',s:'stamp'};
  const summary=A.summarize(expected,records,verified);assert.equal(summary.status,'bad');assert.equal(summary.done,2);assert.equal(summary.total,3);
  assert.notEqual(A.summarize(expected,{r:review()},{r:'stamp'}).status,'ok');
  assert.equal(A.summarize(expected,{r:review(),s:review(),o:review()},{r:'stamp',s:'stamp',o:'stamp'}).status,'ok');
  assert.notEqual(A.summarize([],{},{}).status,'ok');
});
test('disjoint mask feedback merges, conflict rejects without mutation',()=>{
  const base={P:{masks:{r:review()}}},incoming={P:{masks:{s:review({status:'bad',note:'fix'})}}};
  const merged=A.mergeAnnotations(base,incoming);assert.equal(Object.keys(merged.P.masks).length,2);assert.equal(Object.keys(base.P.masks).length,1);
  assert.throws(()=>A.mergeAnnotations(base,{P:{masks:{r:review({status:'bad'})}}}),/冲突/);assert.equal(base.P.masks.r.status,'ok');
});
test('schema3 rejects invalid status, problem location and dangerous keys',()=>{
  assert.throws(()=>A.normalizeAnnotations({P:{masks:{r:review({status:'approved'})}}},3),/状态/);
  assert.throws(()=>A.normalizeAnnotations({P:{masks:{r:review({locations:[{plane:'axial',sliceIndex:-1}]})}}},3),/定位/);
  assert.throws(()=>A.normalizeAnnotations(JSON.parse('{"__proto__":{"masks":{}}}'),3),/键/);
});
test('full structured feedback survives JSON normalization',()=>{
  const value={P:{masks:{r:review({status:'bad',issues:['欠分割'],note:'line1\nline2',request:'补全',locations:[{plane:'axial',sourceAxis:2,sliceIndex:4,imageHash:'image',maskHash:'mask',voxel:[2,2,4],worldRASmm:[1,2,3]}]})}}};
  assert.deepEqual(A.normalizeAnnotations(JSON.parse(JSON.stringify(value)),3),value);
});
