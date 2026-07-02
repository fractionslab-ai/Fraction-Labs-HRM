from __future__ import annotations

import io
import re
from dataclasses import dataclass, field
from datetime import date, datetime
from html import escape as html_escape
from html import unescape
from html.parser import HTMLParser
from typing import Any

from docx import Document as DocxDocument
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.shared import Inches, Pt, RGBColor
from reportlab.lib.colors import HexColor
from reportlab.lib.enums import TA_CENTER, TA_JUSTIFY, TA_LEFT, TA_RIGHT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.lib.utils import ImageReader
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer

PLACEHOLDER_PATTERN = re.compile(r"{{\s*([a-zA-Z0-9_]+)\s*}}")

# Map browser font choices to PDF base-14 families and Word font names.
FACE_MAP = {
    "arial": ("Helvetica", "Arial"),
    "helvetica": ("Helvetica", "Arial"),
    "verdana": ("Helvetica", "Verdana"),
    "tahoma": ("Helvetica", "Tahoma"),
    "times": ("Times-Roman", "Times New Roman"),
    "times new roman": ("Times-Roman", "Times New Roman"),
    "georgia": ("Times-Roman", "Georgia"),
    "serif": ("Times-Roman", "Times New Roman"),
    "courier": ("Courier", "Courier New"),
    "courier new": ("Courier", "Courier New"),
    "monospace": ("Courier", "Courier New"),
}
# Legacy <font size="1..7"> -> points.
LEGACY_FONT_SIZES = {1: 8.0, 2: 10.0, 3: 12.0, 4: 14.0, 5: 18.0, 6: 24.0, 7: 34.0}
# reportlab ignores <b>/<i> when an explicit <font face> is set, so resolve the
# bold/italic PostScript variant by name. Keyed by base family then (bold, italic).
PDF_FONT_VARIANTS = {
    "Helvetica": {
        (0, 0): "Helvetica",
        (1, 0): "Helvetica-Bold",
        (0, 1): "Helvetica-Oblique",
        (1, 1): "Helvetica-BoldOblique",
    },
    "Times-Roman": {
        (0, 0): "Times-Roman",
        (1, 0): "Times-Bold",
        (0, 1): "Times-Italic",
        (1, 1): "Times-BoldItalic",
    },
    "Courier": {
        (0, 0): "Courier",
        (1, 0): "Courier-Bold",
        (0, 1): "Courier-Oblique",
        (1, 1): "Courier-BoldOblique",
    },
}
PDF_ALIGN = {"left": TA_LEFT, "center": TA_CENTER, "right": TA_RIGHT, "justify": TA_JUSTIFY}
DOCX_ALIGN = {
    "left": WD_ALIGN_PARAGRAPH.LEFT,
    "center": WD_ALIGN_PARAGRAPH.CENTER,
    "right": WD_ALIGN_PARAGRAPH.RIGHT,
    "justify": WD_ALIGN_PARAGRAPH.JUSTIFY,
}
BLOCK_TAGS = {"p", "div", "li", "h1", "h2", "h3", "h4", "blockquote"}


@dataclass
class RichRun:
    text: str
    bold: bool = False
    italic: bool = False
    underline: bool = False
    face: str | None = None
    size: float | None = None
    color: str | None = None


@dataclass
class RichBlock:
    align: str = "left"
    bullet: str | None = None
    heading: int = 0
    runs: list[RichRun] = field(default_factory=list)

MUTED_COLOR = HexColor("#64748b")

# Body font choices: stored value -> (reportlab font, Word font).
PDF_FONTS = {"Helvetica": "Helvetica", "Times-Roman": "Times-Roman", "Courier": "Courier"}
DOCX_FONTS = {"Helvetica": "Calibri", "Times-Roman": "Times New Roman", "Courier": "Courier New"}


def _hex(value: str | None) -> HexColor:
    try:
        return HexColor(value or "#1d4ed8")
    except Exception:
        return HexColor("#1d4ed8")


def extract_placeholders(text: str) -> list[str]:
    return sorted(set(PLACEHOLDER_PATTERN.findall(text)))


def replace_placeholders(text: str, context: dict[str, Any], *, html: bool = False) -> str:
    def replacement(match: re.Match[str]) -> str:
        key = match.group(1)
        if key not in context:
            return match.group(0)  # leave unknown placeholders untouched
        value = context.get(key)
        if value is None:
            rendered = ""  # empty candidate fields render blank, not "None"
        elif isinstance(value, date):
            rendered = value.strftime("%d %B %Y")
        else:
            rendered = str(value)
        return html_escape(rendered) if html else rendered

    return PLACEHOLDER_PATTERN.sub(replacement, text)


def _parse_style(style: str) -> dict[str, Any]:
    out: dict[str, Any] = {}
    for chunk in style.split(";"):
        if ":" not in chunk:
            continue
        key, _, val = chunk.partition(":")
        key, val = key.strip().lower(), val.strip().lower()
        if key == "font-weight" and (val == "bold" or (val.isdigit() and int(val) >= 600)):
            out["bold"] = True
        elif key == "font-style" and val == "italic":
            out["italic"] = True
        elif key == "text-decoration" and "underline" in val:
            out["underline"] = True
        elif key == "color":
            out["color"] = val
        elif key == "font-family":
            out["face"] = val.split(",")[0].strip().strip("'\"")
        elif key == "font-size":
            out["size"] = _parse_size(val)
        elif key == "text-align" and val in PDF_ALIGN:
            out["align"] = val
    return out


def _parse_size(raw: str | None) -> float | None:
    if not raw:
        return None
    match = re.match(r"([\d.]+)\s*(px|pt|em|rem)?", raw.strip())
    if not match:
        return None
    num = float(match.group(1))
    unit = match.group(2) or "px"
    if unit == "px":
        return round(num * 0.75, 1)
    if unit in ("em", "rem"):
        return round(num * 12, 1)
    return num


class _RichHTMLParser(HTMLParser):
    """Convert editor HTML into a list of RichBlock (align + styled runs)."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.blocks: list[RichBlock] = []
        self._runs: list[RichRun] = []
        self._align = "left"
        self._bullet: str | None = None
        self._heading = 0
        self._style_stack: list[dict[str, Any]] = []
        self._list_stack: list[list[Any]] = []

    def _merged(self) -> dict[str, Any]:
        merged: dict[str, Any] = {}
        for entry in self._style_stack:
            merged.update(entry)
        return merged

    def _flush(self) -> None:
        if self._runs:
            self.blocks.append(
                RichBlock(align=self._align, bullet=self._bullet, heading=self._heading,
                          runs=self._runs)
            )
        self._runs = []
        self._bullet = None
        self._heading = 0

    def handle_starttag(self, tag: str, attrs_list: list) -> None:
        attrs = {k.lower(): (v or "") for k, v in attrs_list}
        style = _parse_style(attrs.get("style", ""))
        if tag == "br":
            self._flush()
            return
        if tag in ("ul", "ol"):
            self._flush()
            self._list_stack.append([tag, 0])
            return
        if tag in BLOCK_TAGS:
            self._flush()
            self._align = style.get("align") or (attrs.get("align", "").lower() or "left")
            if self._align not in PDF_ALIGN:
                self._align = "left"
            if tag in ("h1", "h2", "h3", "h4"):
                self._heading = int(tag[1])
            if tag == "li" and self._list_stack:
                lst = self._list_stack[-1]
                if lst[0] == "ol":
                    lst[1] += 1
                    self._bullet = f"{lst[1]}."
                else:
                    self._bullet = "•"
            return
        # Inline styling tags
        entry: dict[str, Any] = {}
        if tag in ("b", "strong"):
            entry["bold"] = True
        elif tag in ("i", "em"):
            entry["italic"] = True
        elif tag in ("u", "ins"):
            entry["underline"] = True
        if tag == "font":
            if attrs.get("face"):
                entry["face"] = attrs["face"].split(",")[0].strip()
            if attrs.get("color"):
                entry["color"] = attrs["color"]
            if attrs.get("size"):
                try:
                    entry["size"] = LEGACY_FONT_SIZES.get(int(attrs["size"]))
                except ValueError:
                    entry["size"] = _parse_size(attrs["size"])
        entry.update(style)
        entry.pop("align", None)
        self._style_stack.append(entry)

    def handle_endtag(self, tag: str) -> None:
        if tag in ("ul", "ol"):
            self._flush()
            if self._list_stack:
                self._list_stack.pop()
        elif tag in BLOCK_TAGS:
            self._flush()
            self._align = "left"
        elif tag in ("b", "strong", "i", "em", "u", "ins", "font", "span", "a"):
            if self._style_stack:
                self._style_stack.pop()

    def handle_startendtag(self, tag: str, attrs: list) -> None:
        if tag == "br":
            self._flush()

    def handle_data(self, data: str) -> None:
        if not data:
            return
        if not data.strip() and not self._runs:
            return
        merged = self._merged()
        self._runs.append(
            RichRun(
                text=data,
                bold=bool(merged.get("bold")),
                italic=bool(merged.get("italic")),
                underline=bool(merged.get("underline")),
                face=merged.get("face"),
                size=merged.get("size"),
                color=merged.get("color"),
            )
        )

    def result(self) -> list[RichBlock]:
        self._flush()
        return self.blocks


def parse_rich_html(html: str) -> list[RichBlock]:
    parser = _RichHTMLParser()
    parser.feed(html or "")
    return parser.result()


def html_to_text(html: str) -> str:
    """Strip tags to plain text (for placeholder extraction / previews)."""
    if not html:
        return ""
    text = re.sub(r"<\s*br\s*/?>", "\n", html, flags=re.IGNORECASE)
    text = re.sub(r"</\s*(p|div|li|h[1-6])\s*>", "\n", text, flags=re.IGNORECASE)
    text = re.sub(r"<[^>]+>", "", text)
    return unescape(text).strip()


def _face_pdf(face: str | None, default: str) -> str:
    if not face:
        return default
    return FACE_MAP.get(face.strip().lower(), (default, ""))[0]


def _face_docx(face: str | None, default: str) -> str:
    if not face:
        return default
    mapped = FACE_MAP.get(face.strip().lower())
    return mapped[1] if mapped else face


def _pdf_run_markup(run: RichRun, default_face: str, force_bold: bool = False) -> str:
    text = html_escape(run.text)
    family = _face_pdf(run.face, default_face)
    variants = PDF_FONT_VARIANTS.get(family, PDF_FONT_VARIANTS["Helvetica"])
    face = variants[(1 if (run.bold or force_bold) else 0, 1 if run.italic else 0)]
    attrs = f' face="{face}"'
    if run.size:
        attrs += f' size="{run.size:g}"'
    if run.color:
        attrs += f' color="{html_escape(run.color, quote=True)}"'
    markup = f"<font{attrs}>{text}</font>"
    if run.underline:
        markup = f"<u>{markup}</u>"
    return markup


def _rich_pdf_story(blocks: list[RichBlock], base_style: ParagraphStyle, default_face: str) -> list:
    flow: list = []
    for block in blocks:
        if not block.runs:
            flow.append(Spacer(1, 6))
            continue
        markup = "".join(
            _pdf_run_markup(r, default_face, force_bold=bool(block.heading)) for r in block.runs
        )
        if block.bullet:
            markup = f"{block.bullet}&nbsp;&nbsp;{markup}"
        size = {1: 17.0, 2: 14.0, 3: 12.5}.get(block.heading, base_style.fontSize)
        style = ParagraphStyle(
            f"rich-{len(flow)}",
            parent=base_style,
            alignment=PDF_ALIGN.get(block.align, TA_LEFT),
            leftIndent=12 if block.bullet else 0,
            fontSize=size,
            leading=size * 1.55,
            spaceAfter=8,
        )
        flow.append(Paragraph(markup, style))
    return flow


def _rich_docx_body(document: DocxDocument, blocks: list[RichBlock], default_face: str) -> None:
    for block in blocks:
        paragraph = document.add_paragraph()
        paragraph.alignment = DOCX_ALIGN.get(block.align, WD_ALIGN_PARAGRAPH.LEFT)
        if block.bullet:
            paragraph.add_run(f"{block.bullet}  ")
        for run in block.runs:
            r = paragraph.add_run(run.text)
            r.bold = run.bold or bool(block.heading)
            r.italic = run.italic
            r.underline = run.underline
            r.font.name = _face_docx(run.face, default_face)
            if run.size:
                r.font.size = Pt(run.size + (2 if block.heading else 0))
            elif block.heading:
                r.font.size = Pt({1: 16, 2: 14, 3: 12.5}.get(block.heading, 12))
            if run.color:
                rgb = _rgb(run.color) if run.color.startswith("#") else None
                if rgb:
                    r.font.color.rgb = rgb


def extract_docx_text(content: bytes) -> str:
    document = DocxDocument(io.BytesIO(content))
    lines: list[str] = []
    for paragraph in document.paragraphs:
        lines.append(paragraph.text)
    for table in document.tables:
        for row in table.rows:
            lines.append(" | ".join(cell.text for cell in row.cells))
    return "\n".join(lines)


def _rgb(value: str | None) -> RGBColor:
    raw = (value or "#1d4ed8").lstrip("#")
    if len(raw) != 6:
        raw = "1d4ed8"
    return RGBColor(int(raw[0:2], 16), int(raw[2:4], 16), int(raw[4:6], 16))


def _add_docx_letterhead(document: DocxDocument, branding: dict[str, Any]) -> None:
    style = branding.get("letterhead_style", "modern")
    accent = _rgb(branding.get("accent_color"))
    logo = branding.get("logo")

    if logo:
        try:
            pic = document.add_paragraph()
            if style == "classic":
                pic.alignment = WD_ALIGN_PARAGRAPH.CENTER
            pic.add_run().add_picture(io.BytesIO(logo), width=Inches(1.6))
        except Exception:
            pass

    name = document.add_paragraph()
    if style == "classic":
        name.alignment = WD_ALIGN_PARAGRAPH.CENTER
    run = name.add_run(branding["company_name"])
    run.bold = True
    run.font.size = Pt(13 if style == "minimal" else 20)
    run.font.color.rgb = accent

    if style != "minimal" and branding.get("tagline"):
        tag = document.add_paragraph()
        if style == "classic":
            tag.alignment = WD_ALIGN_PARAGRAPH.CENTER
        t_run = tag.add_run(str(branding["tagline"]).upper())
        t_run.font.size = Pt(9)
        t_run.font.color.rgb = RGBColor(0x64, 0x75, 0x8B)

    contact_bits = [branding.get("address"), branding.get("email"), branding.get("phone"),
                    branding.get("website")]
    contact_text = "  |  ".join(b for b in contact_bits if b)
    if contact_text:
        contact = document.add_paragraph()
        if style == "classic":
            contact.alignment = WD_ALIGN_PARAGRAPH.CENTER
        c_run = contact.add_run(contact_text)
        c_run.font.size = Pt(8)
        c_run.font.color.rgb = RGBColor(0x64, 0x75, 0x8B)

    date_p = document.add_paragraph()
    date_p.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    date_p.add_run(datetime.now().strftime("%d %B %Y")).font.size = Pt(10)


def render_docx(
    template_content: bytes | None,
    body_text: str | None,
    context: dict[str, Any],
    branding: dict[str, Any] | None = None,
    body_html: str | None = None,
) -> bytes:
    if template_content:
        document = DocxDocument(io.BytesIO(template_content))
        for paragraph in document.paragraphs:
            for key, value in context.items():
                token = f"{{{{{key}}}}}"
                if token in paragraph.text:
                    paragraph.text = paragraph.text.replace(token, str(value))
        for table in document.tables:
            for row in table.rows:
                for cell in row.cells:
                    for key, value in context.items():
                        cell.text = cell.text.replace(f"{{{{{key}}}}}", str(value))
    else:
        document = DocxDocument()
        docx_font = DOCX_FONTS.get((branding or {}).get("body_font", "Helvetica"), "Calibri")
        if branding:
            _add_docx_letterhead(document, branding)
            document.add_paragraph()
        if body_html and body_html.strip():
            blocks = parse_rich_html(replace_placeholders(body_html, context, html=True))
            _rich_docx_body(document, blocks, docx_font)
        else:
            for line in (body_text or "").splitlines():
                paragraph = document.add_paragraph()
                run = paragraph.add_run(replace_placeholders(line, context))
                run.font.name = docx_font

    output = io.BytesIO()
    document.save(output)
    return output.getvalue()


def _draw_logo(canvas, logo: bytes, x: float, y: float, max_w: float, max_h: float,
               anchor: str = "sw") -> tuple[float, float]:
    image = ImageReader(io.BytesIO(logo))
    iw, ih = image.getSize()
    ratio = min(max_w / iw, max_h / ih)
    w, h = iw * ratio, ih * ratio
    dx = x - w / 2 if anchor == "s" else x
    canvas.drawImage(image, dx, y, width=w, height=h, mask="auto", preserveAspectRatio=True)
    return w, h


def render_pdf(
    body_text: str,
    context: dict[str, Any],
    branding: dict[str, Any],
    body_html: str | None = None,
) -> bytes:
    style = branding.get("letterhead_style", "modern")
    accent = _hex(branding.get("accent_color"))
    logo = branding.get("logo")
    company = branding["company_name"]
    tagline = branding.get("tagline") or ""
    address = branding.get("address") or ""
    email = branding.get("email") or ""
    phone = branding.get("phone") or ""
    website = branding.get("website") or ""
    body_font = PDF_FONTS.get(branding.get("body_font", "Helvetica"), "Helvetica")

    # Logo height (mm) chosen by the user; drives header height too.
    logo_h = max(8, min(48, int(branding.get("logo_scale") or 16))) if logo else 0

    if style == "classic":
        top_margin = (40 + logo_h) * mm if logo else 48 * mm
    else:
        top_margin = max(38 * mm, (24 + logo_h) * mm) if logo else 38 * mm

    def header_footer(canvas, doc) -> None:
        width, height = A4
        left = 24 * mm
        right = width - 24 * mm
        rule_y = height - top_margin + 8 * mm
        canvas.saveState()

        if style == "classic":
            cx = width / 2
            cursor = height - 14 * mm
            if logo:
                _draw_logo(canvas, logo, cx, cursor - logo_h * mm, 90 * mm, logo_h * mm, anchor="s")
                cursor -= (logo_h + 6) * mm
            canvas.setFillColor(accent)
            canvas.setFont("Helvetica-Bold", 17)
            canvas.drawCentredString(cx, cursor - 4 * mm, company)
            canvas.setFillColor(MUTED_COLOR)
            canvas.setFont("Helvetica", 8.5)
            sub = " · ".join(b for b in [address, phone, email] if b)
            if sub:
                canvas.drawCentredString(cx, cursor - 9 * mm, sub[:110])
            canvas.setStrokeColor(accent)
            canvas.setLineWidth(1.2)
            canvas.line(left, rule_y, right, rule_y)
        else:  # modern / minimal share a left-aligned header
            tx = left
            if logo:
                logo_bottom = rule_y + 4 * mm
                lw, _ = _draw_logo(canvas, logo, left, logo_bottom, 80 * mm, logo_h * mm)
                tx = left + lw + 5 * mm
                name_y = logo_bottom + (logo_h * mm) / 2 - 3
            else:
                name_y = rule_y + 6 * mm
            canvas.setFillColor(accent)
            canvas.setFont("Helvetica-Bold", 13 if style == "minimal" else 18)
            canvas.drawString(tx, name_y, company)
            if style != "minimal":
                canvas.setFillColor(MUTED_COLOR)
                canvas.setFont("Helvetica", 8.5)
                if tagline:
                    canvas.drawString(tx, name_y - 4.5 * mm, tagline.upper())
                if email:
                    canvas.drawRightString(right, name_y + 1 * mm, email)
                if phone:
                    canvas.drawRightString(right, name_y - 4 * mm, phone)
            canvas.setStrokeColor(accent if style != "minimal" else HexColor("#e2e8f0"))
            canvas.setLineWidth(1.2 if style != "minimal" else 0.8)
            canvas.line(left, rule_y, right, rule_y)

        # Footer (all styles)
        canvas.setStrokeColor(HexColor("#e2e8f0"))
        canvas.setLineWidth(0.8)
        canvas.line(left, 18 * mm, right, 18 * mm)
        canvas.setFillColor(MUTED_COLOR)
        canvas.setFont("Helvetica", 7.5)
        footer = " · ".join(b for b in [company, address] if b)
        canvas.drawString(left, 13.5 * mm, footer[:120])
        if website:
            canvas.drawString(left, 10 * mm, website)
        canvas.drawRightString(right, 10 * mm, f"Page {doc.page}")
        canvas.restoreState()

    output = io.BytesIO()
    document = SimpleDocTemplate(
        output,
        pagesize=A4,
        rightMargin=24 * mm,
        leftMargin=24 * mm,
        topMargin=top_margin,
        bottomMargin=24 * mm,
        title=f"{company} Document",
    )
    styles = getSampleStyleSheet()
    body_style = ParagraphStyle(
        "HRMBody",
        parent=styles["BodyText"],
        fontName=body_font,
        fontSize=10.5,
        leading=17,
        spaceAfter=8,
    )
    date_style = ParagraphStyle(
        "HRMDate",
        parent=styles["BodyText"],
        fontName="Helvetica",
        fontSize=10,
        textColor=MUTED_COLOR,
        alignment=TA_RIGHT,
        spaceAfter=14,
    )
    story = [Paragraph(datetime.now().strftime("%d %B %Y"), date_style)]
    if body_html and body_html.strip():
        html = replace_placeholders(body_html, context, html=True)
        story.extend(_rich_pdf_story(parse_rich_html(html), body_style, body_font))
    else:
        merged = replace_placeholders(body_text, context)
        for line in merged.splitlines():
            if not line.strip():
                story.append(Spacer(1, 6))
            else:
                story.append(Paragraph(line.replace("&", "&amp;"), body_style))
    document.build(story, onFirstPage=header_footer, onLaterPages=header_footer)
    return output.getvalue()
