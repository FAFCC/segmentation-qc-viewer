    function validateAnnotations(annotations) { A.normalizeAnnotations(annotations,4); }
    function downloadText(text,type,name) {
      const url=URL.createObjectURL(new Blob([text],{type})),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
    }
    function exportBackup() {
      commitDraft();if(!state.patients.length){toast('请先加载数据集');return;}
      const payload=archivePayload();
      downloadText(JSON.stringify(payload,null,2),'application/json','逐掩码审核备份_'+state.signature+'_'+Date.now()+'.json');toast('已导出完整JSON备份');
    }
    async function restoreBackup(file) {
      if(!state.patients.length){toast('请先加载对应数据集');return;}
      try{
        if(!commitDraft())throw Error('当前草稿保存失败，请先导出备份');const p=JSON.parse(await file.text());if(p.datasetId!==state.signature)throw Error('数据集不匹配');
        const decoded=F.decode(p),incoming=decoded.annotations,catalog=L.catalog(p.labelCatalog||{}),names=L.names(p.labelNames||{}),cases=new Map(state.patients.map(p=>[p.key,p]));
        for(const [key,c] of Object.entries(incoming)){
          if(!cases.has(key))throw Error('存在未知病例');
          for(const maskKey of Object.keys(c.masks))if(!knownReview(cases.get(key),maskKey))throw Error('存在未知掩码或序列');
        }
        const merged=A.mergeAnnotations(state.annot,incoming);applyImportedFeedback(merged,catalog,names,{recoverCorrupt:true});toast('已恢复逐掩码审核；旧版病例级反馈保留为参考'+archiveConfigHint(decoded.configSnapshot));
      }catch(e){$('saveState').textContent='恢复失败：'+e.message;toast('恢复失败：'+e.message);}
    }
    function resetTrees() {
      state.loadToken++;state.current=null;state.currentKey=null;state.imgMap=null;state.roiMap=null;
      state.imageTree={};state.roiTree={};state.volCache={};state.lruOrder=[];
      state.draftDirty=false;state.loadingSequence=false;state.selectedMaskId=null;state.draft=null;$('noteInput').value='';$('requestInput').value='';clearVolume();renderReviewForm();
    }

