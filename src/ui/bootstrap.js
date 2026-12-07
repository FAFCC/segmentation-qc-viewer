    function init() {
      loadProjectConfig();bindConfigUI();computeSignature(); loadPersistedAnnot();
      for (const plane of ['axial', 'coronal', 'sagittal']) bindCanvas(plane);

      // 目录选择：优先 File System Access API（按需读取、按需读取，实际容量受当前病例与浏览器内存限制。
      async function pickDir(mode, useHandle) {
        if (useHandle && hasFsAccess()) {
          try {
            const dh = await window.showDirectoryPicker({ mode: 'read' });
            await ingestHandle(dh, mode);
            return;
          } catch (err) {
            if (err && err.name === 'AbortError') return; // 用户取消
            toast('目录句柄获取失败，回退到传统目录选择：' + err.message);
          }
        }
        // 回退：触发隐藏的 <input webkitdirectory>
        const inputId = mode === 'root' ? 'fileRoot' : (mode === 'image' ? 'fileImage' : 'fileRoi');
        $(inputId).click();
      }
      $('btnLoadRoot').onclick = () => pickDir('root', true);
      $('btnLoadImage').onclick = () => pickDir('image', true);
      $('btnLoadRoi').onclick = () => pickDir('roi', true);
      $('btnLoadXlsx').onclick = () => $('fileXlsx').click();
      $('fileRoot').onchange = (e) => { ingest(e.target.files, 'root');e.target.value=''; };
      $('fileImage').onchange = (e) => { ingest(e.target.files, 'image');e.target.value=''; };
      $('fileRoi').onchange = (e) => { ingest(e.target.files, 'roi');e.target.value=''; };
      $('fileXlsx').onchange = (e) => { if (e.target.files[0]) loadXlsx(e.target.files[0]); };
      $('btnReport').onclick = showReport;
      $('btnColMap').onclick = showColMap;
      $('btnCloseReport').onclick = () => $('reportModal').classList.add('hidden');
      $('btnCloseColMap').onclick = () => $('colMapModal').classList.add('hidden');
      $('btnSaveColMap').onclick = saveColMap;
      $('btnExport').onclick = exportCSV;
      $('btnBackup').onclick=exportBackup;
      $('btnRestore').onclick=()=>$('fileBackup').click();
      $('fileBackup').onchange=e=>{if(e.target.files[0])restoreBackup(e.target.files[0]);e.target.value='';};
      $('noteInput').oninput=markDraftDirty;$('requestInput').oninput=markDraftDirty;
      $('btnRecordLayer').onclick=recordLocation;
      $('issuePlane').onchange=e=>{state.activePlane=e.target.value;};
      $('btnSaveNext').onclick=()=>{saveAnnot();goNextMask();};
      $('btnNextCase').onclick=()=>gotoAdjacentPatient(1);
      $('btnImportCsv').onclick = () => $('fileCsv').click();
      $('fileCsv').onchange = (e) => { if (e.target.files[0]) importCsv(e.target.files[0]); };
      $('labelSearch').oninput=$('labelFilterStatus').onchange=()=>{state.labelPage=0;renderLabelPanel();};
      $('btnLabelPrev').onclick=()=>{state.labelPage--;renderLabelPanel();};$('btnLabelNext').onclick=()=>{state.labelPage++;renderLabelPanel();};
      $('btnLabelsAll').onclick=()=>setLabelVisibility('all');$('btnLabelsNone').onclick=()=>setLabelVisibility('none');$('btnLabelOnly').onclick=showOnlySelectedLabel;
      $('btnLabelNames').onclick=()=>$('fileLabelNames').click();$('fileLabelNames').onchange=e=>{if(e.target.files[0])importLabelNames(e.target.files[0]);e.target.value='';};
      $('reportHeight').oninput=e=>{$('clinicalBody').style.height=e.target.value+'px';};
      $('btnCollapseReports').onclick=()=>{const collapsed=!$('clinicalBody').hidden;$('clinicalBody').hidden=collapsed;$('btnCollapseReports').textContent=collapsed?'展开报告':'收起报告';$('btnCollapseReports').setAttribute('aria-expanded',String(!collapsed));};
      renderClinicalReports();
      $('btnLinkViews').onclick=()=>setLinkMode(!state.linkViews);
      $('btnResetView').onclick = () => { for (const p of ['axial', 'coronal', 'sagittal']) { fitView(p); drawOnly(p); } };

      $('windowWidth').oninput=e=>setWindow('width',e.target.value);
      $('windowLevel').oninput=e=>setWindow('level',e.target.value);
      $('windowWidthValue').onchange=e=>setWindow('width',e.target.value);
      $('windowLevelValue').onchange=e=>setWindow('level',e.target.value);
      $('btnResetWindow').onclick=()=>resetWindow();
      $('roiAlpha').oninput = (e) => { state.roiAlpha = +e.target.value; for (const m of state.masks) if (m.alpha == null || m._follow) m.alpha = state.roiAlpha; state.maskOff = {}; renderAll(); renderMaskPanel(); };
      $('contourMode').onchange = (e) => { state.contourMode = e.target.checked; for (const m of state.masks) m._layerCache = null; renderAll(); };

      $('btnMaskAll').onclick = () => setAllMasks(true);
      $('btnMaskNone').onclick = () => setAllMasks(false);
      $('btnConfirmUnits').onclick=confirmMaskUnits;

      $('seqSelect').onchange = (e) => loadSequence(e.target.value);

      // 快捷键：1/2/3 判定 · Enter 保存 · ↑↓ 切层 · PgUp/PgDn 翻 10 层 · ←→ 换患者 · 空格 下一个未标注
      // （输入框/文本域聚焦时让路，不劫持打字）
      window.addEventListener('keydown', (e) => {
        const tag = (e.target && e.target.tagName) || '';
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        switch (e.key) {
          case '1': setDraftStatus('ok'); break;
          case '2': setDraftStatus('bad'); break;
          case '3': setDraftStatus('uncertain'); break;
          case 'Enter': saveAnnot(); break;
          case 'ArrowUp': e.preventDefault(); stepSlices(1); break;
          case 'ArrowDown': e.preventDefault(); stepSlices(-1); break;
          case 'PageUp': e.preventDefault(); stepSlices(10); break;
          case 'PageDown': e.preventDefault(); stepSlices(-10); break;
          case 'ArrowLeft': e.preventDefault(); gotoAdjacentPatient(-1); break;
          case 'ArrowRight': e.preventDefault(); gotoAdjacentPatient(1); break;
          case ' ': e.preventDefault(); gotoNextUnannotated(); break;
        }
      });

      for (const plane of ['axial', 'coronal', 'sagittal']) {
        sliceSliders[plane].oninput = (e) => { setPlaneSlice(plane,+e.target.value); };
      }

      $('searchBox').oninput = (e) => { searchQ = e.target.value; renderPatientList(); };
      document.querySelectorAll('#filterBtns button').forEach((b) => {
        b.onclick = () => { document.querySelectorAll('#filterBtns button').forEach((x) => x.classList.remove('active')); b.classList.add('active'); filterF = b.dataset.f; renderPatientList(); };
      });
      document.querySelectorAll('#annotBox .annot-status button').forEach((b) => {
        b.onclick = () => setDraftStatus(b.dataset.s);
      });
      $('btnSaveAnnot').onclick = saveAnnot;

      window.addEventListener('beforeunload', (e) => {
        if(!commitDraft() || state.storageFailed){e.preventDefault();e.returnValue='';}
      });
      window.addEventListener('pagehide',()=>commitDraft());
      setReviewReady(false);
    }
