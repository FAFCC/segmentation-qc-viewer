/* Pure review model. Browser + Node. Never changes images, masks or legacy archives. */
(function(global){
  'use strict';
  const STATUSES=['unreviewed','ok','bad','uncertain'];
  const ISSUES=['漏标','过分割','欠分割','边界偏移','误标其他结构','其他'];
  const LABELS={unreviewed:'未审核',ok:'通过',bad:'需修改',uncertain:'不确定',pending:'历史待核验',stale:'文件变化需复核',partial:'审核中'};
  const clone=value=>JSON.parse(JSON.stringify(value));
  const dict=value=>value && typeof value==='object' && !Array.isArray(value);
  function safeKey(key){if(['__proto__','constructor','prototype'].includes(key))throw Error('无效记录键');}
  function validIssue(id){return typeof id==='string'&&id.trim()===id&&id.length>0&&id.length<=100&&!['__proto__','constructor','prototype'].includes(id);}
  function validateIssueLabels(value){if(!dict(value))throw Error('问题类型字典无效');for(const [id,label]of Object.entries(value)){if(!validIssue(id)||typeof label!=='string'||!label.trim()||label.length>500)throw Error('问题类型字典无效');}return value;}
  function reviewKey(sequence,maskId,labelValue){return JSON.stringify(labelValue==null?[sequence,maskId]:[sequence,maskId,labelValue]);}
  function validateLocation(loc){
    if(!dict(loc) || !['axial','coronal','sagittal'].includes(loc.plane) || !Number.isInteger(loc.sourceAxis) || loc.sourceAxis<0 || loc.sourceAxis>2 || !Number.isInteger(loc.sliceIndex) || loc.sliceIndex<0 || typeof loc.imageHash!=='string' || typeof loc.maskHash!=='string')throw Error('无效问题定位');
    for(const field of ['voxel','worldRASmm'])if(loc[field]!=null && (!Array.isArray(loc[field]) || loc[field].length!==3 || !loc[field].every(Number.isFinite)))throw Error('无效问题定位坐标');
  }
  function validateReview(r){
    if(!dict(r) || !STATUSES.includes(r.status))throw Error('无效审核状态');
    if(!Array.isArray(r.issues) || r.issues.length>500 || r.issues.some(x=>!validIssue(x)) || new Set(r.issues).size!==r.issues.length)throw Error('无效问题类型');
    if(r.issueLabels!=null)validateIssueLabels(r.issueLabels);
    if(typeof r.note!=='string' || typeof r.request!=='string' || !Array.isArray(r.locations))throw Error('无效审核文本或定位');
    r.locations.forEach(validateLocation);
    if(r.assets!=null && typeof r.assets!=='string')throw Error('无效内容摘要');
    if(r.labelValue!=null&&(!Number.isSafeInteger(r.labelValue)||r.labelValue<=0))throw Error('无效标签值');
    if(r.labelName!=null&&typeof r.labelName!=='string')throw Error('无效标签名称');
    if(r.ts!=null && (!Number.isFinite(r.ts) || r.ts<0))throw Error('无效审核时间');
    for(const field of ['maskId','maskName','maskFile','sequence'])if(r[field]!=null && typeof r[field]!=='string')throw Error('无效掩码标识');
  }
  function normalizeAnnotations(input,version){
    if(!dict(input))throw Error('无效标注集合');
    if(![2,3,4].includes(version))throw Error('不支持的存档版本');
    const out={};
    for(const [key,value] of Object.entries(input)){
      safeKey(key);
      if(version===2){
        if(!dict(value) || !['ok','bad','todo'].includes(value.status) || typeof value.note!=='string')throw Error('无效旧版病例级反馈');
        out[key]={masks:{},legacyPatientReview:clone(value)};
      }else{
        if(!dict(value) || !dict(value.masks))throw Error('无效病例掩码审核集合');
        for(const [maskKey,r] of Object.entries(value.masks)){safeKey(maskKey);validateReview(r);if(r.labelValue!=null){let key;try{key=JSON.parse(maskKey);}catch{throw Error('标签审核键无效');}if(!Array.isArray(key)||key.length!==3||key[2]!==r.labelValue||key[0]!==r.sequence||key[1]!==r.maskId)throw Error('标签身份与审核键不一致');}}
        if(value.legacyPatientReview!=null){const legacy=value.legacyPatientReview;if(!dict(legacy)||!['ok','bad','todo'].includes(legacy.status)||typeof legacy.note!=='string')throw Error('无效历史病例级记录');}
        out[key]=clone(value);
      }
    }
    return out;
  }
  function effectiveStatus(review,verifiedAssets){
    if(!review || review.status==='unreviewed')return 'unreviewed';
    if(!verifiedAssets)return 'pending';
    return review.assets && review.assets===verifiedAssets?review.status:'stale';
  }
  function summarize(expectedKeys,records={},verified={}){
    const counts={ok:0,bad:0,uncertain:0,unreviewed:0,pending:0,stale:0};
    for(const key of expectedKeys)counts[effectiveStatus(records[key],verified[key])]++;
    const total=expectedKeys.length,done=counts.ok+counts.bad+counts.uncertain;
    const status=counts.bad?'bad':total>0&&counts.ok===total?'ok':counts.uncertain?'uncertain':counts.pending||counts.stale?'pending':done?'partial':'unreviewed';
    return {total,done,remaining:total-done,status,counts};
  }
  function semantic(record){const c=clone(record);delete c.ts;const sort=v=>Array.isArray(v)?v.map(sort):dict(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,sort(v[k])])):v;return JSON.stringify(sort(c));}
  function mergeAnnotations(base,incoming){
    const out=normalizeAnnotations(base,3),add=normalizeAnnotations(incoming,3);
    for(const [caseKey,value] of Object.entries(add)){
      if(!out[caseKey]){out[caseKey]=clone(value);continue;}
      const target=out[caseKey];
      for(const [key,r] of Object.entries(value.masks)){
        if(target.masks[key] && semantic(target.masks[key])!==semantic(r))throw Error('反馈冲突：'+caseKey+' / '+key);
        if(!target.masks[key])target.masks[key]=clone(r);
      }
      if(value.legacyPatientReview){
        if(target.legacyPatientReview && semantic(target.legacyPatientReview)!==semantic(value.legacyPatientReview))throw Error('旧版病例级反馈冲突：'+caseKey);
        if(!target.legacyPatientReview)target.legacyPatientReview=clone(value.legacyPatientReview);
      }
    }
    return out;
  }
  const API={STATUSES,ISSUES,LABELS,reviewKey,normalizeAnnotations,effectiveStatus,summarize,mergeAnnotations,validateReview,validateIssueLabels};
  if(typeof module!=='undefined' && module.exports)module.exports=API;else global.ROIQCReview=API;
})(typeof window!=='undefined'?window:globalThis);
