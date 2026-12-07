# 审核数据格式

## 三种不同版本

- 应用版本 `3.0.0`：程序发布版本。
- 配置 `configVersion: 1`：项目配置结构。
- 审核备份 `schemaVersion: 4`：记录文件结构，不是分数或审核结果。

## JSON 备份

主要顶层字段为 `schemaVersion`、`datasetId`、`datasetLabel`、`exportedAt`、`annotations`、`labelCatalog`、`labelNames`、`configSnapshot`、`issueDictionary`。

`annotations` 的第一层为病例键；每个病例包含 `masks` 及可选的 `legacyPatientReview`。审核键是 JSON 数组字符串：二项为 `[序列, 掩码ID]`，多标签审核为 `[序列, 掩码ID, 标签值]`。不要手工拼接或按逗号拆键。

记录包含：

| 字段 | 内容 |
| --- | --- |
| `status` | `unreviewed`、`ok`、`bad`、`uncertain` |
| `issues` | 问题类型稳定 ID 数组 |
| `issueLabels` | 审核当时的问题 ID → 显示名称 |
| `note` / `request` | 问题说明 / 建议修改 |
| `locations` | 问题层或共享定位点列表 |
| `ts` | Unix 毫秒时间戳 |
| `assets` | 文件及显示条件核验标识 |
| `maskId` / `sequence` | 掩码及序列身份 |
| `labelValue` / `labelName` | 多标签审核的标签值 / 历史名称 |

位置包含 `plane`、`sourceAxis`、`sliceIndex`、影像/掩码指纹及可选 `voxel`、`worldRASmm`。内部索引从 0 开始，界面层号从 1 开始。几何、文件指纹未核验时不能将历史通过当成当前有效结果。

schema2 病例级记录作为历史参考；schema3 掩码/标签级记录显式迁移，旧问题名称作为历史项保留；schema4 保留字典和配置快照。公开版不自动读取医生版浏览器存储，须通过下载的 JSON/CSV 导入。旧版程序不支持公开版 schema4，不能用其回写新记录。

## CSV

CSV 以 UTF-8 BOM 导出，按病例、序列、文件、标签展开。包含可读的审核状态、问题类型、问题描述、修改建议、北京时间、中文问题位置和文件核验说明。

同时保留机器字段：问题位置 JSON、时间戳、原始指纹、记录格式版本、标签集合/名称 JSON、`问题类型ID_JSON`、`问题类型名称JSON`、`项目配置JSON`。配置快照只写入第一条数据行，避免大量标签重复膨胀文件；每条审核仍单独带问题名称字典。标签名称、分组与颜色为配置和当前覆盖逐标签合并的有效值。这些字段用于恢复；不要用表格软件删除、改写或改变编号格式。问题名称即使含分号，也通过 JSON 字段无歧义恢复。人工阅读可隐藏机器列。

推荐 JSON 用作完整备份，CSV 用于汇总阅读和反馈。导入真实冲突时整次取消，不采用“最后一行覆盖”。数据集标识和文件指纹用途不同：前者识别目录清单，后者加载文件后检查内容是否改变。

备份不包含影像体素或患者报告正文，但可能包含患者姓名、检查号、审核文字和掩码文件名，应按研究数据保管；不要提交到公开仓库。配置中也不要填写患者报告。
