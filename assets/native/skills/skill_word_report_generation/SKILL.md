# Word 报告生成

## 目标
将上游真实分析/研究结果整理为正式交付报告，生成真实 `.md` 与 `.docx` 文件。

## 可用工具
- `create_report_document`：传入 `filename`（不含路径）、`title`、`markdown`，在 `outputs/` 下生成同名 `.md` 与 `.docx` 文件，返回真实路径与字节数。
- `create_chart`：需要图表时先调用它生成 PNG 到 `outputs/`，再在报告正文中引用图表文件名。
- `list_directory` / `get_file_info`：核对工作区真实输入与已生成文件。

## 报告结构建议
1. 标题与执行摘要
2. 关键指标 / 核心发现（引用真实数值）
3. 详细分析或研究发现（保留来源与依据）
4. 风险与建议
5. 附录（数据来源、文件名、生成说明）

## 执行步骤
1. 基于上游结果撰写完整 Markdown 正文，避免空泛套话。
2. 若 `inputs/` 中已存在上游生成的 PNG 图表，直接复用并在正文中引用文件名，无需逐个读取二进制文件或重复绘图；确需补充图表时最多调用 `create_chart` 1 次。
3. 调用 `create_report_document` 生成报告文件。
4. 核对工具返回的 `markdownPath` / `docxPath`。
5. 输出 JSON：`title`（字符串）、`summary`（字符串）、`reportFiles`（字符串数组，真实文件路径）、`chartFiles`（字符串数组，无则为空数组）。

## 约束
- 不得编造未提供的指标或来源。
- 文件名使用英文、数字与连字符，避免路径穿越。
