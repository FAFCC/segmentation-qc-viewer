# 开发指南

## 构建与测试

Node.js 24+，已在 Node 24 环境验证。普通使用者不需要 Node。无 npm 运行时依赖，源码解压后执行：

```sh
npm test
npm run build
npm run fixtures
```

最后一项仅生成合成影像和表格，默认输出 `.qa/fixtures`，不会读取患者数据。单元测试的两个 XLSX 文件也是合成数据，用于验证前缀 XML、空单元格、换行和字段映射。

## 代码边界

纯模块通过 CommonJS 在 Node 中使用；浏览器依次加载 `scripts/manifest.json` 的 `modules`，暴露 `ROIQC*` API。`src/imaging/core.js` 是 Node 聚合入口，浏览器直接使用更小的模块。

`manifest.app` 指定界面源码顺序。构建脚本将其拼入同一个私有闭包，保留现有函数之间的调用关系，避免在 `file://` 环境使用 ES module 加载或 fetch。每个界面文件负责一种行为，状态集中在 `src/ui/state.js`；修改共享状态需同时检查相关调用。它们是有明确顺序的应用片段，不能分别当独立脚本载入。

| 修改目标 | 主要文件 |
| --- | --- |
| 导入目录 | `src/ui/imports.js`、`src/io/matching.js` |
| NIfTI/空间检查 | `src/imaging/nifti.js`、`geometry.js` |
| 三视图 | `src/ui/viewer.js`、`interaction.js` |
| 审核模型/迁移 | `src/review/annotation.js`、`archive.js` |
| 审核表单 | `src/ui/review.js` |
| 表格及报告 | `src/reports`、`src/ui/reports.js` |
| CSV/JSON | `src/ui/checklist.js`、`backup.js` |
| 浏览器保存 | `src/ui/storage.js` |
| 配置 | `src/config`、`src/ui/configuration.js` |
| 界面文字/样式 | `src/ui/shell.html`、相关 UI 文件、`styles.css`；业务字段名称优先通过配置修改 |

首版为中文；尚未引入完整多语言切换。不应靠替换配置中的稳定 ID 翻译界面。

## 可选浏览器测试

浏览器测试依赖 Playwright，仅供开发者：

```sh
npm install --no-save playwright
npx playwright install chromium
npm run build
npm run test:browser
```

也可通过环境变量 `QC_BROWSER` 指定已安装的 Chrome/Edge 可执行文件，`QC_TEST_OUTPUT` 指定测试输出目录。请不要把自己的机器路径写回脚本。测试从 `file://` 打开生成文件，阻断并记录 HTTP 请求，验证自定义报告、RGB 颜色、300 标签分页及跨配置备份恢复，截图和下载结果保存在 `.qa`，不提交。

## 扩展原则

- 修改源码后重新构建，不直接编辑 `dist`。
- 先补能复现问题的测试，再修改实现。
- 业务选项通过配置扩展，几何安全检查不能变成随意关闭的配置。
- 不因重命名标签或选项而改写历史记录含义。
- 保持所有资源内嵌，禁止运行时 CDN、网络字体、遥测或隐式上传。
- 不把真实影像、表格、报告、备份或患者截图加入提交。

没有服务器和数据库，浏览器存储受文件位置、浏览器、安全策略和容量影响。不要依赖它跨浏览器迁移；使用下载的 JSON 文件。
