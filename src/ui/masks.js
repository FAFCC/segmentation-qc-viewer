    function findFile(map, seqName) {
      if (!map) return null;
      for (const k of Object.keys(map)) if (stripExt(k) === seqName) return map[k];   // 精确优先
      const prefixHits = Object.keys(map).filter((k) => stripExt(k).startsWith(seqName));
      if (prefixHits.length === 1) return map[prefixHits[0]];                         // 前缀兜底：唯一命中才用（避免"卵巢"误中"卵巢癌"）
      if (prefixHits.length > 1) console.warn('findFile 前缀命中多个，放弃兜底：', prefixHits);
      return null;
    }

    // ---------------- 多掩码模型 ----------------
    // 从 roiMap 构建掩码列表：显示名剥离患者编号前缀（<放射编号>_rectum → rectum），
    // 颜色按器官词表（识别不到走调色板循环），默认可见性：单序列患者全显示；多序列时按「绑定序列」判断
    function buildMasks(seqName, seqCount) {
      state.masks = []; state.maskOff = {};state.selectedLabel=null;state.labelPage=0;
      const ro = state.roiMap || {};
      const patientKey = state.current && state.current.roiFolders[0] || ''; 
      const entries = Object.keys(ro).map((fname) => {
        const dispName = R.stripPatientPrefix(fname, patientKey);
        return { fname, dispName };
      });
      // 排序：词表顺序优先，未识别排最后
      entries.sort((a, b) => (R.organOrder(a.dispName) - R.organOrder(b.dispName)) || a.dispName.localeCompare(b.dispName));
      let paletteIdx = 0;
      for (const { fname, dispName } of entries) {
        const info = R.maskInfo(dispName);
        const color = info ? info.color : R.paletteColor(paletteIdx++);
        state.masks.push({
          id: state.current.roiFolders[0]+'/'+fname, name: dispName, fileName: fname, entry: ro[fname],
          vol: null, color: color.slice(), alpha: state.roiAlpha, _follow: true, error: '',
          applicable: R.maskMatchesSeq(dispName, seqName, seqCount),
          visible: R.maskMatchesSeq(dispName, seqName, seqCount),
          seriesBound: !!R.maskSeriesTokens(fname) && R.isSeriesToken(R.maskSeriesTokens(fname)),
          dimsOk: null, fgCount: null
        });
      }
      state.selectedMaskId=state.masks.find(m=>m.applicable)?.id || state.masks[0]?.id || null;
      renderMaskPanel();renderReviewForm();
    }

    // 按需加载单个掩码卷（不做 min/max 全卷扫描，掩码只需要非零判定）；带 dims 校验与前景统计
    async function ensureMaskVol(m, context) {
      if(m.vol) return m.vol;
      const snap=context || {token:state.loadToken, image:state.currentVol, folder:state.current.roiFolders[0]};
      m.loading=true;
      try {
        const vol=await resolveVol(m.entry,'roi/'+snap.folder+'/'+m.fileName,{noMinMax:true,token:snap.token});
        if(snap.token!==state.loadToken) return null;
        m.vol=vol;
        const check=R.compareGeometry(snap.image,vol);
        m.dimsOk=check.ok;m.error=check.reason;m.pendingUnits=!!check.requiresUnitConfirmation;m.warning=check.warning||'';
        if(check.ok || m.pendingUnits) {
          let n=0,invalid=0,nonInteger=0,maxLabel=0;const d=vol.data,labels=new Set();
          const slope=Number.isFinite(vol.sclSlope)&&vol.sclSlope!==0?vol.sclSlope:1;
          const inter=Number.isFinite(vol.sclSlope)&&vol.sclSlope!==0?vol.sclInter:0;
          for(let i=0;i<d.length;i++) {
            const value=d[i]*slope+inter;
            if(!Number.isFinite(value)){invalid++;continue;}
            if(value<0 || !Number.isSafeInteger(value)) nonInteger++;
            if(R.isForeground(value)) {n++;maxLabel=Math.max(maxLabel,value);labels.add(value);}
          }
          m.fgCount=n;m.labels=[...labels].sort((a,b)=>a-b);m.hiddenLabels=new Set();m.labelRevision=0;
          if(invalid || nonInteger) {m.labels=[];m.dimsOk=false;m.pendingUnits=false;m.error='含非有限值/负值/非整数：本版仅叠加离散非负标签，不支持概率图';}
          else {
            // Exact discrete label values fit into smaller arrays; source bytes are never changed.
            const Ctor=maxLabel<=255?Uint8Array:maxLabel<=65535?Uint16Array:null;
            if(Ctor && (d.BYTES_PER_ELEMENT>Ctor.BYTES_PER_ELEMENT || slope!==1 || inter!==0))vol.data=Ctor.from(d,v=>Math.round(v*slope+inter));
            else if(slope!==1 || inter!==0)vol.data=Float32Array.from(d,v=>v*slope+inter);
            vol.sourceScaling=vol.sourceScaling || [vol.sclSlope,vol.sclInter];
            vol.sclSlope=1;vol.sclInter=0; // Cached data now contains physical labels; never scale it again.
          }
        }
        if(m.labels?.length===1&&labelInfo(m,m.labels[0]).color)m.color=labelColor(m,m.labels[0]).slice();
        if(m.labels && !invalidMaskLabels(m))state.labelCatalog[m.id]=m.labels.slice();else delete state.labelCatalog[m.id];
        if(!m.dimsOk)m.visible=false;
        return m.vol;
      }catch(e){
        if(snap.token!==state.loadToken)return null;
        m.vol=null;m.dimsOk=false;m.visible=false;m.error='解析失败：'+e.message;
        return null;
      }finally{
        m.loading=false;
        if(snap.token===state.loadToken){renderMaskPanel();refreshReviewReadiness();}
      }
    }

    function confirmMaskUnits() {
      if(!state.currentVol || state.loadingSequence)return;
      for(const m of state.masks.filter(m=>m.pendingUnits)){
        const check=R.compareGeometry(state.currentVol,m.vol,0.01,true);
        if(check.ok){m.pendingUnits=false;m.unitAssumed=true;m.dimsOk=true;m.error='';m.visible=m.applicable!==false;m.warning=[check.warning,'未声明单位：经确认沿用当前影像单位'].filter(Boolean).join('；');}
      }
      renderMaskPanel();renderAll();refreshReviewReadiness();verifyCurrentReview();
    }
    function refreshReviewReadiness() {
      const applicable=state.masks.filter(m=>m.applicable!==false);
      const masksOk=applicable.length>0 && applicable.every(m=>m.vol && m.dimsOk===true && !m.loading);
      setReviewReady(!state.loadingSequence && !state.archiveCorrupt && !!state.currentVol && !state.currentVol.geometryError && masksOk);
      if(state.currentVol && !state.loadingSequence) {
        const failures=applicable.filter(m=>m.error && !m.pendingUnits),pending=applicable.filter(m=>m.pendingUnits);
        $('loadState').textContent=state.current.name+' ｜ '+(failures.length?failures.length+' 个掩码无法叠加，请查看面板':pending.length?pending.length+' 个掩码待确认单位':!applicable.length?'缺少对应掩码，不能判定':'影像与 '+applicable.length+' 个掩码已载入')+
          ' ｜ 当前数组约 '+Math.round((state.currentVol.data.byteLength+state.masks.reduce((n,m)=>n+(m.vol?m.vol.data.byteLength:0),0))/1048576)+' MiB';
      }
    }
    function maskColorOf(m) {return m.labels?.length>1?'linear-gradient(90deg,'+m.labels.slice(0,3).map(v=>'rgb('+labelColor(m,v).join(',')+')').join(',')+')':'rgb('+m.color.join(',')+')';}
    function toggleMask(id) {
      const m=state.masks.find(x=>x.id===id);if(!m || m.applicable===false || m.loading || m.error)return;
      m.visible=!m.visible;
      if(m.visible && !m.vol) ensureMaskVol(m).then(()=>renderAll());
      else renderAll();
      renderMaskPanel();
    }
    async function setAllMasks(visible) {
      const token=state.loadToken;
      const pending=[];
      for(const m of state.masks){if(visible){m.hiddenLabels=new Set();m.labelRevision=(m.labelRevision||0)+1;}m.visible=visible && m.applicable!==false && !m.error;if(m.visible && !m.vol)pending.push(ensureMaskVol(m));}
      renderMaskPanel();await Promise.all(pending);
      if(token===state.loadToken){renderAll();renderMaskPanel();}
    }
    function cycleMaskColor(id) {
      const m=state.masks.find(x=>x.id===id);if(!m)return;
      if(m.labels?.length>1){toast('多标签按标签编号稳定配色，请在下方选择标签');return;}
      const idx=R.MASK_PALETTE.findIndex(c=>c.join()===m.color.join());
      m.color=R.paletteColor(idx+1).slice();m._layerCache={};renderAll();renderMaskPanel();
    }

    // 右侧掩码面板：名称 / 颜色（点色块换色）/ 显隐 / 维度徽标 / 前景体素数
    function renderMaskPanel() {
      const list=$('maskList');$('maskPanel').querySelector('h4').textContent='掩码审核（'+state.masks.length+'）';list.innerHTML='';
      $('btnConfirmUnits').hidden=!state.masks.some(m=>m.pendingUnits);$('btnConfirmUnits').disabled=!!state.loadingSequence;
      if(!state.masks.length){list.textContent='当前没有可审核掩码';renderLabelPanel();return;}
      for(const m of state.masks){
        const status=m.labels?.length>1?A.summarize(m.labels.map(v=>A.reviewKey(state.currentSequence,m.id,v)),state.annot[state.currentKey]?.masks||{},state.verifiedMasks[state.currentKey]||{}).status:maskStatus(state.currentKey,state.currentSequence,m.id),div=document.createElement('div');
        div.className='mask-item'+(m.id===state.selectedMaskId?' selected':'');
        div.innerHTML='<div class="mask-heading"><input type="checkbox" aria-label="显示掩码" '+(m.visible?'checked':'')+((m.applicable===false||m.error||m.loading)?' disabled':'')+'><span class="mcolor" title="点击换色" style="background:'+maskColorOf(m)+'"></span><button class="mask-select" title="'+escapeHtml(m.entry.path||m.fileName)+'">'+escapeHtml(m.name)+'</button><span class="review-badge '+status+'">'+escapeHtml(A.LABELS[status])+'</span></div>'+
          (m.labels?.length>1?'<div class="mask-details">'+m.labels.length+' 个标签 · 点击文件名选择审核标签</div>':'')+
          (m.error?'<div class="load-error">'+escapeHtml(m.error)+'</div>':m.loading?'<div>加载中…</div>':'')+
          (m.applicable===false?'<div class="mask-details">不属于当前序列</div>':'')+
          '<details class="mask-details"><summary>显示设置与加载详情'+(m.warning?' · 有提示':'')+'</summary><div class="mask-settings">透明度 <input type="range" min="0" max="0.9" step="0.05" value="'+m.alpha+'" aria-label="掩码透明度"></div>'+
          '<div>'+escapeHtml(m.vol?m.vol.dims.join('×')+' ｜ '+m.fgCount+' vox'+(m.fgCount===0?'（空掩码，请人工确认）':''):'尚未加载')+'</div>'+
          (m.labels&&m.labels.length===1?'<label>标签 <select class="mlabel" aria-label="标签值"><option value="">全部非零前景</option>'+m.labels.map(v=>'<option value="'+v+'" '+(m.labelFilter===v?'selected':'')+'>'+v+'</option>').join('')+'</select></label>':'')+
          (m.warning?'<div class="load-warning">'+escapeHtml(m.warning)+'</div>':'')+'</details>';
        div.querySelector('input[type="checkbox"]').onchange=()=>toggleMask(m.id);
        div.querySelector('.mask-select').onclick=()=>selectMask(m.id);
        div.querySelector('.mcolor').onclick=()=>cycleMaskColor(m.id);
        div.querySelector('input[type="range"]').oninput=e=>{m.alpha=+e.target.value;m._follow=false;renderAll();};
        if(m.labels&&m.labels.length===1)div.querySelector('.mlabel').onchange=e=>{m.labelFilter=e.target.value===''?null:+e.target.value;m._layerCache={};renderAll();};
        list.appendChild(div);
      }
      renderLabelPanel();
    }

    // LRU 缓存按卷和字节预算淘汰；当前画面另外持有必需的卷，不能承诺固定总内存。
    function lruTouch(key) {
      state.lruOrder=state.lruOrder.filter(k=>k!==key);state.lruOrder.push(key);
      let bytes=Object.values(state.volCache).reduce((n,v)=>n+v.data.byteLength,0);
      while(state.lruOrder.length>state.lruMax || (bytes>state.cacheBudget && state.lruOrder.length)) {
        const evict=state.lruOrder.shift(),v=state.volCache[evict];
        if(v){bytes-=v.data.byteLength;delete state.volCache[evict];}
      }
    }
    // 统一按需读取 + 解析：命中缓存直接返回；否则按需读字节→解析→登记 LRU
    // opts.noMinMax：掩码不需要灰度归一化（省一次全卷遍历）
    async function resolveVol(entry, cacheKey, opts) {
      const token=opts && opts.token!=null?opts.token:state.loadToken;
      if(state.volCache[cacheKey]){const v=state.volCache[cacheKey];lruTouch(cacheKey);return v;}
      const ab=await getEntryBytes(entry);
      if(token!==state.loadToken)throw Error('已取消旧病例加载');
      if(!globalThis.crypto || !crypto.subtle)throw Error('浏览器不支持内容摘要，请使用现代 Chrome/Edge 并直接打开 HTML');
      const digest=await crypto.subtle.digest('SHA-256',ab);
      if(token!==state.loadToken)throw Error('已取消旧病例加载');
      const hash=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
      const vol=await R.parseNii(ab);vol.contentHash=hash;
      if(token!==state.loadToken)throw Error('已取消旧病例加载');
      if(!(opts && opts.noMinMax))ensureMinMax(vol);
      state.volCache[cacheKey]=vol;lruTouch(cacheKey);return vol;
    }

    async function loadSequence(seqName) {
      if(!state.current)return;
      commitDraft();
      state.draft=null;state.draftDirty=false;state.selectedMaskId=null;
      const token=++state.loadToken;
      const patient=state.current, imgMap=state.imgMap;
      const entry=findFile(imgMap,seqName);
      clearVolume();state.loadingSequence=true;state.currentSequence=seqName;$('noteInput').disabled=true;
      $('loadState').textContent='正在加载 '+patient.name+' / '+seqName+' …';
      if(!entry){state.loadingSequence=false;$('loadState').textContent='未找到序列文件';return;}
      try {
        const vol=await resolveVol(entry,'image/'+patient.imageFolders[0]+'/'+entry.name,{token});
        if(token!==state.loadToken)return;
        state.currentVol=vol;resetWindow(false);buildMasks(seqName,Object.keys(imgMap).length);
        // Sequential masks cap decompression peaks; all masks are validated even if hidden for this sequence.
        for(const m of state.masks.filter(m=>m.applicable)){
          await ensureMaskVol(m,{token,image:vol,folder:patient.roiFolders[0]});
          if(token!==state.loadToken)return;
        }
        state.loadingSequence=false;const chosen=selectedMask();state.selectedLabel=chosen?.labels?.length>1?chosen.labels[0]:null;renderMaskPanel();initViews();renderAll();refreshReviewReadiness();verifyCurrentReview();if(!state.archiveCorrupt)persistAnnot();
        if(vol.geometryError)$('loadState').textContent='影像空间信息异常：'+vol.geometryError+'；禁止审核通过';
      }catch(e){
        if(token!==state.loadToken)return;
        state.loadingSequence=false;clearVolume();$('loadState').textContent='影像加载失败：'+e.message;
      }
    }

