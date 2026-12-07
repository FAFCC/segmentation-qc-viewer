const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');
test('offline build assembles split source without runtime dependencies',()=>{const b=require('../scripts/build.cjs');const html=b.assemble();assert.match(html,/Segmentation QC/);assert.doesNotMatch(html,/<script[^>]+src=|<link[^>]+href=/i);assert.doesNotMatch(html,/roi_qc_v[23]_/);});
