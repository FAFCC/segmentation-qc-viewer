/* Pure module; explicit Node dependencies, shared browser API. */
(function(global){'use strict';
const node=typeof module!=='undefined'&&module.exports;
const {unzip}=node?require('../io/compression.js'):global.ROIQC;
  function decodeEntities(s) {
    return String(s).replace(/&(#x[0-9a-f]+|#[0-9]+|amp|lt|gt|quot|apos);/gi,(all,key)=>{
      if(key[0]==='#'){const hex=key[1].toLowerCase()==='x',n=parseInt(key.slice(hex?2:1),hex?16:10);return n>=0&&n<=0x10ffff?String.fromCodePoint(n):all;}
      return ({amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"})[key]||all;
    });
  }
  function unprefixXml(xml) { return xml.replace(/<(\/?)[A-Za-z_][\w.-]*:/g,'<$1'); }

  function parseSharedStrings(xml) {
    xml=unprefixXml(xml);
    const arr = [];
    const siRe = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
    let m;
    while ((m = siRe.exec(xml))) {
      const inner = m[1];
      let text = '';
      const tRe = /<t[^>]*>([\s\S]*?)<\/t>/g;
      let tm;
      while ((tm = tRe.exec(inner))) text += tm[1];
      arr.push(decodeEntities(text));
    }
    return arr;
  }

  function colToIndex(col) {
    let n = 0;
    for (const ch of col) n = n * 26 + (ch.charCodeAt(0) - 64);
    return n - 1;
  }

  function parseSheet(xml, shared) {
    xml=unprefixXml(xml);
    const rows = [];
    const rowRe = /<row\b[^>]*>([\s\S]*?)<\/row>/g;
    let rm;
    while ((rm = rowRe.exec(xml))) {
      const rowInner = rm[1];
      const cells = {};
      const cRe = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
      let cm;
      while ((cm = cRe.exec(rowInner))) {
        const attrs = cm[1] || '';
        const content = cm[2] || '';
        const rM = /r="([A-Z]+)(\d+)"/.exec(attrs);
        if (!rM) continue;
        const col = colToIndex(rM[1]);
        const tM = /t="([^"]+)"/.exec(attrs);
        const t = tM ? tM[1] : 'n';
        let value = null;
        if (t === 's') {
          const vM = /<v>([\s\S]*?)<\/v>/.exec(content);
          if (vM) {
            const idx = parseInt(vM[1], 10);
            value = shared[idx] !== undefined ? shared[idx] : '';
          }
        } else if (t === 'inlineStr') {
          value=[...content.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map(m=>decodeEntities(m[1])).join('');
        } else {
          const vM = /<v>([\s\S]*?)<\/v>/.exec(content);
          value = vM ? decodeEntities(vM[1]) : '';
        }
        cells[col] = value;
      }
      const maxCol = Object.keys(cells).reduce((a, b) => Math.max(a, +b), -1);
      const rowArr = new Array(maxCol + 1);
      for (const k in cells) rowArr[+k] = cells[k];
      rows.push(rowArr);
    }
    return rows;
  }

  async function parseXlsx(arrayBuffer) {
    const files = await unzip(arrayBuffer);
    let shared = [];
    const ssKey = Object.keys(files).find((k) => /sharedStrings\.xml$/i.test(k));
    if (ssKey) shared = parseSharedStrings(new TextDecoder().decode(files[ssKey]));
    const sheetKeys = Object.keys(files)
      .filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(k))
      .sort((a, b) => {
        const na = +a.match(/sheet(\d+)/i)[1];
        const nb = +b.match(/sheet(\d+)/i)[1];
        return na - nb;
      });
    let sheetKey = sheetKeys.find((k) => /sheet1\.xml$/i.test(k)) || sheetKeys[0];
    if (!sheetKey) throw new Error('xlsx 中未找到工作表');
    const sheetXml = new TextDecoder().decode(files[sheetKey]);
    const matrix = parseSheet(sheetXml, shared);
    const headers = matrix[0] || [];
    const dataRows = matrix.slice(1).filter((r) => r && r.some((c) => c !== undefined && String(c).trim() !== ''));
    return { headers, dataRows, matrix };
  }

  // ============================ NIfTI 解析 ================================

const api={parseXlsx,parseSharedStrings,parseSheet};if(node)module.exports=api;else global.ROIQC=Object.assign(global.ROIQC||{},api);
})(typeof window!=='undefined'?window:globalThis);
