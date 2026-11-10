#!/usr/bin/env python3
"""Writes lab/scenarios/vulnerability-sheet.xlsx: a small Excel sheet, as a security team would send it.

Sample data only. It needs no extra package: an .xlsx file is a zip of small XML files.
Run it again after a change:  python3 lab/tools/make-xlsx.py
"""
import pathlib
import zipfile
from xml.sax.saxutils import escape

ROWS = [
    ["CVE", "Package", "Fixed version", "Severity", "Title"],
    # The same three rows as in lab-advisory.csv: dropped together, each must show once.
    ["CVE-2025-15467", "openssl", "3.2.2-1.amzn2023.0.4", "High", "OpenSSL message parsing flaw"],
    ["CVE-2026-92392", "curl", "8.21.0-5.amzn2023.0.3", "High", "curl library flaw"],
    ["CVE-2025-32462", "sudo", "1.9.15-1.p5.amzn2023.0.2", "High", "sudo host option flaw"],
    # A hosted product and a product we do not use.
    ["CVE-2023-22515", "confluence", "8.5.2", "Critical", "Confluence broken access control"],
    ["CVE-2023-20198", "cisco-ios-xe", "17.9.4a", "Critical", "Cisco IOS XE web UI"],
]

def cell(col, row, text, strings):
    ref = f"{chr(65 + col)}{row}"
    if text not in strings:
        strings.append(text)
    return f'<c r="{ref}" t="s"><v>{strings.index(text)}</v></c>'

strings = []
sheet_rows = "".join(
    f'<row r="{r}">' + "".join(cell(c, r, v, strings) for c, v in enumerate(values)) + "</row>"
    for r, values in enumerate(ROWS, start=1))
NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"'
REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
PKG = "http://schemas.openxmlformats.org/package/2006"
HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
FILES = {
    "[Content_Types].xml": f'<Types xmlns="{PKG}/content-types">'
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
        '<Default Extension="xml" ContentType="application/xml"/>'
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
        '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
        '<Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>'
        '</Types>',
    "_rels/.rels": f'<Relationships xmlns="{PKG}/relationships">'
        f'<Relationship Id="rId1" Type="{REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    "xl/workbook.xml": f'<workbook {NS} xmlns:r="{REL}"><sheets><sheet name="Vulnerabilities" sheetId="1" r:id="rId1"/></sheets></workbook>',
    "xl/_rels/workbook.xml.rels": f'<Relationships xmlns="{PKG}/relationships">'
        f'<Relationship Id="rId1" Type="{REL}/worksheet" Target="worksheets/sheet1.xml"/>'
        f'<Relationship Id="rId2" Type="{REL}/sharedStrings" Target="sharedStrings.xml"/></Relationships>',
    "xl/worksheets/sheet1.xml": f'<worksheet {NS}><sheetData>{sheet_rows}</sheetData></worksheet>',
    "xl/sharedStrings.xml": f'<sst {NS} count="{len(strings)}" uniqueCount="{len(strings)}">'
        + "".join(f"<si><t>{escape(s)}</t></si>" for s in strings) + "</sst>",
}
out = pathlib.Path(__file__).resolve().parents[1] / "scenarios" / "vulnerability-sheet.xlsx"
with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
    for name, body in FILES.items():
        info = zipfile.ZipInfo(name, date_time=(2026, 11, 10, 0, 0, 0))  # a fixed date keeps the file the same on every run
        info.compress_type = zipfile.ZIP_DEFLATED
        z.writestr(info, HEAD + body)
print(f"wrote {out} ({out.stat().st_size} bytes, {len(ROWS) - 1} rows)")
