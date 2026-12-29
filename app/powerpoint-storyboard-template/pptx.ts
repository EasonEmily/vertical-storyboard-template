import { strToU8, zipSync } from "fflate";

export type StorySlide = {
  shot: number;
  picture: string;
  review: string;
};

export const PPTX_MIME = "application/vnd.openxmlformats-officedocument.presentationml.presentation";

/** 7.5in by 13.333in. 6858000 / 12192000 = 9 / 16. */
export const SLIDE_CX = 6858000;
export const SLIDE_CY = 12192000;

const REL_NS = "http://schemas.openxmlformats.org/package/2006/relationships";
const OFFICE_REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

function escapeXml(value: string): string {
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function runProps(size: number, bold: boolean): string {
  return `<a:rPr lang="en-US" sz="${size}"${bold ? ` b="1"` : ""} dirty="0"><a:solidFill><a:srgbClr val="092F2B"/></a:solidFill><a:latin typeface="Arial"/><a:ea typeface="Arial"/><a:cs typeface="Arial"/></a:rPr>`;
}

function paragraphs(text: string, size: number, bold = false): string {
  const lines = text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").split(/\r?\n/);
  const body = lines.length ? lines : [""];
  return body.map((line) => {
    if (!line) return `<a:p><a:endParaRPr lang="en-US" sz="${size}"/></a:p>`;
    const space = /^\s|\s$/.test(line) ? ` xml:space="preserve"` : "";
    return `<a:p><a:r>${runProps(size, bold)}<a:t${space}>${escapeXml(line)}</a:t></a:r></a:p>`;
  }).join("");
}

function textBox(id: number, name: string, x: number, y: number, cx: number, cy: number, fill: string, body: string): string {
  return `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${escapeXml(name)}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:solidFill><a:srgbClr val="${fill}"/></a:solidFill><a:ln w="12700"><a:solidFill><a:srgbClr val="005548"/></a:solidFill></a:ln></p:spPr><p:txBody><a:bodyPr wrap="square" lIns="91440" tIns="45720" rIns="91440" bIns="45720" rtlCol="0" anchor="t"/><a:lstStyle/>${body}</p:txBody></p:sp>`;
}

function slideXml(slide: StorySlide): string {
  const label = `Shot ${String(slide.shot).padStart(2, "0")}`;
  const shapes = [
    textBox(2, "Shot number", 365760, 274320, 4206240, 640080, "E2F6EE", paragraphs(label, 3600, true)),
    textBox(3, "Frame ratio", 4754880, 274320, 1737360, 640080, "E2F6EE", paragraphs("9:16", 2800, true)),
    textBox(4, "Picture description", 365760, 1097280, 6126480, 6035040, "FFFFFF", paragraphs(slide.picture, 2000)),
    textBox(5, "Review note", 365760, 7315200, 6126480, 4572000, "FFF8F4", paragraphs("Review note - not for the camera", 1400, true) + paragraphs(slide.review, 1800)),
  ].join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:cSld><p:bg><p:bgPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:effectLst/></p:bgPr></p:bg><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>${shapes}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`;
}

function rels(entries: { id: string; type: string; target: string }[]): string {
  const body = entries.map((entry) => `<Relationship Id="${entry.id}" Type="${entry.type}" Target="${entry.target}"/>`).join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="${REL_NS}">${body}</Relationships>`;
}

const THEME = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Office Theme"><a:themeElements><a:clrScheme name="Office"><a:dk1><a:sysClr val="windowText" lastClr="000000"/></a:dk1><a:lt1><a:sysClr val="window" lastClr="FFFFFF"/></a:lt1><a:dk2><a:srgbClr val="092F2B"/></a:dk2><a:lt2><a:srgbClr val="E2F6EE"/></a:lt2><a:accent1><a:srgbClr val="005548"/></a:accent1><a:accent2><a:srgbClr val="48756B"/></a:accent2><a:accent3><a:srgbClr val="005548"/></a:accent3><a:accent4><a:srgbClr val="466B61"/></a:accent4><a:accent5><a:srgbClr val="8E1630"/></a:accent5><a:accent6><a:srgbClr val="A01840"/></a:accent6><a:hlink><a:srgbClr val="005548"/></a:hlink><a:folHlink><a:srgbClr val="8E1630"/></a:folHlink></a:clrScheme><a:fontScheme name="Office"><a:majorFont><a:latin typeface="Arial"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="Arial"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont></a:fontScheme><a:fmtScheme name="Office"><a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst><a:lnStyleLst><a:ln w="6350"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="12700"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="19050"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst><a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst><a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst></a:fmtScheme></a:themeElements><a:objectDefaults/><a:extraClrSchemeLst/></a:theme>`;

const SLIDE_MASTER = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:cSld><p:bg><p:bgPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:effectLst/></p:bgPr></p:bg><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr></p:spTree></p:cSld><p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst><p:txStyles><p:titleStyle><a:lvl1pPr><a:defRPr sz="3200"/></a:lvl1pPr></p:titleStyle><p:bodyStyle><a:lvl1pPr><a:defRPr sz="1800"/></a:lvl1pPr></p:bodyStyle><p:otherStyle><a:lvl1pPr><a:defRPr sz="1800"/></a:lvl1pPr></p:otherStyle></p:txStyles></p:sldMaster>`;

const SLIDE_LAYOUT = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" type="blank" preserve="1"><p:cSld name="Blank"><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr></p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`;

function contentTypes(count: number): string {
  const slides = Array.from({ length: count }, (_, index) => `<Override PartName="/ppt/slides/slide${index + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`).join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>${slides}<Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/><Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/><Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/><Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/></Types>`;
}

function presentationXml(count: number): string {
  const ids = Array.from({ length: count }, (_, index) => `<p:sldId id="${256 + index}" r:id="rId${index + 2}"/>`).join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst>${ids}</p:sldIdLst><p:sldSz cx="${SLIDE_CX}" cy="${SLIDE_CY}"/><p:notesSz cx="${SLIDE_CX}" cy="${SLIDE_CY}"/></p:presentation>`;
}

function coreXml(): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>PowerPoint Storyboard Template</dc:title><dc:subject>9:16 vertical storyboard</dc:subject><dc:creator>Vertical Storyboard Template</dc:creator><cp:lastModifiedBy>Vertical Storyboard Template</cp:lastModifiedBy><dcterms:created xsi:type="dcterms:W3CDTF">2026-12-29T00:00:00Z</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">2026-12-29T00:00:00Z</dcterms:modified></cp:coreProperties>`;
}

function appXml(count: number): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes"><Application>Microsoft Office PowerPoint</Application><Slides>${count}</Slides><PresentationFormat>9:16</PresentationFormat></Properties>`;
}

export function buildPptx(slides: readonly StorySlide[]): Uint8Array {
  const count = slides.length;
  const files: Record<string, Uint8Array> = {};
  const add = (path: string, xml: string) => {
    files[path] = strToU8(xml);
  };
  add("[Content_Types].xml", contentTypes(count));
  add("_rels/.rels", rels([
    { id: "rId1", type: `${OFFICE_REL}/officeDocument`, target: "ppt/presentation.xml" },
    { id: "rId2", type: `${REL_NS}/metadata/core-properties`, target: "docProps/core.xml" },
    { id: "rId3", type: `${OFFICE_REL}/extended-properties`, target: "docProps/app.xml" },
  ]));
  add("docProps/core.xml", coreXml());
  add("docProps/app.xml", appXml(count));
  add("ppt/presentation.xml", presentationXml(count));
  add("ppt/_rels/presentation.xml.rels", rels([
    { id: "rId1", type: `${OFFICE_REL}/slideMaster`, target: "slideMasters/slideMaster1.xml" },
    ...slides.map((_, index) => ({
      id: `rId${index + 2}`,
      type: `${OFFICE_REL}/slide`,
      target: `slides/slide${index + 1}.xml`,
    })),
  ]));
  add("ppt/slideMasters/slideMaster1.xml", SLIDE_MASTER);
  add("ppt/slideMasters/_rels/slideMaster1.xml.rels", rels([
    { id: "rId1", type: `${OFFICE_REL}/slideLayout`, target: "../slideLayouts/slideLayout1.xml" },
    { id: "rId2", type: `${OFFICE_REL}/theme`, target: "../theme/theme1.xml" },
  ]));
  add("ppt/slideLayouts/slideLayout1.xml", SLIDE_LAYOUT);
  add("ppt/slideLayouts/_rels/slideLayout1.xml.rels", rels([
    { id: "rId1", type: `${OFFICE_REL}/slideMaster`, target: "../slideMasters/slideMaster1.xml" },
  ]));
  add("ppt/theme/theme1.xml", THEME);
  slides.forEach((slide, index) => {
    const n = index + 1;
    add(`ppt/slides/slide${n}.xml`, slideXml(slide));
    add(`ppt/slides/_rels/slide${n}.xml.rels`, rels([
      { id: "rId1", type: `${OFFICE_REL}/slideLayout`, target: "../slideLayouts/slideLayout1.xml" },
    ]));
  });
  return zipSync(files);
}
