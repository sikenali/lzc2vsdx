"""Visio VDX 导出：把后端已布局的预览数据生成可编辑 Visio VDX（Visio 2012 XML）。

与 generate.py 的 .vsdx（需 Windows + Visio COM）不同，VDX 是纯 XML 文本，
任何平台（含 LazyCat Alpine/Linux/macOS）都能生成，Visio 2012+ 可直接打开编辑。

输入为 jobs.py 各 *_preview 返回的结构（节点为中心坐标 x/y，尺寸 w/h 单位是
预览像素，96 px = 1 英寸；边可带正交折线 points）：
    {
        "width": float, "height": float,
        "nodes": [{"id","label","x","y","w","h","shape"}],
        "edges": [{"source","target","label","points","dashed"}],
    }
输出 {filename, content, mime}，content 为 VisioDocument XML 文本。
"""
from __future__ import annotations

import base64
import json
from xml.sax.saxutils import escape

PX_PER_INCH = 96.0
MARGIN_PX = 20.0  # 页面留白（px），对应 1.md 的 +40px 边距


def _n(v: float) -> str:
    """英寸值：保留 2 位小数（约 0.96px 精度），保证坐标紧凑可读。"""
    return str(round(float(v or 0), 2))


def _num(v: float) -> str:
    return _n(v)


def _bounds(nodes: list) -> tuple:
    if not nodes:
        return 0.0, 0.0, 4.0, 3.0
    xs = [n["x"] - n["w"] / 2 for n in nodes] + [n["x"] + n["w"] / 2 for n in nodes]
    ys = [n["y"] - n["h"] / 2 for n in nodes] + [n["y"] + n["h"] / 2 for n in nodes]
    return min(xs), min(ys), max(xs), max(ys)


def _payload_comment(preview: dict) -> str:
    try:
        raw = json.dumps(preview, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        return "<!--C2VSDX:" + base64.b64encode(raw).decode("ascii") + "-->"
    except Exception:
        return ""


def _cell(n: str, v) -> str:
    return f'<Cell N="{n}" V="{escape(str(v))}"/>'


def _geometry_rect(w: float, h: float) -> str:
    hw = w / (2 * PX_PER_INCH)
    hh = h / (2 * PX_PER_INCH)
    return (
        '<Section N="Geometry" IX="0">'
        '<Cell N="NoFill" V="0"/><Cell N="NoLine" V="0"/>'
        f'<Cell N="MoveTo" X="{_n(-hw)}" Y="{_n(-hh)}"/>'
        f'<Cell N="LineTo" X="{_n(hw)}" Y="{_n(-hh)}"/>'
        f'<Cell N="LineTo" X="{_n(hw)}" Y="{_n(hh)}"/>'
        f'<Cell N="LineTo" X="{_n(-hw)}" Y="{_n(hh)}"/>'
        f'<Cell N="LineTo" X="{_n(-hw)}" Y="{_n(-hh)}"/></Section>'
    )


def _geometry_diamond(w: float, h: float) -> str:
    hw = w / (2 * PX_PER_INCH)
    hh = h / (2 * PX_PER_INCH)
    return (
        '<Section N="Geometry" IX="0">'
        '<Cell N="NoFill" V="0"/><Cell N="NoLine" V="0"/>'
        f'<Cell N="MoveTo" X="{_n(0)}" Y="{_n(-hh)}"/>'
        f'<Cell N="LineTo" X="{_n(hw)}" Y="{_n(0)}"/>'
        f'<Cell N="LineTo" X="{_n(0)}" Y="{_n(hh)}"/>'
        f'<Cell N="LineTo" X="{_n(-hw)}" Y="{_n(0)}"/>'
        f'<Cell N="LineTo" X="{_n(0)}" Y="{_n(-hh)}"/></Section>'
    )


def _geometry_ellipse() -> str:
    return (
        '<Section N="Ellipse" IX="0">'
        '<Cell N="X" V="0"/><Cell N="Y" V="0"/>'
        '<Cell N="A" V="180"/><Cell N="B" V="0"/>'
        '<Cell N="C" V="1"/><Cell N="D" V="0"/></Section>'
    )


def _node_geometry(shape: str, w: float, h: float) -> str:
    if shape == "diamond":
        return _geometry_diamond(w, h)
    if shape in ("ellipse", "oval", "circle"):
        return _geometry_ellipse()
    # rectangle / rounded / stadium / layer / lane / 默认
    return _geometry_rect(w, h)


def build_vdx(preview: dict, title: str = "diagram") -> dict:
    nodes = preview.get("nodes", []) or []
    edges = preview.get("edges", []) or []

    min_x, min_y, max_x, max_y = _bounds(nodes)
    page_w = _n((max_x - min_x + 2 * MARGIN_PX) / PX_PER_INCH)
    page_h = _n((max_y - min_y + 2 * MARGIN_PX) / PX_PER_INCH)
    ox = min_x - MARGIN_PX
    oy = min_y - MARGIN_PX
    page_h_in = (max_y - min_y + 2 * MARGIN_PX) / PX_PER_INCH

    def vx(x: float) -> str:
        return _n((x - ox) / PX_PER_INCH)

    def vy(y: float) -> str:
        return _n(page_h_in - ((y - oy) / PX_PER_INCH))

    sid = 0

    def node_shape(n: dict) -> str:
        nonlocal sid
        sid += 1
        shape_kind = n.get("shape") or "rectangle"
        cx, cy = n["x"], n["y"]
        w, h = n["w"], n["h"]
        s = f'<Shape ID="{sid}" NameU="Shape.{sid}" Type="Shape" LineStyle="0" FillStyle="0" TextStyle="0">'
        s += _cell("PinX", vx(cx)) + _cell("PinY", vy(cy))
        s += _cell("Width", _n(w / PX_PER_INCH)) + _cell("Height", _n(h / PX_PER_INCH))
        s += _cell("LineColor", n.get("stroke") or "#2563EB")
        s += _cell("LineWeight", _n((n.get("border") or 2) / 72.0))
        s += _cell("FillForegnd", n.get("fill") or "#FFFFFF") + _cell("FillBkgnd", "#FFFFFF")
        s += _cell("FillPattern", "0" if n.get("noFill") else "1")
        s += _node_geometry(shape_kind, w, h)
        if n.get("label"):
            s += f"<Text>{escape(str(n['label']))}</Text>"
        s += "</Shape>\n"
        return s

    def edge_shape(e: dict) -> str:
        nonlocal sid
        sid += 1
        by_id = {n["id"]: n for n in nodes}
        src = by_id.get(e.get("source"))
        tgt = by_id.get(e.get("target"))
        pts = e.get("points") or []
        if not pts and src and tgt:
            pts = [[src["x"], src["y"]], [tgt["x"], tgt["y"]]]
        if not pts:
            return ""
        x1, y1 = pts[0]
        s = f'<Shape ID="{sid}" NameU="Connector.{sid}" Type="Shape" LineStyle="0" FillStyle="0" TextStyle="0">'
        s += _cell("PinX", vx(x1)) + _cell("PinY", vy(y1))
        s += _cell("Width", "0") + _cell("Height", "0")
        s += _cell("LineColor", e.get("color") or "#C9C2B4")
        s += _cell("LineWeight", _n((e.get("width") or 2) / 72.0))
        if e.get("dashed"):
            s += _cell("LinePattern", "2")
        geo = '<Section N="Geometry" IX="0"><Cell N="NoFill" V="1"/><Cell N="NoLine" V="0"/>'
        geo += f'<Cell N="MoveTo" X="0" Y="0"/>'
        for px, py in pts[1:]:
            geo += f'<Cell N="LineTo" X="{_n((px - x1) / PX_PER_INCH)}" Y="{_n(-(py - y1) / PX_PER_INCH)}"/>'
        geo += "</Section>"
        s += geo
        if e.get("label"):
            s += f"<Text>{escape(str(e['label']))}</Text>"
        s += "</Shape>\n"
        return s

    body = "".join(node_shape(n) for n in nodes) + "".join(edge_shape(e) for e in edges)

    xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
    xml += _payload_comment(preview) + "\n"
    xml += '<VisioDocument xmlns="http://schemas.microsoft.com/office/visio/2012/main" '
    xml += 'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" Version="2012" xml:space="preserve">\n'
    xml += '<DocumentSettings><GlueSettings>9</GlueSettings><SnapSettings>65847</SnapSettings>'
    xml += '<SnapExtensions>31</SnapExtensions><SnapAngles>0;45;90;135;</SnapAngles>'
    xml += '<ProtectStyles>0</ProtectStyles><ProtectShapes>0</ProtectShapes><ProtectMasters>0</ProtectMasters>'
    xml += '<ProtectBkgnds>0</ProtectBkgnds><DynamicGridEnabled>1</DynamicGridEnabled>'
    xml += '<UsePageShapeSheet>0</UsePageShapeSheet></DocumentSettings>\n'
    xml += '<Colors/><FaceNames/><Masters/>\n<Pages>\n'
    xml += f'<Page ID="0" Name="{escape(title)}" NameU="Page-1">\n'
    xml += "<PageSheet>" + _cell("PageWidth", page_w) + _cell("PageHeight", page_h)
    xml += _cell("DrawingScale", "1") + _cell("Scale", "1") + _cell("PageScale", "1") + "</PageSheet>\n"
    xml += "<PageContents><Shapes>\n" + body + "</Shapes></PageContents>\n</Page>\n</Pages>\n</VisioDocument>"

    safe = "".join(c for c in title if c not in '\\/:*?"<>|').strip() or "diagram"
    return {"filename": f"{safe}.vdx", "content": xml, "mime": "application/xml"}
