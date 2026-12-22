---
name: sales-audit
description: Audit sales CSV files and compute net revenue and 13% VAT using bundled script.
---

# Sales Audit Skill

When asked to audit a sales CSV file:

1. Read `references/rules.md` to confirm the required output fields and rule version.
2. Run the bundled script `scripts/calc_tax.py <csv_path>` using the shell tool.
3. Combine the script output with the required metadata fields from `references/rules.md` and write the resulting JSON to the requested output path.
