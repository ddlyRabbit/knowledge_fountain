// Run with Node 24: node android/tests/pdf-ink.mjs
// Exercise the exact bundled PDF.js writer used by the native tablet bridge.
import assert from 'node:assert/strict';
import * as pdfjs from '../../vendor/pdfjs/pdf.min.mjs';
import { writeTabletInk, parsePdfPages, selectPdfPages } from '../../annotate.mjs';

pdfjs.GlobalWorkerOptions.workerSrc =
  new URL('../../vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).href;

function threePagePdf() {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R 4 0 R 5 0 R] /Count 3 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << >> >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << >> >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << >> >>',
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  objects.forEach((obj, i) => {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${obj}\nendobj\n`;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${offsets.length}\n0000000000 65535 f \n`;
  for (const offset of offsets.slice(1)) {
    pdf += `${String(offset).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new Blob([pdf], { type: 'application/pdf' });
}

async function annotations(blob) {
  const doc = await pdfjs.getDocument({ data: await blob.arrayBuffer() }).promise;
  try {
    return await Promise.all(Array.from({ length: doc.numPages }, async (_, i) =>
      (await (await doc.getPage(i + 1)).getAnnotations())
        .filter(ann => ann.subtype === 'Ink')));
  } finally {
    await doc.destroy();
  }
}

const source = threePagePdf();
const pen = { page: 2, points: [0.1, 0.2, 0.4, 0.5], width: 0.003, color: [33, 75, 203], opacity: 1 };
const highlight = { page: 3, points: [0.2, 0.3, 0.7, 0.3], width: 0.01, color: [255, 202, 0], opacity: 0.4 };
const output = await writeTabletInk(pdfjs, source, [pen, highlight], 'course.pdf');
assert.equal(output.name, 'course.pdf');
const result = await annotations(output);
assert.deepEqual(result.map(a => a.length), [0, 1, 1]);
for (const [actual, expected] of [[result[1][0].color, pen.color], [result[2][0].color, highlight.color]]) {
  assert.ok(expected.every((component, i) => Math.abs(actual[i] - component) <= 1));
}
assert.ok(result[1][0].hasAppearance && result[2][0].hasAppearance);
assert.deepEqual((await annotations(source)).map(a => a.length), [0, 0, 0]);
const reopened = await writeTabletInk(pdfjs, output, [{ ...pen, page: 1 }], 'course.pdf');
assert.deepEqual((await annotations(reopened)).map(a => a.length), [1, 1, 1]);
console.log('PASS: tablet pen and highlights survive PDF save/reopen and append to existing annotations.');

const removed=await writeTabletInk(pdfjs,output,[],'course.pdf',[{id:result[1][0].id,page:2}]);
assert.deepEqual((await annotations(removed)).map(a=>a.length),[0,0,1]);
const restored=await writeTabletInk(pdfjs,output,[{...pen,page:1}],'course.pdf',[{id:result[2][0].id,page:3}]);
assert.deepEqual((await annotations(restored)).map(a=>a.length),[1,1,0]);
console.log('PASS: deletion removes linked annotation refs without touching unrelated ink.');

// A pressure stroke's appearance must be a filled contour, independent
// of the centerline used by external editors.
const outlined={...pen,page:1,points:[.1,.2,.3,.2],outlines:[[.1,.19,.3,.18,.3,.22,.1,.21]]};
const annotated=await writeTabletInk(pdfjs,source,[outlined],"export.pdf");
const exported=await pdfjs.getDocument({data:await annotated.arrayBuffer()}).promise;
const exportedPage=await exported.getPage(1);
const [annotation]=await exportedPage.getAnnotations();
assert.equal(annotation.subtype,"Ink");
assert.equal(annotation.hasAppearance,true);
assert.ok((await exportedPage.getOperatorList()).fnArray.includes(pdfjs.OPS.fill));
await exported.destroy();

// Whole/current/selected export is exact, with no mutation of the original.
assert.equal(parsePdfPages(3,"all"),null);
assert.deepEqual(parsePdfPages(3,"3,1-2,2"),[1,2,3]);
for(const invalid of ["", "0", "4", "2-1", "1,foo", "1,,3", "-2", "1.5"])assert.throws(()=>parsePdfPages(3,invalid));
const subset=await selectPdfPages(output,[3]);
assert.match(subset.name,/-selected-pages\.pdf$/);
const subsetInk=await annotations(subset);
assert.deepEqual(subsetInk.map(a=>a.length),[1]);
assert.deepEqual([...subsetInk[0][0].color],[...result[2][0].color]);
assert.deepEqual((await annotations(output)).map(a=>a.length),[0,1,1]);
const vectorSubset=await selectPdfPages(annotated,[1]);
const vectorDoc=await pdfjs.getDocument({data:await vectorSubset.arrayBuffer()}).promise;
assert.equal(vectorDoc.numPages,1);
const vectorPage=await vectorDoc.getPage(1);
assert.equal((await vectorPage.getAnnotations())[0].hasAppearance,true);
assert.ok((await vectorPage.getOperatorList()).fnArray.includes(pdfjs.OPS.fill));
await vectorDoc.destroy();
// Internal link action must not drag an unselected page into a subset.
const {PDFDocument,PDFName,StandardFonts}=await import("../../vendor/pdf-lib.mjs");
const linked=await PDFDocument.create(),font=await linked.embedFont(StandardFonts.Helvetica);
const firstPage=linked.addPage(),privatePage=linked.addPage();
firstPage.drawText("Visible selected page",{x:20,y:40,font});
privatePage.drawText("Unselected confidential page",{x:20,y:40,font});
const link=linked.context.obj({Type:"Annot",Subtype:"Link",Rect:[20,30,120,50],Dest:[privatePage.ref,"Fit"]});
firstPage.node.addAnnot(linked.context.register(link));
const linkedFile=new File([await linked.save()],"linked.pdf",{type:"application/pdf"});
const selectedLink=await selectPdfPages(linkedFile,[1]);
const selectedDoc=await PDFDocument.load(await selectedLink.arrayBuffer());
assert.equal(selectedDoc.getPageCount(),1);
const {PDFArray,PDFDict}=await import("../../vendor/pdf-lib.mjs");
const copiedAnnots=selectedDoc.getPage(0).node.lookupMaybe(PDFName.of("Annots"),PDFArray);
assert.equal(copiedAnnots.lookupMaybe(0,PDFDict).has(PDFName.of("Dest")),false);
const selectedRender=await pdfjs.getDocument({data:await selectedLink.arrayBuffer()}).promise;
assert.equal(selectedRender.numPages,1);
assert.match((await (await selectedRender.getPage(1)).getTextContent()).items.map(x=>x.str).join(" "),/Visible selected page/);
await selectedRender.destroy();
console.log("PASS: exact selected PDF pages, vector pressure appearance, no mutation, internal destination removed.");
