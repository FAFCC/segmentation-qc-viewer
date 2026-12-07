    function inferColMap(headers) {
      return T.infer(headers,config.fields);
    }

    function colNameMap() {
      const h = state.xlsx.headers; const cm = state.colMap || {};
      const name = (i) => (i >= 0 && h[i] != null ? String(h[i]).trim() : '');
      return { name: name(cm.name), id: name(cm.id), checkno: name(cm.checkno), her2: name(cm.her2), report: name(cm.report), diag: name(cm.diag) };
    }

    function autoMatchIfReady() {
      const nImg = Object.keys(state.imageTree).length;
      const nRoi = Object.keys(state.roiTree).length;
      if (nImg || nRoi) doMatch(); // 只要导入了 Image 或 ROI 就立即生成患者列表（无 xlsx 也能预览）
    }

    function doMatch() {
      if(!commitDraft() || (state.storageFailed && Object.keys(state.annot).length)){toast('请先备份当前标注并解决存储错误，再重新匹配');return;}
      state.loadToken++;state.current=null;state.currentKey=null;state.draftDirty=false;
      $('noteInput').value='';clearVolume();
      if (state.xlsx) {
        state.matches = R.computeMatches(
          Object.keys(state.imageTree), Object.keys(state.roiTree), state.xlsx, colNameMap()
        );
      } else {
        // 未加载 xlsx：按文件夹名合并 Image 与 ROI，立刻给出可浏览的患者列表（患病侧/标签暂不可用）
        const keys = new Set([...Object.keys(state.imageTree), ...Object.keys(state.roiTree)]);
        const matched = [];
        for (const k of keys) {
          matched.push({
            row: { name: '', id: '', check: k, her2: '', report: '', diag: '' },
            imageFolders: state.imageTree[k] ? [k] : [],
            roiFolders: state.roiTree[k] ? [k] : []
          });
        }
        state.matches = { matched, unmatchedImage: [], unmatchedRoi: [], conflicts: [], totalRows: 0 };
      }
      computeSignature();
      loadPersistedAnnot();
      buildPatients();renderClinicalReports();
      renderPatientList();
      const n = state.matches.matched.length;
      if (state.xlsx) {
        toast('匹配完成：配对 ' + n + '，未匹配(Image ' + state.matches.unmatchedImage.length + '/ROI ' + state.matches.unmatchedRoi.length + ')');
      } else {
        toast('已列出 '+n+' 个检查号；请选择病例审核各掩码');
      }
    }

    function buildPatients() {
      const rows=new Map();
      for(const m of state.matches.matched)for(const f of [...m.imageFolders,...m.roiFolders])rows.set(f,m.row);
      const folders=[...new Set([...Object.keys(state.imageTree),...Object.keys(state.roiTree)])].sort();
      state.patients=folders.map(folder=>{
        const row=rows.get(folder)||null;
        return {key:'case:'+folder,folder,name:state.xlsx&&row?row.name:'',id:state.xlsx&&row?row.id:'',check:row&&row.check?row.check:folder,row,
          imageFolders:state.imageTree[folder]?[folder]:[],roiFolders:state.roiTree[folder]?[folder]:[],
          clinicalSource:state.xlsx,clinicalColumns:{...state.colMap},hasImage:!!state.imageTree[folder],hasRoi:!!state.roiTree[folder],matched:!state.xlsx || !!row};
      });
    }

    // ---------------- 患者列表 ----------------
    let filterF = 'all', searchQ = '';
    function filteredPatients() {
      return state.patients.filter(p=>{
        const summary=caseSummary(p),status=summary.status;
        if(['ok','bad'].includes(filterF) && status!==filterF)return false;
        if(filterF==='todo' && !summary.counts.uncertain)return false;
        if(filterF==='unreviewed' && summary.remaining===0 && summary.total>0)return false;
        if(filterF==='pending' && !summary.counts.pending && !summary.counts.stale && !(state.annot[p.key]&&state.annot[p.key].legacyPatientReview))return false;
        if(filterF==='unmatched' && p.matched)return false;
        return !searchQ || (p.name+' '+p.id+' '+p.check+' '+(p.folder||'')).toLowerCase().includes(searchQ.toLowerCase());
      });
    }
    // 快捷键导航：在当前筛选结果内移动
    function gotoAdjacentPatient(dir) {
      const rows = filteredPatients(); if (!rows.length) return;
      const i = rows.findIndex((p) => p.key === state.currentKey);
      const next = rows[i<0?(dir>0?0:rows.length-1):Math.max(0,Math.min(rows.length-1,i+dir))];
      if (next && next.key !== state.currentKey) selectPatient(next);
    }
    function gotoNextUnannotated() { goNextMask(true); }
    function renderPatientList() {
      const box=$('patientList'),rows=filteredPatients();box.innerHTML='';
      for(const p of rows){
        const div=document.createElement('div'),summary=caseSummary(p),c=state.annot[p.key];
        div.className='pitem'+(state.currentKey===p.key?' active':'');
        const badge='<span class="review-badge '+summary.status+'">'+escapeHtml(A.LABELS[summary.status])+'</span>';
        div.innerHTML='<div class="pname">'+escapeHtml(p.check||p.folder||p.name)+badge+'</div><div class="pmeta">'+summary.done+'/'+summary.total+' 个审核项已审核'+(expectedFileReviews(p).some(e=>!Object.hasOwn(state.labelCatalog,e.maskId))?' · 标签待识别':'')+(p.name?' · '+escapeHtml(p.name):'')+(c&&c.legacyPatientReview?' · 有旧版参考':'')+'</div>';
        div.onclick=()=>selectPatient(p);box.appendChild(div);
      }
      if(!rows.length)box.textContent='无匹配病例';updateStat();
    }
    function updateStat() {
      let total=0,done=0,bad=0,uncertain=0,passed=0;
      for(const p of state.patients){const c=caseSummary(p);total+=c.total;done+=c.done;bad+=c.counts.bad;uncertain+=c.counts.uncertain;if(c.status==='ok')passed++;}
      const unknown=state.patients.reduce((n,p)=>n+expectedFileReviews(p).filter(e=>!Object.hasOwn(state.labelCatalog,e.maskId)).length,0);
      $('statBox').textContent=state.patients.length+' 例 ｜ 已审核 '+done+'/'+total+' 个审核项 ｜ 需修改 '+bad+' ｜ 不确定 '+uncertain+' ｜ 全部通过 '+passed+' 例'+(unknown?' ｜ '+unknown+' 个文件标签待识别':'');
      if(state.current){const c=caseSummary(state.current);$('reviewProgress').textContent='本例 '+c.done+'/'+c.total+' 个审核项已审核'+(c.counts.pending+c.counts.stale?' ｜ '+(c.counts.pending+c.counts.stale)+' 个历史待核验':'');}
      else $('reviewProgress').textContent='请选择检查号';
    }
    function escapeHtml(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

    // ---------------- 选择患者 / 载入序列 ----------------
    async function selectPatient(p) {
      if(state.importing) return;
      commitDraft();
      state.loadToken++;
      state.current=p;state.currentKey=p.key;state.selectedMaskId=null;state.draft=null;
      state.imgMap=p.imageFolders[0]?state.imageTree[p.imageFolders[0]]:null;
      state.roiMap=p.roiFolders[0]?state.roiTree[p.roiFolders[0]]:null;
      clearVolume();
      updateInfoPanel(p);loadAnnotToUI(p.key);renderPatientList();
      const names=state.imgMap?Object.keys(state.imgMap).map(stripExt).sort():[];
      fillSelect($('seqSelect'),names);
      if(names.length) await loadSequence(names[0]);
      else {$('loadState').textContent='本病例没有影像，不能判定通过';renderReviewForm();}
    }

