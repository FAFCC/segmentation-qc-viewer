    function persistAnnot({recoverCorrupt=false}={}) {
      try{
        const storageKey='segqc_public_v4_'+(state.signature||'default');
        if(state.archiveCorrupt){
          if(!recoverCorrupt)throw Error('原存档损坏，禁止覆盖');
          const raw=localStorage.getItem(storageKey);
          if(raw!=null){let backupKey=storageKey+'.corrupt-'+Date.now(),suffix=0;while(localStorage.getItem(backupKey)!=null)backupKey=storageKey+'.corrupt-'+Date.now()+'-'+(++suffix);localStorage.setItem(backupKey,raw);}
        }
        const payload=archivePayload();
        localStorage.setItem(storageKey,JSON.stringify(payload));
        state.archiveCorrupt=false;state.storageFailed=false;$('saveState').textContent='已保存当前掩码审核；建议导出JSON备份';return true;
      }catch(e){state.storageFailed=true;$('saveState').textContent='保存失败：'+e.message+'；请立即导出JSON备份';toast('保存失败，请导出JSON备份');return false;}
    }
    function applyImportedFeedback(merged,catalog,names,options={}){
      const before={annot:state.annot,labelCatalog:state.labelCatalog,labelNames:state.labelNames,archiveCorrupt:state.archiveCorrupt},colors=state.masks.map(m=>[m,m.color?.slice()]);
      try{
        applyLabelMetadata(catalog,names);state.annot=merged;
        if(!persistAnnot(options))throw Error('浏览器未能保存，导入未应用；原审核保留，请保留导入文件并解决存储问题');
      }catch(e){Object.assign(state,before);for(const [m,color]of colors){m.color=color;m._labelColors=null;m._layerCache=null;}throw e;}
      verifyCurrentReview();renderPatientList();
    }
    function loadPersistedAnnot() {
      state.annot={};state.labelCatalog={};state.labelNames={};state.verifiedMasks={};state.verifiedReviews={};state.draftDirty=false;state.archiveCorrupt=false;
      try{
        const key=state.signature||'default';let raw=localStorage.getItem('segqc_public_v4_'+key);

        if(raw){const p=JSON.parse(raw);if(p.datasetId!==state.signature)throw Error('数据集不匹配');state.annot=F.decode(p).annotations;state.labelCatalog=L.catalog(p.labelCatalog||{});state.labelNames=L.names(p.labelNames||{});}
        state.storageFailed=false;$('saveState').textContent=raw?'已恢复历史审核；文件加载后核验摘要':'新数据集：审核按掩码独立保存';
      }catch(e){state.storageFailed=true;state.archiveCorrupt=!(e.name==='SecurityError'||e.message==='SecurityError');$('saveState').textContent='读取存档失败：'+e.message+'；请保留旧备份';}
    }
    function computeSignature() {
      const manifest=[];
      for(const [tag,tree] of [['image',state.imageTree],['roi',state.roiTree]]) {
        for(const p of Object.keys(tree).sort())for(const f of Object.keys(tree[p]).sort()){
          const e=tree[p][f];manifest.push([tag,p,f,e.size||0]);
        }
      }
      const text=JSON.stringify(manifest);let a=2166136261,b=5381;
      for(let i=0;i<text.length;i++){a=Math.imul(a^text.charCodeAt(i),16777619)>>>0;b=(Math.imul(b,33)^text.charCodeAt(i))>>>0;}
      state.signature='manifest2-'+a.toString(16)+'-'+b.toString(16)+'-'+manifest.length;
    }

