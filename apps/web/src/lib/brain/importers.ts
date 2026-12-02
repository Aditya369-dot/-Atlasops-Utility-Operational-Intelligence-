export type ParsedSheet = { name: string; columns: string[]; rows: number; sample: Record<string, unknown>[] };

/** Parses .xlsx/.xls/.csv in the browser with SheetJS. Nothing is uploaded. */
export async function parseWorkbook(data: ArrayBuffer): Promise<ParsedSheet[]> {
  const XLSX = await import("xlsx");
  const wb = XLSX.read(data, { type: "array", cellDates: true });
  return wb.SheetNames.slice(0, 12).map(name => {
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[name], { defval: null, raw: false });
    const header = (XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[name], { header: 1, range: 0 })[0] ?? []).map(String).filter(Boolean);
    return { name, columns: header.slice(0, 60), rows: rows.length, sample: rows.slice(0, 3) };
  }).filter(s => s.columns.length > 1 && !/^(readme|about|notes?)$/i.test(s.name));
}

/** Extracts plain text from a PDF in the browser with pdf.js. */
export async function pdfText(data: ArrayBuffer, maxPages = 12): Promise<string> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/pdf.worker.min.mjs`;
  const doc = await pdfjs.getDocument({ data }).promise;
  const parts: string[] = [];
  for (let i = 1; i <= Math.min(doc.numPages, maxPages); i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    parts.push(content.items.map(it => ("str" in it ? it.str : "")).join(" "));
  }
  return parts.join("\n");
}

export async function readFileText(file: File): Promise<string> {
  if (file.name.toLowerCase().endsWith(".pdf")) return pdfText(await file.arrayBuffer());
  return file.text();
}

export const samplePath = (name: string) => `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/samples/${name}`;
