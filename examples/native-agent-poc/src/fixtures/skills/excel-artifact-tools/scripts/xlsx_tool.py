import json
import sys
import zipfile
import xml.etree.ElementTree as ET
from pathlib import Path
from xml.sax.saxutils import escape

NS_MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"


def _col_name(idx: int) -> str:
    res = ""
    n = idx + 1
    while n > 0:
        n, rem = divmod(n - 1, 26)
        res = chr(65 + rem) + res
    return res


def _is_number(val: object) -> bool:
    return isinstance(val, (int, float)) and not isinstance(val, bool)


def read_xlsx(xlsx_path: Path) -> list[dict[str, object]]:
    with zipfile.ZipFile(xlsx_path, "r") as zf:
        shared_strings: list[str] = []
        if "xl/sharedStrings.xml" in zf.namelist():
            ss_root = ET.fromstring(zf.read("xl/sharedStrings.xml"))
            for si in ss_root.findall(f"{{{NS_MAIN}}}si"):
                parts = [t.text or "" for t in si.iter(f"{{{NS_MAIN}}}t")]
                shared_strings.append("".join(parts))

        sheet_bytes = zf.read("xl/worksheets/sheet1.xml")
        root = ET.fromstring(sheet_bytes)
        rows: list[list[object]] = []
        for row_el in root.findall(f".//{{{NS_MAIN}}}sheetData/{{{NS_MAIN}}}row"):
            row_vals: list[object] = []
            for c_el in row_el.findall(f"{{{NS_MAIN}}}c"):
                c_type = c_el.attrib.get("t", "")
                if c_type == "inlineStr":
                    t_el = c_el.find(f"{{{NS_MAIN}}}is/{{{NS_MAIN}}}t")
                    row_vals.append(t_el.text if t_el is not None and t_el.text is not None else "")
                elif c_type == "s":
                    v_el = c_el.find(f"{{{NS_MAIN}}}v")
                    idx = int(v_el.text) if v_el is not None and v_el.text else 0
                    row_vals.append(shared_strings[idx] if idx < len(shared_strings) else "")
                else:
                    v_el = c_el.find(f"{{{NS_MAIN}}}v")
                    raw_val = v_el.text if v_el is not None and v_el.text is not None else ""
                    if c_type == "str":
                        row_vals.append(raw_val)
                    else:
                        try:
                            num = float(raw_val)
                            row_vals.append(int(num) if num.is_integer() else num)
                        except ValueError:
                            row_vals.append(raw_val)
            if row_vals:
                rows.append(row_vals)

    if not rows:
        return []
    headers = [str(h) for h in rows[0]]
    result: list[dict[str, object]] = []
    for data_row in rows[1:]:
        item: dict[str, object] = {}
        for i, header in enumerate(headers):
            item[header] = data_row[i] if i < len(data_row) else ""
        result.append(item)
    return result


def write_xlsx(rows: list[dict[str, object]], out_path: Path) -> None:
    headers: list[str] = []
    for r in rows:
        for k in r.keys():
            if k not in headers:
                headers.append(str(k))

    sheet_rows_xml: list[str] = []
    all_rows: list[list[object]] = [list(headers)]
    for r in rows:
        all_rows.append([r.get(h, "") for h in headers])

    for r_idx, row_vals in enumerate(all_rows, start=1):
        cells_xml: list[str] = []
        for c_idx, val in enumerate(row_vals):
            ref = f"{_col_name(c_idx)}{r_idx}"
            if _is_number(val):
                cells_xml.append(f'<c r="{ref}"><v>{val}</v></c>')
            else:
                text = escape(str(val))
                cells_xml.append(f'<c r="{ref}" t="inlineStr"><is><t>{text}</t></is></c>')
        sheet_rows_xml.append(f'<row r="{r_idx}">{"".join(cells_xml)}</row>')

    sheet_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        f'<worksheet xmlns="{NS_MAIN}">'
        f'<sheetData>{"".join(sheet_rows_xml)}</sheetData>'
        "</worksheet>"
    )
    content_types = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
        '<Default Extension="xml" ContentType="application/xml"/>'
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
        '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
        "</Types>"
    )
    rels = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
        "</Relationships>"
    )
    workbook = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        f'<workbook xmlns="{NS_MAIN}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
        '<sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets>'
        "</workbook>"
    )
    wb_rels = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>'
        "</Relationships>"
    )

    out_path.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(out_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("[Content_Types].xml", content_types)
        zf.writestr("_rels/.rels", rels)
        zf.writestr("xl/workbook.xml", workbook)
        zf.writestr("xl/_rels/workbook.xml.rels", wb_rels)
        zf.writestr("xl/worksheets/sheet1.xml", sheet_xml)


def main() -> None:
    if len(sys.argv) < 3:
        raise SystemExit("Usage: xlsx_tool.py <read|write> ...")
    cmd = sys.argv[1]
    if cmd == "read":
        data = read_xlsx(Path(sys.argv[2]))
        print(json.dumps(data, ensure_ascii=False))
    elif cmd == "write":
        if len(sys.argv) < 4:
            raise SystemExit("Usage: xlsx_tool.py write <rows.json> <out.xlsx>")
        rows = json.loads(Path(sys.argv[2]).read_text(encoding="utf-8"))
        write_xlsx(rows, Path(sys.argv[3]))
        print(json.dumps({"ok": True, "path": sys.argv[3], "rows": len(rows)}))
    else:
        raise SystemExit(f"Unknown command: {cmd}")


if __name__ == "__main__":
    main()
