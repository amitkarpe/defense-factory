#!/usr/bin/env python3
"""Writes the binary wrong-input demo files: tiny.png and the Excel files.

Sample data only. No extra package: a PNG is a few zlib bytes, an .xlsx file is a zip of small XML files.
Run it again after a change:  python3 demo-files/wrong-input/make.py
"""
import pathlib
import struct
import zipfile
import zlib
from xml.sax.saxutils import escape

HERE = pathlib.Path(__file__).resolve().parent


def png_1x1():
    def chunk(kind, data):
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))
    header = struct.pack(">IIBBBBB", 1, 1, 8, 2, 0, 0, 0)  # 1x1, 8-bit RGB
    pixels = zlib.compress(b"\x00\x2e\x8b\x57")  # one teal pixel
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header) + chunk(b"IDAT", pixels) + chunk(b"IEND", b"")


def xlsx(rows):
    """rows: list of lists. A string that starts with '=' is written as a formula with no cached value."""
    strings = []

    def cell(col, row, value):
        ref = f"{chr(65 + col)}{row}"
        if value.startswith("="):
            return f'<c r="{ref}"><f>{escape(value[1:])}</f></c>'
        if value not in strings:
            strings.append(value)
        return f'<c r="{ref}" t="s"><v>{strings.index(value)}</v></c>'

    sheet_rows = "".join(
        f'<row r="{r}">' + "".join(cell(c, r, v) for c, v in enumerate(values)) + "</row>"
        for r, values in enumerate(rows, start=1))
    ns = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"'
    rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
    pkg = "http://schemas.openxmlformats.org/package/2006"
    head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
    files = {
        "[Content_Types].xml": f'<Types xmlns="{pkg}/content-types">'
            '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
            '<Default Extension="xml" ContentType="application/xml"/>'
            '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
            '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
            '<Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>'
            '</Types>',
        "_rels/.rels": f'<Relationships xmlns="{pkg}/relationships">'
            f'<Relationship Id="rId1" Type="{rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>',
        "xl/workbook.xml": f'<workbook {ns} xmlns:r="{rel}"><sheets><sheet name="Findings" sheetId="1" r:id="rId1"/></sheets></workbook>',
        "xl/_rels/workbook.xml.rels": f'<Relationships xmlns="{pkg}/relationships">'
            f'<Relationship Id="rId1" Type="{rel}/worksheet" Target="worksheets/sheet1.xml"/>'
            f'<Relationship Id="rId2" Type="{rel}/sharedStrings" Target="sharedStrings.xml"/></Relationships>',
        "xl/worksheets/sheet1.xml": f'<worksheet {ns}><sheetData>{sheet_rows}</sheetData></worksheet>',
        "xl/sharedStrings.xml": f'<sst {ns} count="{len(strings)}" uniqueCount="{len(strings)}">'
            + "".join(f"<si><t>{escape(s)}</t></si>" for s in strings) + "</sst>",
    }
    return files


def write_zip(name, files):
    out = HERE / name
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        for part, body in files.items():
            info = zipfile.ZipInfo(part, date_time=(2026, 11, 11, 0, 0, 0))  # a fixed date keeps the file the same on every run
            info.compress_type = zipfile.ZIP_DEFLATED
            z.writestr(info, '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' + body)
    print(f"wrote {out.name} ({out.stat().st_size} bytes)")


(HERE / "tiny.png").write_bytes(png_1x1())
print("wrote tiny.png")

# Excel with other column names: the fixed version is under "Patched in".
write_zip("bad-columns.xlsx", xlsx([
    ["Vuln ID", "Component", "Patched in", "Risk"],
    ["CVE-2022-3602", "openssl", "3.0.7", "High"],
    ["CVE-2023-38545", "curl", "8.4.0", "Critical"],
]))

# Excel where the fixed version is a formula. A formula is never worked out.
write_zip("formula-cell.xlsx", xlsx([
    ["cve", "package", "fixed_version", "severity", "title"],
    ["CVE-2023-38545", "curl", '=CONCATENATE("8.","4.0")', "Critical", "SOCKS5 heap buffer overflow"],
]))

# A good-looking sheet saved with the macro file type. .xlsm is never read.
write_zip("sheet-with-macros.xlsm", xlsx([
    ["cve", "package", "fixed_version", "severity", "title"],
    ["CVE-2023-38545", "curl", "8.4.0", "Critical", "SOCKS5 heap buffer overflow"],
]))
