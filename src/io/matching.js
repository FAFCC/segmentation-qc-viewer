/* Pure module; explicit Node dependencies, shared browser API. */
(function(global){'use strict';
const node=typeof module!=='undefined'&&module.exports;
  function normalizeToken(s) {
    const t = String(s == null ? '' : s).trim();
    if (/^\d+$/.test(t)) return t.replace(/^0+(?=\d)/,'');
    return t;
  }

  function computeMatches(imageFolders, roiFolders, xlsxData, colMap) {
    const headers = xlsxData.headers || [];
    const dataRows = xlsxData.dataRows || [];
    const findIdx = (name) => {
      if(name==null||name==='')return -1;
      if (typeof name === 'number') return name;
      const i = headers.findIndex((h) => h != null && String(h).trim() === String(name).trim());
      return i;
    };
    const nameIdx = findIdx(colMap.name);
    const idIdx = findIdx(colMap.id);
    const checkIdx = findIdx(colMap.checkno);
    const her2Idx = colMap.her2 != null ? findIdx(colMap.her2) : -1;
    const reportIdx = colMap.report != null ? findIdx(colMap.report) : -1;
    const diagIdx = colMap.diag != null ? findIdx(colMap.diag) : -1;

    const rows = [];
    dataRows.forEach((r, i) => {
      const name = nameIdx >= 0 && r[nameIdx] != null ? String(r[nameIdx]).trim() : '';
      const id = idIdx >= 0 && r[idIdx] != null ? String(r[idIdx]).trim() : '';
      const check = checkIdx >= 0 && r[checkIdx] != null ? String(r[checkIdx]).trim() : '';
      if (!name && !id && !check) return;
      rows.push({
        name, id, check,
        her2: her2Idx >= 0 ? (r[her2Idx] != null ? String(r[her2Idx]).trim() : '') : '',
        report: reportIdx >= 0 ? (r[reportIdx] != null ? String(r[reportIdx]) : '') : '',
        diag: diagIdx >= 0 ? (r[diagIdx] != null ? String(r[diagIdx]) : '') : '',
        rowIndex: i
      });
    });

    function findRow(token) {
      const t = String(token == null ? '' : token).trim();
      const nt = normalizeToken(t);
      const isNum = /^\d+$/.test(t);
      const exact=rows.filter(r=>r.check && r.check===t);
      if(exact.length)return exact.length===1?exact[0]:{__conflict:true,candidates:exact};
      // With an accession column, a missing exact examination is never another exam.
      if(checkIdx>=0)return null;
      const matched = [];
      for (const r of rows) {
        let hit = false;
        if (r.name && r.name === t) hit = true;
        else if (isNum) {
          if (r.id && normalizeToken(r.id) === nt) hit = true;
          else if (r.check && normalizeToken(r.check) === nt) hit = true;
        }
        if (hit) matched.push(r);
      }
      if (matched.length === 0) return null;
      if (matched.length === 1) return matched[0];
      return { __conflict: true, candidates: matched };
    }

    const matched = [];
    const unmatchedImage = [];
    const unmatchedRoi = [];
    const conflicts = [];

    // Image 文件夹
    const imgByKey = {};
    for (const folder of imageFolders) {
      const res = findRow(folder);
      if (!res) { unmatchedImage.push({ folder }); continue; }
      if (res.__conflict) { conflicts.push({ folder, type: 'image', candidates: res.candidates }); continue; }
      const key = 'row:'+res.rowIndex;
      if (!imgByKey[key]) { imgByKey[key] = { row: res, imageFolders: [], roiFolders: [] }; matched.push(imgByKey[key]); }
      imgByKey[key].imageFolders.push(folder);
    }
    // ROI 文件夹
    const roiByKey = {};
    for (const folder of roiFolders) {
      const res = findRow(folder);
      if (!res) { unmatchedRoi.push({ folder }); continue; }
      if (res.__conflict) { conflicts.push({ folder, type: 'roi', candidates: res.candidates }); continue; }
      const key = 'row:'+res.rowIndex;
      if (imgByKey[key]) { imgByKey[key].roiFolders.push(folder); }
      else {
        if (!roiByKey[key]) { roiByKey[key] = { row: res, imageFolders: [], roiFolders: [] }; matched.push(roiByKey[key]); }
        roiByKey[key].roiFolders.push(folder);
      }
    }

    return { matched, unmatchedImage, unmatchedRoi, conflicts, totalRows: rows.length };
  }


const api={computeMatches,normalizeToken};if(node)module.exports=api;else global.ROIQC=Object.assign(global.ROIQC||{},api);
})(typeof window!=='undefined'?window:globalThis);
