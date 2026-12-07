    function invalidMaskLabels(m) { return !!m.error && /非整数|非有限|负值|概率/.test(m.error); }
    function selectedLabelValue(m=selectedMask()) { return m?.labels?.length>1 && m.labels.includes(state.selectedLabel)?state.selectedLabel:null; }
    function labelInfo(m,v) { const value={...config.labels[m.name]?.[String(v)],...state.labelNames[m.name]?.[String(v)]};return value.name?{group:'',...value}:{name:'标签 '+v,group:''}; }
    function targets(m) { return m.labels?.length>1?m.labels:[null]; }
    function selectLabel(id,value) { if(state.loadingSequence||state.importing||!commitDraft())return;const m=state.masks.find(x=>x.id===id);if(!m?.labels?.includes(value))return;state.selectedMaskId=id;state.selectedLabel=value;state.draft=null;loadAnnotToUI(state.currentKey);renderMaskPanel(); }
    function toggleLabel(v) { const m=selectedMask();if(!m)return;m.hiddenLabels=m.hiddenLabels||new Set();if(m.hiddenLabels.has(v))m.hiddenLabels.delete(v);else m.hiddenLabels.add(v);m.labelRevision=(m.labelRevision||0)+1;renderAll();renderLabelPanel(); }
    function setLabelVisibility(mode) { const m=selectedMask();if(!m)return;m.hiddenLabels=new Set(mode==='all'?[]:m.labels.filter(v=>mode!=='only'||v!==state.selectedLabel));if(mode!=='none'&&m.dimsOk)m.visible=true;m.labelRevision=(m.labelRevision||0)+1;renderAll();renderMaskPanel(); }
    function showOnlySelectedLabel(){setLabelVisibility('only');}
    function filteredLabels(m) {
      const query=$('labelSearch').value.trim().toLowerCase(),filter=$('labelFilterStatus').value||'all';let inSlice=null;
      if(filter==='current'&&m.vol&&state.currentVol){const plane=state.activePlane||'axial',key=plane+':'+state.view[plane].slice;if(m._sliceLabels?.key===key)inSlice=m._sliceLabels.values;else{const g=planeGeom(plane,state.currentVol);inSlice=new Set();for(let y=0;y<g.H;y++)for(let x=0;x<g.W;x++)inSlice.add(m.vol.data[g.getIdx(x,y)]);m._sliceLabels={key,values:inSlice};}}
      return (m.labels||[]).filter(v=>{const info=labelInfo(m,v),status=maskStatus(state.currentKey,state.currentSequence,m.id,v);return (!query||(v+' '+info.name+' '+info.group).toLowerCase().includes(query))&&(!inSlice||inSlice.has(v))&&(filter!=='bad'||status==='bad')&&(filter!=='uncertain'||status==='uncertain')&&(filter!=='unreviewed'||['unreviewed','pending','stale'].includes(status));});
    }
    function renderLabelPanel() {
      const m=selectedMask(),show=!!(m?.labels?.length>1);$('labelPanel').hidden=!show;if(!show)return;
      const list=$('labelList');list.innerHTML='';const labels=filteredLabels(m),pages=Math.max(1,Math.ceil(labels.length/50));state.labelPage=Math.max(0,Math.min(state.labelPage,pages-1));
      for(const v of labels.slice(state.labelPage*50,state.labelPage*50+50)){const info=labelInfo(m,v),status=maskStatus(state.currentKey,state.currentSequence,m.id,v),row=document.createElement('div');row.className='label-row'+(state.selectedLabel===v?' selected':'');
        row.innerHTML='<input type="checkbox" aria-label="显示标签 '+v+'" '+(!m.hiddenLabels?.has(v)?'checked':'')+'><span class="label-swatch" style="background:rgb('+labelColor(m,v).join(',')+')"></span><button class="label-select" title="'+escapeHtml(info.group)+'">'+v+' · '+escapeHtml(info.name)+(info.group?' ['+escapeHtml(info.group)+']':'')+'</button><span class="review-badge '+status+'">'+A.LABELS[status]+'</span>';
        row.querySelector('input').disabled=!!state.loadingSequence;row.querySelector('input').onchange=()=>toggleLabel(v);row.querySelector('button').onclick=()=>selectLabel(m.id,v);list.appendChild(row);
      }
      $('labelPager').textContent='匹配 '+labels.length+' / '+m.labels.length+' 个标签 ｜ 第 '+(state.labelPage+1)+' / '+pages+' 页';$('btnLabelPrev').disabled=state.labelPage===0;$('btnLabelNext').disabled=state.labelPage>=pages-1;
    }
    async function importLabelNames(file) { const m=selectedMask(),token=state.loadToken;if(!m)return;try{const value=L.parseNames(await file.text());if(token!==state.loadToken||selectedMask()?.id!==m.id){toast('病例已切换，请重新导入名称');return;}state.labelNames={...state.labelNames,[m.name]:value};m._labelColors=null;m._layerCache=null;if(m.labels?.length===1&&labelInfo(m,m.labels[0]).color)m.color=labelColor(m,m.labels[0]).slice();persistAnnot();renderAll();renderLabelPanel();renderReviewForm();toast('标签名称已载入，按同名掩码文件复用');}catch(e){toast('标签名称导入失败：'+e.message);} }
    function knownReview(p,key) { try{const parts=JSON.parse(key);if(!Array.isArray(parts)||![2,3].includes(parts.length)||parts.length===3&&!L.positive(parts[2]))return false;return expectedFileReviews(p).some(e=>e.sequence===parts[0]&&e.maskId===parts[1]);}catch{return false;} }
    function applyLabelMetadata(catalog,names) {
      const c=L.catalog(catalog),n=L.names(names),known=new Set(state.patients.flatMap(p=>expectedFileReviews(p).map(e=>e.maskId)));
      for(const key of Object.keys(c))if(!known.has(key))throw Error('标签目录含未知掩码');
      const effective=effectiveLabelNames();
      for(const [key,value]of Object.entries(n))for(const [v,entry]of Object.entries(value))if(state.labelNames[key]?.[v]&&JSON.stringify(effective[key][v])!==JSON.stringify(entry))throw Error('标签名称映射冲突');
      const loaded=Object.fromEntries(state.masks.filter(m=>m.labels&&!invalidMaskLabels(m)).map(m=>[m.id,m.labels.slice()]));
      state.labelCatalog={...state.labelCatalog,...c,...loaded};state.labelNames={...state.labelNames};for(const [key,value]of Object.entries(n))state.labelNames[key]={...state.labelNames[key],...value};
      for(const m of state.masks){m._labelColors=null;m._layerCache=null;if(m.labels?.length===1&&labelInfo(m,m.labels[0]).color)m.color=labelColor(m,m.labels[0]).slice();}
    }
    function expectedFileReviews(p) {
      const imageMap=state.imageTree[p.imageFolders?.[0]]||{},roiMap=state.roiTree[p.roiFolders?.[0]]||{},seqs=Object.keys(imageMap).map(stripExt).sort(),out=[];
      for(const sequence of seqs)for(const fileName of Object.keys(roiMap).sort()){const maskId=p.roiFolders[0]+'/'+fileName,maskName=R.stripPatientPrefix(fileName,p.roiFolders[0]);if(R.maskMatchesSeq(maskName,sequence,seqs.length))out.push({key:A.reviewKey(sequence,maskId),maskId,maskName,maskFile:fileName,sequence});}return out;
    }

    function selectedMask() { return state.masks.find(m=>m.id===state.selectedMaskId) || null; }
    function currentReviewKey(m=selectedMask()) { return m?A.reviewKey(state.currentSequence,m.id,selectedLabelValue(m)):null; }
    function currentAssetStamp(m=selectedMask(),label=selectedLabelValue(m)) {
      if(!m || !state.currentVol?.contentHash || !m.vol?.contentHash || m.dimsOk!==true)return null;
      return JSON.stringify([state.currentSequence,state.currentVol.contentHash+'|display:itksnap-right-left-anterior-left-v1',label==null?m.id:m.id+'|label:'+label,m.vol.contentHash,m.unitAssumed?'inherited-image-units':'header-units']);
    }
    function expectedReviews(p) {
      return expectedFileReviews(p).flatMap(e=>{const labels=state.labelCatalog[e.maskId];return labels?.length>1?labels.map(v=>({...e,key:A.reviewKey(e.sequence,e.maskId,v),labelValue:v,labelName:labelInfo({name:e.maskName},v).name})):e;});
    }
    function caseSummary(p) {
      const c=state.annot[p.key];return A.summarize(expectedReviews(p).map(x=>x.key),c?.masks||{},state.verifiedMasks[p.key]||{});
    }
    function maskStatus(caseKey,sequence,maskId,labelValue) {
      const key=A.reviewKey(sequence,maskId,labelValue);return A.effectiveStatus(state.annot[caseKey]?.masks?.[key],state.verifiedMasks[caseKey]?.[key]);
    }
    function reviewState(key) {
      const p=state.patients.find(p=>p.key===key);return p?caseSummary(p).status:'unreviewed';
    }
    function verifyCurrentReview() {
      if(!state.currentKey)return;
      state.verifiedMasks[state.currentKey]=state.verifiedMasks[state.currentKey]||{};
      for(const m of state.masks)for(const value of targets(m)){const stamp=currentAssetStamp(m,value),key=A.reviewKey(state.currentSequence,m.id,value);if(stamp)state.verifiedMasks[state.currentKey][key]=stamp;else delete state.verifiedMasks[state.currentKey][key];}
      if(!state.draftDirty)loadAnnotToUI(state.currentKey);
      renderMaskPanel();renderPatientList();
    }
    function selectMask(id) {
      if(state.loadingSequence || state.importing)return;
      if(!commitDraft())return;state.selectedMaskId=id;const chosen=selectedMask();state.selectedLabel=chosen?.labels?.length>1?chosen.labels[0]:null;state.labelPage=0;state.draft=null;loadAnnotToUI(state.currentKey);renderMaskPanel();
    }
    function loadAnnotToUI(key) {
      const m=selectedMask(),r=m?state.annot[key]?.masks?.[currentReviewKey(m)]:null;
      const status=m?maskStatus(key,state.currentSequence,m.id,selectedLabelValue(m)):'unreviewed';
      state.draft=r?JSON.parse(JSON.stringify(r)):{status:'unreviewed',issues:[],note:'',request:'',locations:[]};
      state.draft.status=A.STATUSES.includes(status)?status:'unreviewed';state.draftStatus=state.draft.status;state.draftDirty=false;
      renderReviewForm();
    }
    function renderReviewForm() {
      const m=selectedMask(),d=state.draft||{status:'unreviewed',issues:[],note:'',request:'',locations:[]};
      $('selectedMaskName').textContent=m?m.name+(selectedLabelValue(m)!=null?' / '+selectedLabelValue(m)+' · '+labelInfo(m,selectedLabelValue(m)).name:''):'未选择掩码';$('noteInput').value=d.note||'';$('requestInput').value=d.request||'';
      const status=m?maskStatus(state.currentKey,state.currentSequence,m.id,selectedLabelValue(m)):'unreviewed';
      $('maskReviewHint').textContent=status==='stale'?'文件或显示版本变化，旧意见保留供参考，请重新判定':status==='pending'?'历史反馈尚未核验当前文件，请重新判定':m?.error?'加载问题：可记录修改意见或不确定，不能判定通过':m?.labelFilter!=null?'当前仅显示部分标签；通过前将恢复全部标签供核对':'';
      document.querySelectorAll('#annotBox .annot-status button').forEach(b=>b.classList.toggle('active',b.dataset.s===d.status));
      renderIssueChips();renderLocations();
      const old=m?.labels?.length>1?state.annot[state.currentKey]?.masks?.[A.reviewKey(state.currentSequence,m.id)]:null;$('legacyFileReview').hidden=!old;$('legacyFileText').textContent=old?'旧文件判断：'+A.LABELS[old.status]+'\n'+(old.note||'')+'\n'+(old.request||''):'';
      const legacy=state.annot[state.currentKey]?.legacyPatientReview;$('legacyReview').hidden=!legacy;
      $('legacyText').textContent=legacy?('旧判断：'+({ok:'正确',bad:'有误',todo:'待定'}[legacy.status]||legacy.status)+'\n'+(legacy.note||'无文字备注')):'';
      setReviewReady(state.ready);
    }
    function renderIssueChips() {
      const list=$('issueChips');list.innerHTML='';
      const configured=config.issues.map(x=>x.id),all=[...configured,...(state.draft?.issues||[]).filter(id=>!configured.includes(id))];
      for(const issue of all){const b=document.createElement('button');b.textContent=issueLabel(issue,state.draft)+(configured.includes(issue)?'':'（历史项）');b.classList.toggle('active',!!state.draft?.issues.includes(issue));b.disabled=!selectedMask()||!!state.loadingSequence;b.setAttribute?.('aria-pressed',String(!!state.draft?.issues.includes(issue)));b.onclick=()=>toggleIssue(issue);list.appendChild(b);}
    }
    function markDraftDirty() {
      if(!selectedMask() || !state.draft || state.loadingSequence)return;
      state.draftDirty=true;$('saveState').textContent='当前掩码有未保存内容';
      clearTimeout(state.saveTimer);const caseKey=state.currentKey,id=state.selectedMaskId;
      state.saveTimer=setTimeout(()=>{if(caseKey===state.currentKey && id===state.selectedMaskId)commitDraft();},600);
    }
    function setDraftStatus(status) {
      const m=selectedMask();if(!m || !state.draft || state.loadingSequence || !A.STATUSES.includes(status))return;
      if(status==='ok' && (!state.currentVol || state.currentVol.geometryError || m.dimsOk!==true))return;
      if(status==='ok' && selectedLabelValue(m)!=null && (!m.visible||m.hiddenLabels?.has(state.selectedLabel))){m.visible=true;m.hiddenLabels=m.hiddenLabels||new Set();m.hiddenLabels.delete(state.selectedLabel);m.labelRevision=(m.labelRevision||0)+1;renderAll();renderMaskPanel();$('maskReviewHint').textContent='已显示当前标签，请核对后再次点击通过';return;}
      if(status==='ok' && selectedLabelValue(m)==null && m.labelFilter!=null){m.labelFilter=null;m._layerCache={};renderAll();renderMaskPanel();$('maskReviewHint').textContent='已恢复全部标签，请核对后再点通过';return;}
      state.draft.status=status;state.draftStatus=status;markDraftDirty();
      document.querySelectorAll('#annotBox .annot-status button').forEach(b=>b.classList.toggle('active',b.dataset.s===status));
    }
    function toggleIssue(issue) {
      if(!state.draft || (!config.issues.some(x=>x.id===issue)&&!state.draft.issues.includes(issue)))return;
      const i=state.draft.issues.indexOf(issue);if(i<0)state.draft.issues.push(issue);else state.draft.issues.splice(i,1);
      markDraftDirty();renderIssueChips();
    }
    function commitDraft() {
      clearTimeout(state.saveTimer);
      const m=selectedMask();if(!state.currentKey || !m || !state.draftDirty || !state.draft)return true;
      const key=currentReviewKey(m),record={...state.draft,issueLabels:Object.fromEntries(state.draft.issues.map(id=>[id,issueLabel(id,state.draft)])),status:state.draftStatus,note:$('noteInput').value,request:$('requestInput').value,
        ...(selectedLabelValue(m)!=null?{labelValue:selectedLabelValue(m),labelName:labelInfo(m,selectedLabelValue(m)).name}:{}),maskId:m.id,maskName:m.name,maskFile:m.fileName,sequence:state.currentSequence,assets:currentAssetStamp(m),ts:Date.now()};
      A.validateReview(record);const c=state.annot[state.currentKey]||(state.annot[state.currentKey]={masks:{}});c.masks[key]=record;
      const stamp=currentAssetStamp(m);if(stamp){state.verifiedMasks[state.currentKey]=state.verifiedMasks[state.currentKey]||{};state.verifiedMasks[state.currentKey][key]=stamp;}
      state.draft=JSON.parse(JSON.stringify(record));const ok=persistAnnot();state.draftDirty=!ok;renderPatientList();renderMaskPanel();return ok;
    }
    function saveAnnot() { if(!selectedMask()||state.loadingSequence)return;state.draftDirty=true;if(commitDraft())toast('已保存当前掩码审核'); }
    async function goNextMask(onlyUnreviewed=false) {
      if(!commitDraft())return;
      const tasks=state.masks.filter(m=>m.applicable!==false).flatMap(m=>targets(m).map(value=>({m,value}))),i=tasks.findIndex(t=>t.m.id===state.selectedMaskId&&t.value===selectedLabelValue(t.m));
      const choose=t=>t.value==null?selectMask(t.m.id):selectLabel(t.m.id,t.value);
      if(!onlyUnreviewed&&i+1<tasks.length){choose(tasks[i+1]);return;}
      if(onlyUnreviewed)for(let k=1;k<tasks.length;k++){const t=tasks[(i+k+tasks.length)%tasks.length];if(['unreviewed','pending','stale'].includes(maskStatus(state.currentKey,state.currentSequence,t.m.id,t.value))){choose(t);return;}}
      const expected=expectedReviews(state.current),sequences=[...new Set(expected.map(x=>x.sequence))],si=sequences.indexOf(state.currentSequence);
      const target=onlyUnreviewed?expected.find(x=>x.sequence!==state.currentSequence&&['unreviewed','pending','stale'].includes(maskStatus(state.currentKey,x.sequence,x.maskId,x.labelValue))):expected.find(x=>sequences.indexOf(x.sequence)>si);
      if(target){await loadSequence(target.sequence);if(target.labelValue!=null)selectLabel(target.maskId,target.labelValue);else selectMask(target.maskId);return;}
      const rows=filteredPatients(),index=rows.findIndex(p=>p.key===state.currentKey);
      for(let k=1;k<=rows.length;k++){const p=rows[(index+k+rows.length)%rows.length];if(p.key===state.currentKey)continue;if(onlyUnreviewed && caseSummary(p).remaining===0)continue;await selectPatient(p);if(onlyUnreviewed){const next=expectedReviews(p).find(x=>['unreviewed','pending','stale'].includes(maskStatus(p.key,x.sequence,x.maskId,x.labelValue)));if(next){if(next.sequence!==state.currentSequence)await loadSequence(next.sequence);if(next.labelValue!=null)selectLabel(next.maskId,next.labelValue);else selectMask(next.maskId);}}return;}
      toast('当前筛选下已无下一个待审核项目');
    }
    function recordLocation() {
      const m=selectedMask(),vol=state.currentVol;if(!m?.vol || !vol || state.loadingSequence || !state.draft)return;
      const plane=state.activePlane||'axial',g=planeGeom(plane,vol),sliceIndex=state.view[plane].slice;
      const locations=state.draft.locations;
      if(locations.some(x=>x.plane===plane&&x.sliceIndex===sliceIndex&&x.imageHash===vol.contentHash&&x.maskHash===m.vol.contentHash)){toast('当前层已记录');return;}
      const voxel=state.linkViews?linkedVoxel():g.getVoxel(Math.floor(g.W/2),Math.floor(g.H/2));
      const world=vol.geometryError?null:vol.affine.map(row=>row[0]*voxel[0]+row[1]*voxel[1]+row[2]*voxel[2]+row[3]);
      locations.push({plane,sourceAxis:g.sliceAxis,sliceIndex,imageHash:vol.contentHash,maskHash:m.vol.contentHash,voxel,worldRASmm:world});
      markDraftDirty();renderLocations();
    }
    function jumpLocation(index) {
      const loc=state.draft?.locations[index],m=selectedMask();if(!loc)return;
      if(loc.imageHash!==state.currentVol?.contentHash || loc.maskHash!==m?.vol?.contentHash){toast('文件版本变化，不能跳转旧定位');return;}
      const g=planeGeom(loc.plane,state.currentVol);if(loc.sourceAxis!==g.sliceAxis || loc.sliceIndex<0 || loc.sliceIndex>=g.N){toast('定位层号与当前影像不匹配');return;}
      state.activePlane=loc.plane;$('issuePlane').value=loc.plane;state.view[loc.plane].slice=loc.sliceIndex;if(state.linkViews&&loc.voxel)locateVoxel(loc.voxel);else renderAll();
      toast('已返回'+({axial:'横断',coronal:'冠状',sagittal:'矢状'}[loc.plane])+'面第'+(loc.sliceIndex+1)+'层');
    }
    function removeLocation(index) { if(!state.draft)return;state.draft.locations.splice(index,1);markDraftDirty();renderLocations(); }
    function renderLocations() {
      const list=$('locationList');list.innerHTML='';const locations=state.draft?.locations||[];
      if(!locations.length){list.textContent='尚未记录问题层';return;}
      locations.forEach((loc,index)=>{const div=document.createElement('div');div.className='location-item';div.innerHTML='<span>'+({axial:'横断',coronal:'冠状',sagittal:'矢状'}[loc.plane])+' 第'+(loc.sliceIndex+1)+'层（原始'+['i','j','k'][loc.sourceAxis]+'）</span><button class="jump-location">返回查看</button><button class="remove-location">删除</button>';div.querySelector('.jump-location').onclick=()=>jumpLocation(index);div.querySelector('.remove-location').onclick=()=>removeLocation(index);list.appendChild(div);});
    }
