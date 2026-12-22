# Excel 数据分析

## 目标
基于工作区 `inputs/` 中的真实 Excel / CSV 文件完成统计计算与业务解读，所有数字必须来自真实工具返回。

## 可用工具
- `list_directory` / `get_file_info`：确认 `inputs/` 中的真实文件名与大小。
- `analyze_spreadsheet`：读取 `.xlsx` / `.xls` / `.csv`，返回工作表列表、行列数、列类型、数值列统计（计数、求和、均值、最值）、缺失值与异常值。
- `parse_document`：解析 `.xlsx` / `.csv` 的文本与表格摘要，用于理解表头含义与业务字段。
- `create_chart`：把真实汇总数据渲染为 PNG 图表并保存到 `outputs/`。

## 执行步骤
1. 先列出 `inputs/` 文件，确认待分析文件名。
2. 调用 `analyze_spreadsheet` 获取真实统计结果；必要时调用 `parse_document` 辅助理解字段语义。
3. 对缺失值、异常值、离群点、维度对比等给出基于真实统计的发现。
4. 每条结论附上具体数值依据，不编造未出现的列名或数据。
5. 输出 JSON：`summary`（字符串）、`keyMetrics`（数组，元素含指标名与数值）、`findings`（数组）、`recommendations`（数组）。

## 约束
- 禁止凭经验编造数据；工具调用失败时如实说明失败原因。
- 单次分析聚焦业务目标，不输出与需求无关的原始数据转储。
