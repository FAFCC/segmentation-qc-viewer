/* Pure module; explicit Node dependencies, shared browser API. */
(function(global){'use strict';
const node=typeof module!=='undefined'&&module.exports;
  async function gunzip(input) {
    const buf = input instanceof Uint8Array ? input : new Uint8Array(input);
    // gzip 魔数 0x1f 0x8b
    if (buf.length >= 2 && buf[0] === 0x1f && buf[1] === 0x8b) {
      const ds = new DecompressionStream('gzip');
      const stream = new Blob([buf]).stream().pipeThrough(ds);
      const ab = await new Response(stream).arrayBuffer();
      return new Uint8Array(ab);
    }
    return buf; // 非 gzip，原样返回（纯 .nii）
  }

  // ============================ zip（用于 xlsx）============================
  function findEOCD(buf) {
    const sig = [0x50, 0x4b, 0x05, 0x06];
    for (let i = buf.length - 22; i >= 0; i--) {
      let ok = true;
      for (let j = 0; j < 4; j++) { if (buf[i + j] !== sig[j]) { ok = false; break; } }
      if (ok) return i;
    }
    return -1;
  }

  async function unzip(input) {
    const buf = input instanceof Uint8Array ? input : new Uint8Array(input);
    const eocd = findEOCD(buf);
    if (eocd < 0) throw new Error('不是有效的 zip/xlsx 文件');
    const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    const cdOffset = dv.getUint32(eocd + 16, true);
    const cdSize = dv.getUint32(eocd + 12, true);
    const out = {};
    let p = cdOffset;
    const end = cdOffset + cdSize;
    while (p < end) {
      if (dv.getUint32(p, true) !== 0x02014b50) break; // central file header 签名
      const method = dv.getUint16(p + 10, true);
      const compSize = dv.getUint32(p + 20, true);
      const nameLen = dv.getUint16(p + 28, true);
      const extraLen = dv.getUint16(p + 30, true);
      const commentLen = dv.getUint16(p + 32, true);
      const localOffset = dv.getUint32(p + 42, true);
      let name = '';
      for (let k = 0; k < nameLen; k++) name += String.fromCharCode(buf[p + 46 + k]);
      // 定位 local file header 中的数据
      const lNameLen = dv.getUint16(localOffset + 26, true);
      const lExtraLen = dv.getUint16(localOffset + 28, true);
      const dataStart = localOffset + 30 + lNameLen + lExtraLen;
      const data = buf.subarray(dataStart, dataStart + compSize);
      if (method === 0) {
        out[name] = data;
      } else if (method === 8) {
        const ds = new DecompressionStream('deflate-raw');
        const stream = new Blob([data]).stream().pipeThrough(ds);
        const ab = await new Response(stream).arrayBuffer();
        out[name] = new Uint8Array(ab);
      } else {
        out[name] = data; // 不支持的压缩方式，原样保留
      }
      p += 46 + nameLen + extraLen + commentLen;
    }
    return out;
  }

  // ============================ xlsx 解析 =================================

const api={gunzip,unzip};if(node)module.exports=api;else global.ROIQC=Object.assign(global.ROIQC||{},api);
})(typeof window!=='undefined'?window:globalThis);
