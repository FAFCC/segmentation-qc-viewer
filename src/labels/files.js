/* Pure module; explicit Node dependencies, shared browser API. */
(function(global){'use strict';
const node=typeof module!=='undefined'&&module.exports;
  function stripNiiExt(name) {
    return String(name).replace(/\.nii(\.gz)?$/i, '');
  }
  // 剥离掩码名中的患者编号前缀：<放射编号>_rectum → rectum（前缀必须整段匹配 + 分隔符）
  function stripPatientPrefix(name, patientKey) {
    let base = stripNiiExt(String(name));
    const pk = String(patientKey == null ? '' : patientKey).trim();
    if (pk) {
      const esc = pk.replace(/[.*+?^${}()|[\]\\]/g, (c) => '\\' + c);
      base = base.replace(new RegExp('^' + esc + '[_\\-\\s.（）()]*', 'i'), '');
    }
    return base || stripNiiExt(String(name));   // 剥空了（名字只剩患者号）就回退原文件名
  }

  // 器官词表：re 命中掩码名 → label/颜色。顺序即默认排序（organOrder），长词必须排在单字前
  const ORGAN_LEXICON = [
    { key: 'sigmoid',  label: '乙状结肠', color: [52, 152, 219],  re: /乙状结肠|乙结肠|sigmoid/i },
    { key: 'rectum',   label: '直肠',     color: [46, 204, 113],  re: /直肠|rectum/i },
    { key: 'ovary',    label: '卵巢',     color: [231, 76, 60],   re: /卵巢|ovarian|ovary|ovseg/i },
    { key: 'omentum',  label: '网膜',     color: [230, 126, 34],  re: /网膜|omentum/i },
    { key: 'pod',      label: '道格拉斯窝', color: [155, 89, 182], re: /道格拉斯|pouch|douglas|pod/i },
    { key: 'uterus',   label: '子宫',     color: [241, 196, 15],  re: /子宫|uterus|uter/i },
    { key: 'bladder',  label: '膀胱',     color: [93, 173, 226],  re: /膀胱|bladder/i },
    { key: 'intestine',label: '肠管',     color: [88, 214, 141],  re: /肠管|肠壁|小肠|intestine|肠/i },
    { key: 'colon',    label: '结肠',     color: [93, 173, 226],  re: /结肠|colon/i },
    { key: 'tumor',    label: '肿瘤',     color: [231, 76, 60],   re: /tumor|tumour|肿瘤|肿块|病灶|lesion/i },
    { key: 'cyst',     label: '囊肿',     color: [125, 206, 160], re: /囊肿|cyst/i },
    { key: 'kidney',   label: '肾脏',     color: [26, 188, 156],  re: /肾脏|肾|kidney|renal/i },
    { key: 'liver',    label: '肝脏',     color: [211, 84, 0],    re: /肝脏|肝|liver|hepat/i },
    { key: 'spleen',   label: '脾脏',     color: [142, 68, 173],  re: /脾脏|脾|spleen/i },
    { key: 'pancreas', label: '胰腺',     color: [243, 156, 18],  re: /胰腺|胰|pancrea/i },
    { key: 'lung',     label: '肺',       color: [133, 193, 233], re: /肺|lung|pulmo/i },
    { key: 'bone',     label: '骨骼',     color: [189, 195, 199], re: /骨骼|骨|bone|vertebr/i },
    { key: 'vessel',   label: '血管',     color: [214, 69, 65],   re: /血管|血管|vessel|artery|vein/i }
  ];
  // 识别不到器官时的循环调色板（前端纯色系，避开纯红/纯绿与影像灰度混淆）
  const MASK_PALETTE = [
    [230, 126, 34], [155, 89, 182], [241, 196, 15], [26, 188, 156],
    [243, 156, 18], [133, 193, 233], [214, 69, 65], [127, 143, 166]
  ];
  function paletteColor(i) { return MASK_PALETTE[((i % MASK_PALETTE.length) + MASK_PALETTE.length) % MASK_PALETTE.length]; }

  // 掩码名 → { key, label, color }；未识别返回 null（显示名一律用文件名本身，避免张冠李戴）
  function maskInfo(name) {
    const n = stripNiiExt(String(name));
    for (const e of ORGAN_LEXICON) if (e.re.test(n)) return { key: e.key, label: e.label, color: e.color };
    return null;
  }
  // 掩码排序：词表顺序优先，未识别排最后（保持文件名字典序）
  function organOrder(name) {
    const n = stripNiiExt(String(name));
    for (let i = 0; i < ORGAN_LEXICON.length; i++) if (ORGAN_LEXICON[i].re.test(n)) return i;
    return ORGAN_LEXICON.length + 1;
  }

  // 剥掉器官词与通用后缀后剩下的「序列标记」：
  // 注意 roi/mask/seg/pred/label 只剥【独立】词（前后非字母数字），避免吃掉 ovseg 里的 seg
  const GENERIC_TAIL = /(^|[^a-z0-9])(segmentation|pred|label|seg|roi|mask)(?=[^a-z0-9]|$)/gi;
  function maskSeriesTokens(name) {
    let t = stripNiiExt(String(name)).toLowerCase();
    t = t.replace(/segmentation/g, '');           // 长词先剥
    t = t.replace(GENERIC_TAIL, '$1');            // 独立的 seg/roi/mask/pred/label
    t = t.replace(/掩码|标签|分割/g, '');
    for (const e of ORGAN_LEXICON) t = t.replace(new RegExp(e.re.source, 'gi'), '');
    return t.replace(/[\s_\-.()（）\[\]·、]/g, '');
  }
  // 是否算「序列标记」：必须纯 ASCII 字母数字（含中文/杂符的一律视为通用掩码名）
  function isSeriesToken(t) { return /^[a-z0-9]+$/i.test(String(t)); }

  // 掩码名是否适用于某序列：
  //  ① 单序列患者（seqCount<=1）→ 全部显示（放射编号命名场景：一个患者只有一张图，掩码无需绑定序列）
  //  ② 掩码名含序列名 → 显示
  //  ③ 无序列标记（通用器官掩码）→ 显示
  //  ④ 其余（绑定了别的序列）→ 不显示
  function maskMatchesSeq(maskName, seqName, seqCount) {
    if (seqCount == null || seqCount <= 1) return true;
    const seq = String(seqName == null ? '' : seqName).trim().toLowerCase();
    if (!seq) return true;
    if (stripNiiExt(String(maskName)).toLowerCase().indexOf(seq) >= 0) return true;
    const tokens = maskSeriesTokens(maskName);
    if (!tokens || !isSeriesToken(tokens)) return true;   // 剥不干净（含中文等）→ 通用掩码
    return tokens.indexOf(seq) >= 0 || seq.indexOf(tokens) >= 0;
  }

  // 前景判定：NaN/Infinity 必须挡住（NaN !== 0 为 true，不挡会把整图涂红）
  function isForeground(v) { return v !== 0 && Number.isFinite(v); }


const api={ORGAN_LEXICON,MASK_PALETTE,stripNiiExt,stripPatientPrefix,maskInfo,paletteColor,organOrder,maskSeriesTokens,isSeriesToken,maskMatchesSeq,isForeground};if(node)module.exports=api;else global.ROIQC=Object.assign(global.ROIQC||{},api);
})(typeof window!=='undefined'?window:globalThis);
