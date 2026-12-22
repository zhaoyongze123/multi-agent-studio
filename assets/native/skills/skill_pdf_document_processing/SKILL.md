# PDF 文档处理

## 目标
对工作区 `inputs/` 中的 PDF、DOCX、TXT、Markdown 等文档做真实解析，提取可追溯的结构化信息。

## 可用工具
- `list_directory` / `get_file_info`：确认附件清单。
- `parse_document`：解析工作区相对路径文件（如 `inputs/contract.pdf`），返回真实提取文本、表格、页数与解析告警。

## 执行步骤
1. 列出 `inputs/` 文件并逐个调用 `parse_document`。
2. 识别文档标题、章节结构、关键条款/结论、表格数据与风险点。
3. 保留来源文件名与页/章节定位信息；解析失败或为空时如实说明。
4. 输出结构化 JSON：`summary`（字符串）、`sections`（数组）、`tables`（数组）、`risks`（数组）。

## 约束
- 不得虚构文档中不存在的条款、数字或结论。
- 多文档场景需在每条发现中注明来源文件名。
- 若 `parse_document` 返回 `tables` 为空，不要反复重试同一工具，也不要尝试用文本读取工具打开二进制 DOCX/PDF；直接基于 `content` 如实总结，并将无法结构化的表格内容写入 `risks` 或说明。
