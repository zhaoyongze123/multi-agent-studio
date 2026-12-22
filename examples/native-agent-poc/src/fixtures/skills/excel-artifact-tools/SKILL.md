---
name: excel-artifact-tools
description: Read and write real binary .xlsx spreadsheets and generate minimal .pdf reports using Python stdlib.
---

# Excel & PDF Artifact Tools Skill

Use the bundled Python stdlib scripts when working with `.xlsx` or `.pdf` files in an offline sandbox:

1. Read an `.xlsx` file to JSON rows:
   `python3 scripts/xlsx_tool.py read <input.xlsx>`
2. Write JSON rows (`list[dict]`) to a real binary `.xlsx` file:
   `python3 scripts/xlsx_tool.py write <rows.json> <output.xlsx>`
3. Generate a real binary `.pdf` file from a text or markdown file:
   `python3 scripts/make_pdf.py <input.txt> <output.pdf>`
