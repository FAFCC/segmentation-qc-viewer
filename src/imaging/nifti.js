/* Pure module; explicit Node dependencies, shared browser API. */
(function(global){'use strict';
const node=typeof module!=='undefined'&&module.exports;
const {gunzip}=node?require('../io/compression.js'):global.ROIQC;
const {readGeometry}=node?require('./geometry.js'):global.ROIQC;
  async function parseNii(arrayBuffer) {
    let buf = new Uint8Array(arrayBuffer);
    buf = await gunzip(buf);
    if (buf.length < 352) throw new Error('NIfTI 文件头不完整');
    const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    let le = true;
    const sizeofHdr = dv.getInt32(0, true);
    if (sizeofHdr !== 348) {
      const be = dv.getInt32(0, false);
      if (be === 348) le = false;
      else if (sizeofHdr === 0x15c) le = false; // 348 的大端表示
      else throw new Error('不是有效的 NIfTI 文件 (sizeof_hdr=' + sizeofHdr + ')');
    }
    const dims = [];
    for (let i = 0; i < 8; i++) dims.push(dv.getInt16(40 + i * 2, le));
    const datatype = dv.getInt16(70, le);
    const bitpix = dv.getInt16(72, le);
    const pixdim = [];
    for (let i = 0; i < 8; i++) pixdim.push(dv.getFloat32(76 + i * 4, le));
    const voxOffset = Math.round(dv.getFloat32(108, le));
    const sclSlope = dv.getFloat32(112, le);
    const sclInter = dv.getFloat32(116, le);
    const calMin = dv.getFloat32(124, le);
    const calMax = dv.getFloat32(128, le);
    const nx = dims[1], ny = dims[2], nz = dims[3];
    const count = nx * ny * nz;
    if (dims[0] < 3 || dims[0] > 7 || dims.slice(4, dims[0] + 1).some((n) => n > 1)) throw new Error('仅支持单个三维 3D NIfTI，请先拆分 4D 数据');
    if (![nx, ny, nz].every((n) => Number.isInteger(n) && n > 0) || !Number.isSafeInteger(count)) throw new Error('无效的 NIfTI 维度');
    if (String.fromCharCode(...buf.subarray(344, 347)) !== 'n+1') throw new Error('仅支持单文件 NIfTI-1 (n+1)');
    const expectedBits = {2:8,4:16,8:32,16:32,64:64,256:8,512:16,768:32}[datatype];
    if (!expectedBits || bitpix !== expectedBits) throw new Error('不支持或不一致的 datatype/bitpix');
    if (!Number.isFinite(voxOffset) || voxOffset < 352 || voxOffset % (bitpix / 8) || voxOffset + count * bitpix / 8 > buf.length) throw new Error('NIfTI 数据截断或 vox_offset 无效');
    let data;
    const bytes = bitpix / 8;
    if (le) {
      const base = buf.byteOffset + voxOffset;
      switch (datatype) {
        case 2: data = new Uint8Array(buf.buffer, base, count); break;
        case 4: data = new Int16Array(buf.buffer, base, count); break;
        case 8: data = new Int32Array(buf.buffer, base, count); break;
        case 16: data = new Float32Array(buf.buffer, base, count); break;
        case 32: { // DT_COMPLEX: 2×float32/体素 → 取实部
          const cf = new Float32Array(buf.buffer, base, count * 2);
          data = new Float32Array(count);
          for (let i = 0; i < count; i++) data[i] = cf[i * 2];
          break;
        }
        case 64: data = new Float64Array(buf.buffer, base, count); break; // DT_DOUBLE
        case 256: data = new Int8Array(buf.buffer, base, count); break;
        case 512: data = new Uint16Array(buf.buffer, base, count); break;
        case 768: data = new Uint32Array(buf.buffer, base, count); break;
        default: throw new Error('不支持的 datatype=' + datatype + ' (bitpix=' + bitpix + ')');
      }
    } else {
      const Ctor = datatype === 2 ? Uint8Array : datatype === 4 ? Int16Array : datatype === 8 ? Int32Array
        : datatype === 16 ? Float32Array : datatype === 64 ? Float64Array : datatype === 256 ? Int8Array
        : datatype === 512 ? Uint16Array : datatype === 768 ? Uint32Array : null;
      if (!Ctor) throw new Error('不支持的 datatype=' + datatype);
      data = new Ctor(count);
      for (let i = 0; i < count; i++) {
        const off = voxOffset + i * bytes;
        if (datatype === 2) data[i] = buf[off];
        else if (datatype === 256) data[i] = dv.getInt8(off);
        else if (datatype === 4) data[i] = dv.getInt16(off, false);
        else if (datatype === 8) data[i] = dv.getInt32(off, false);
        else if (datatype === 16) data[i] = dv.getFloat32(off, false);
        else if (datatype === 32) data[i] = dv.getFloat32(off, false); // complex 实部在前
        else if (datatype === 64) data[i] = dv.getFloat64(off, false);
        else if (datatype === 512) data[i] = dv.getUint16(off, false);
        else if (datatype === 768) data[i] = dv.getUint32(off, false);
      }
    }
    const geometry = readGeometry(dv, le, pixdim);
    return { dims: [nx, ny, nz], pixdim, datatype, voxOffset, sclSlope, sclInter, calMin, calMax, data, count, littleEndian: le, ...geometry };
  }


const api={parseNii};if(node)module.exports=api;else global.ROIQC=Object.assign(global.ROIQC||{},api);
})(typeof window!=='undefined'?window:globalThis);
