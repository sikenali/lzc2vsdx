"""VDX 导出（build_vdx）单元测试：预览数据 -> 可编辑 Visio VDX（Visio 2012 XML）。"""
import xml.etree.ElementTree as ET

import pytest

from c2vsdx.vdx_export import build_vdx

NS = {"v": "http://schemas.microsoft.com/office/visio/2012/main"}

PREVIEW = {
    "width": 10.0,
    "height": 8.0,
    "nodes": [
        {"id": "a", "label": "开始", "x": 1.0, "y": 1.0, "w": 1.5, "h": 0.6, "shape": "rectangle"},
        {"id": "b", "label": "判断", "x": 4.0, "y": 3.0, "w": 1.6, "h": 0.8, "shape": "diamond"},
        {"id": "c", "label": "结束", "x": 7.0, "y": 5.0, "w": 1.4, "h": 0.7, "shape": "ellipse"},
    ],
    "edges": [
        {"source": "a", "target": "b", "label": "是",
         "points": [[1.0, 1.0], [2.5, 2.0], [4.0, 3.0]], "dashed": False},
        {"source": "b", "target": "c", "label": "", "points": [], "dashed": True},
    ],
}


def _shapes(xml):
    return ET.fromstring(xml).findall(".//v:Shape", NS)


def test_build_vdx_returns_filename_mime_and_valid_xml():
    out = build_vdx(PREVIEW, "测试图")
    assert out["filename"] == "测试图.vdx"
    assert out["mime"] == "application/xml"
    assert "<?xml" in out["content"]
    assert "<VisioDocument" in out["content"]
    assert "<Page" in out["content"]
    # XML 必须可解析（合法 XML）
    ET.fromstring(out["content"])


def test_build_vdx_emits_shape_per_node_plus_connectors():
    xml = build_vdx(PREVIEW, "测试图")["content"]
    # 3 个节点 + 2 条连线
    assert len(_shapes(xml)) == 5


def test_build_vdx_node_geometry_and_coordinates():
    xml = build_vdx(PREVIEW, "测试图")["content"]
    root = ET.fromstring(xml)
    shapes = root.findall(".//v:Shape", NS)
    a = next(s for s in shapes if s.find(".//v:Text", NS) is not None
             and s.find(".//v:Text", NS).text == "开始")
    cells = {c.get("N"): c.get("V") for c in a.findall(".//v:Cell", NS)}
    # 尺寸 = 预览像素 / 96（1.5px -> 0.02in，0.6px -> 0.01in）
    assert float(cells["Width"]) == round(1.5 / 96, 2)
    assert float(cells["Height"]) == round(0.6 / 96, 2)
    # 位置为页面上合法英寸坐标（含边距偏移，恒 > 0）
    assert float(cells["PinX"]) > 0 and float(cells["PinY"]) > 0
    assert a.find(".//v:Text", NS) is not None
    assert a.find(".//v:Text", NS).text == "开始"


def test_build_vdx_diamond_and_ellipse_geometry():
    xml = build_vdx(PREVIEW, "测试图")["content"]
    root = ET.fromstring(xml)
    shapes = root.findall(".//v:Shape", NS)
    diamond = next(s for s in shapes if s.find(".//v:Text", NS) is not None
                   and s.find(".//v:Text", NS).text == "判断")
    # 菱形：MoveTo + 3 LineTo + 闭合 = 5 个几何 Cell
    geo_cells = diamond.findall(".//v:Section/v:Cell", NS)
    names = [c.get("N") for c in geo_cells]
    assert names.count("MoveTo") == 1
    assert names.count("LineTo") >= 3

    ellipse = next(s for s in shapes if s.find(".//v:Text", NS) is not None
                   and s.find(".//v:Text", NS).text == "结束")
    # 椭圆：Ellipse 几何段
    sections = [sec.get("N") for sec in ellipse.findall(".//v:Section", NS)]
    assert "Ellipse" in sections


def test_build_vdx_edge_uses_points_polyline():
    xml = build_vdx(PREVIEW, "测试图")["content"]
    root = ET.fromstring(xml)
    shapes = root.findall(".//v:Shape", NS)
    edge = next(s for s in shapes if s.get("NameU", "").startswith("Connector"))
    geo_cells = edge.findall(".//v:Section/v:Cell", NS)
    names = [c.get("N") for c in geo_cells]
    assert names.count("MoveTo") == 1
    # 3 个点 -> 2 段 LineTo
    assert names.count("LineTo") == 2


def test_build_vdx_empty_preview_is_valid():
    out = build_vdx({"width": 0, "height": 0, "nodes": [], "edges": []}, "空白")
    ET.fromstring(out["content"])
    assert "<Shape ID=" not in out["content"]
