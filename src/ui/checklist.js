    // ---------------- 导出 CSV ----------------
    function exportCSV() {
      commitDraft();if(!state.patients.length){toast('请先加载数据集');return;}
      const effectiveNames=effectiveLabelNames();
      const rows=[['记录类型','检查号','姓名','病人ID','病例键','序列','掩码名称','掩码文件','掩码ID','审核状态','问题类型','问题描述','建议修改','问题位置JSON','标注时间','内容摘要','历史状态','schemaVersion','旧版病例级JSON','标签值','标签名称','文件标签集合JSON','标签名称映射JSON']];
      for(const p of state.patients){
        const c=state.annot[p.key]||{masks:{}},expected=expectedReviews(p),known=new Set(expected.map(e=>e.key));
        const entries=expected.concat(Object.entries(c.masks||{}).filter(([k])=>!known.has(k)).map(([key,r])=>({key,maskId:r.maskId,maskName:r.maskName,maskFile:r.maskFile,sequence:r.sequence,labelValue:r.labelValue,labelName:r.labelName,orphan:true})));
        for(const e of entries){const r=c.masks[e.key],status=e.orphan?'pending':maskStatus(p.key,e.sequence,e.maskId,e.labelValue);rows.push([e.orphan&&e.labelValue==null?'旧版文件级':e.labelValue!=null?'标签审核':'掩码审核',p.check,p.name,p.id,p.key,e.sequence,e.maskName,e.maskFile,e.maskId,A.LABELS[status],r?r.issues.map(id=>issueLabel(id,r)).join('；'):'',r?.note||'',r?.request||'',JSON.stringify(r?.locations||[]),r?.ts||'',r?.assets||'',r?.status||'',4,'',e.labelValue??'',r?.labelName||e.labelName||'',Object.hasOwn(state.labelCatalog,e.maskId)?JSON.stringify(state.labelCatalog[e.maskId]):'',JSON.stringify(effectiveNames[e.maskName]||{})]);}
        if(c.legacyPatientReview)rows.push(['旧版病例级',p.check,p.name,p.id,p.key,'','','','','历史参考','','','','','','','',4,JSON.stringify(c.legacyPatientReview)]);
      }
      for(const [rowIndex,row] of rows.slice(1).entries()){
        const p=state.patients.find(p=>p.key===row[4]),value=row[19]===''?null:row[19],key=A.reviewKey(row[5],row[8],value),r=state.annot[p?.key]?.masks?.[key];
        while(row.length<23)row.push('');row.push(JSON.stringify(r?.issues||[]),JSON.stringify(r?.issueLabels||{}),rowIndex===0?JSON.stringify(config):'');
      }
      rows[0].push('问题类型ID_JSON','问题类型名称JSON','项目配置JSON');
      const headers=rows[0],timeIndex=headers.indexOf('标注时间'),locationIndex=headers.indexOf('问题位置JSON'),assetIndex=headers.indexOf('内容摘要');
      headers[timeIndex]='标注时间戳';headers[assetIndex]='原始内容摘要';headers[headers.indexOf('schemaVersion')]='记录格式版本';
      for(let i=1;i<rows.length;i++){
        const row=rows[i],ts=Number(row[timeIndex]);
        const date=ts?new Date(ts):null;
        const readable=date?new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}).format(date):'未标注';
        const locations=JSON.parse(row[locationIndex]||'[]');
        const position=locations.length?locations.map(x=>({axial:'横断面',coronal:'冠状面',sagittal:'矢状面'}[x.plane])+'第'+(x.sliceIndex+1)+'层（原始'+['i','j','k'][x.sourceAxis]+'轴）').join('；'):'未记录问题层';
        const description=!row[assetIndex]?'尚未建立有效文件核验记录':row[9]==='历史待核验'?'历史记录，需加载对应文件核验':row[9]==='文件变化需复核'?'文件与审核时不同，需重新复核':'已记录审核时的影像与掩码指纹，用于恢复时检查文件是否变化';
        row.splice(13,0,readable,position,description);
      }
      headers.splice(13,0,'标注时间（北京时间）','问题位置','文件核验说明');
      const csv='\ufeff'+rows.map(row=>row.map(x=>'"'+String(x??'').replace(/"/g,'""')+'"').join(',')).join('\r\n');
      downloadText(csv,'text/csv;charset=utf-8','掩码审核清单_'+Date.now()+'.csv');toast('已导出逐掩码审核清单');
    }

    // ---------------- 导入检查清单 CSV（回显历史检查结果/备注） ----------------
    // 解析 CSV：兼容 BOM、逗号分隔、双引号包裹与转义、换行字段
    function parseCsv(text) {
      const rows = [];
      let row = [], field = '', inQ = false;
      for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (inQ) {
          if (c === '"') {
            if (text[i + 1] === '"') { field += '"'; i++; }
            else inQ = false;
          } else field += c;
        } else {
          if (c === '"') inQ = true;
          else if (c === ',') { row.push(field); field = ''; }
          else if (c === '\n' || c === '\r') {
            if (c === '\r' && text[i + 1] === '\n') i++;
            row.push(field); field = '';
            if (row.some((x) => x !== '')) rows.push(row);
            row = [];
          } else field += c;
        }
      }
      if (field !== '' || row.length) { row.push(field); if (row.some((x) => x !== '')) rows.push(row); }
      return rows;
    }
    // 用 CSV 表头推断列索引（容错：表头名可能略有差异）
    function inferCsvCols(header) {
      const norm = (h) => String(h == null ? '' : h).replace(/^\ufeff/, '').trim();
      const idx = (cands) => { for (const c of cands) { const i = header.findIndex((h) => norm(h) === c); if (i >= 0) return i; } return -1; };
      return {
        name: idx(['姓名']), id: idx(['病人ID', '病人ID', 'ID']), check: idx(['检查号']),
        status: idx(['状态']), note: idx(['备注']), caseKey:idx(['病例键']), assets:idx(['内容摘要']), historical:idx(['历史状态']), ts:idx(['标注时间']), imageFolder:idx(['Image目录'])
      };
    }
    function statusToCode(s) {
      const t = String(s == null ? '' : s).trim();
      if (t === '正确') return 'ok';
      if (t === '有误') return 'bad';
      if (t === '待定') return 'todo';
      return ''; // 空或未知
    }
    // 按「姓名|病人ID」构造患者 key（与 buildPatients 一致）
    function patientKeyOf(name, id) { return (name || '') + '|' + (id || ''); }
    // 把解析到的行数据（可能来自 CSV 或 xlsx）统一成 [header, ...dataRows] 并回填标注
    async function applyChecklistRows(rows) {
      if(state.importing || !rows.length)return;if(!commitDraft()){toast('导入失败：当前草稿保存失败，请先导出备份');return;}
      const headers=rows[0].map(x=>String(x||'').replace(/^\ufeff/,'').trim()),at=name=>headers.indexOf(name),modern=at('掩码ID')>=0,staged={},catalogs={},names={};let skipped=0;
      try{
        for(const [rowIndex,row] of rows.slice(1).entries()){
          const cell=name=>at(name)>=0?String(row[at(name)]??''):'';
          const exact=cell('病例键'),name=cell('姓名'),check=cell('检查号'),id=cell('病人ID'),folders=cell('Image目录').split(';').filter(Boolean);
          const matches=state.patients.filter(p=>exact?p.key===exact:folders.length?folders.includes(p.folder):check?p.check===check:(p.name===name||p.folder===name)&&(!id||p.id===id));
          if(matches.length!==1){skipped++;continue;}const p=matches[0],c=staged[p.key]||(staged[p.key]={masks:{}});
          if(modern){
            if(cell('记录类型')==='旧版病例级'){c.legacyPatientReview=JSON.parse(cell('旧版病例级JSON'));continue;}
            const sequence=cell('序列'),maskId=cell('掩码ID'),value=cell('标签值')===''?null:Number(cell('标签值')),key=A.reviewKey(sequence,maskId,value),base=expectedFileReviews(p).find(e=>e.sequence===sequence&&e.maskId===maskId);
            if(value!=null&&!L.positive(value))throw Error('无效标签值');
            const e=base?{...base,key,...(value!=null?{labelValue:value,labelName:cell('标签名称')||'标签 '+value}:{})}:null;
            if(e&&cell('文件标签集合JSON'))catalogs[maskId]=L.catalog({[maskId]:JSON.parse(cell('文件标签集合JSON'))})[maskId];
            if(e&&cell('标签名称映射JSON')&&Object.keys(JSON.parse(cell('标签名称映射JSON'))).length)names[base.maskName]=L.parseNames(cell('标签名称映射JSON'));
            if(!e){skipped++;continue;}
            let status=cell('历史状态');if(!status){status=Object.keys(A.LABELS).find(k=>A.LABELS[k]===cell('审核状态'));if(!A.STATUSES.includes(status)||status==='unreviewed'){skipped++;continue;}}
            const record={status,issues:cell('问题类型ID_JSON')?JSON.parse(cell('问题类型ID_JSON')):cell('问题类型')?cell('问题类型').split(';'):[],note:cell('问题描述'),request:cell('建议修改'),locations:JSON.parse(cell('问题位置JSON')||'[]'),ts:Number(cell('标注时间戳')||cell('标注时间'))||0,assets:cell('原始内容摘要')||cell('内容摘要')||null,...e};delete record.key;
            const version=Number(cell('记录格式版本')||cell('schemaVersion')||3);
            if(![3,4].includes(version))throw Error('不支持的CSV记录版本');
            if(cell('项目配置JSON'))C.validate(JSON.parse(cell('项目配置JSON')));
            record.issueLabels=cell('问题类型名称JSON')?JSON.parse(cell('问题类型名称JSON')):Object.fromEntries(record.issues.map(id=>[id,id]));
            A.validateReview(record);if(c.masks[key])throw Error('CSV重复掩码记录');c.masks[key]=record;
          }else{
            const status=statusToCode(cell('状态')) || (['ok','bad','todo'].includes(cell('历史状态'))?cell('历史状态'):''),note=cell('备注');
            if(!status&&!note){skipped++;continue;}
            const legacy={status:status||'todo',note,ts:Number(cell('标注时间戳')||cell('标注时间'))||0,assets:cell('原始内容摘要')||cell('内容摘要')||null};
            if(c.legacyPatientReview && JSON.stringify(c.legacyPatientReview)!==JSON.stringify(legacy))throw Error('CSV旧版病例记录冲突');c.legacyPatientReview=legacy;
          }
        }
        for(const key of Object.keys(staged))if(!Object.keys(staged[key].masks).length && !staged[key].legacyPatientReview)delete staged[key];
        const merged=A.mergeAnnotations(state.annot,staged);applyImportedFeedback(merged,catalogs,names,{recoverCorrupt:true});toast('已导入审核反馈，跳过 '+skipped+' 行；旧版反馈仅作参考');
      }catch(e){$('saveState').textContent='导入取消：'+e.message+'；当前反馈未覆盖';toast('导入失败：'+e.message);}
    }
    async function importCsv(file) {
      try {
        // 嗅探文件头：PK 魔数 = zip/xlsx（对方常把 xlsx 存成 .csv 扩展名），走 xlsx 解析；否则按文本 CSV 解析
        const head = new Uint8Array(await file.slice(0, 2).arrayBuffer());
        let rows;
        if (head[0] === 0x50 && head[1] === 0x4b) {
          const ab = await file.arrayBuffer();
          const x = await R.parseXlsx(ab);
          // 拼成与 CSV 一致的 [表头, ...数据行] 结构（matrix[0]=表头，其余为数据行）
          rows = [x.headers || [], ...(x.dataRows || [])];
          if (rows.length <= 1) { toast('xlsx 清单为空或无法解析'); return; }
        } else {
          const text = await file.text();
          rows = parseCsv(text);
          if (!rows.length) { toast('清单为空或无法解析'); return; }
        }
        await applyChecklistRows(rows);
      } catch (e) { toast('清单导入失败：' + e.message); console.error(e); }
    }

    // ---------------- 匹配报告 ----------------
