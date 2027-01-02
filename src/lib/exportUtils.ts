import Papa from 'papaparse';
import type { ReceiptConfig } from './types';

export function exportCsv<T extends Record<string, unknown>>(filename: string, rows: T[]): void {
  const csv = Papa.unparse(rows);
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function importCsvFile<T extends Record<string, string>>(file: File): Promise<T[]> {
  return new Promise((resolve, reject) => {
    Papa.parse<T>(file, {
      header: true,
      skipEmptyLines: true,
      complete: (results) => resolve(results.data),
      error: (err) => reject(err),
    });
  });
}

export function exportJsonBackup(filename: string, payload: unknown): void {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.json') ? filename : `${filename}.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

const THERMAL_STYLE_ID = 'rp-thermal-dynamic-page-style';

function clampNum(value: number | undefined, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

export function printThermal58mm(config?: Partial<ReceiptConfig>): void {
  const paperWidth = clampNum(config?.paperWidthMm, 58, 48, 80);
  const printableWidth = clampNum(config?.printableWidthMm, 48, 38, paperWidth - 2);
  const marginTop = clampNum(config?.marginTopMm, 2, 0, 15);
  const marginRight = clampNum(config?.marginRightMm, 2, 0, 12);
  const marginBottom = clampNum(config?.marginBottomMm, 6, 0, 24);
  const marginLeft = clampNum(config?.marginLeftMm, 2, 0, 12);

  let styleEl = document.getElementById(THERMAL_STYLE_ID) as HTMLStyleElement | null;
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = THERMAL_STYLE_ID;
    document.head.appendChild(styleEl);
  }
  styleEl.textContent = `
@media print {
  @page {
    size: ${paperWidth}mm auto;
    margin: 0mm;
  }
  html, body.print-thermal-58 {
    width: ${paperWidth}mm !important;
    margin: 0 !important;
    padding: 0 !important;
    background: #ffffff !important;
    color: #000000 !important;
  }
  body.print-thermal-58 .thermal-receipt-58 {
    display: block !important;
    width: ${paperWidth}mm !important;
    max-width: ${paperWidth}mm !important;
    margin: 0 !important;
    padding: ${marginTop}mm ${marginRight}mm ${marginBottom}mm ${marginLeft}mm !important;
    box-sizing: border-box !important;
  }
  body.print-thermal-58 .thermal-receipt-58 > * {
    width: ${printableWidth}mm !important;
    max-width: 100% !important;
    margin-left: auto !important;
    margin-right: auto !important;
    padding: 0 !important;
    box-sizing: border-box !important;
  }
}`;

  const cleanup = () => {
    document.body.classList.remove('print-thermal-58');
    window.removeEventListener('afterprint', cleanup);
  };
  window.addEventListener('afterprint', cleanup);
  document.body.classList.add('print-thermal-58');

  window.requestAnimationFrame(() => {
    window.print();
    window.setTimeout(cleanup, 1200);
  });
}

export function downloadSilentPrintLauncher(appUrl: string): void {
  const safeUrl = appUrl.replace(/"/g, '').trim();
  const batLines = [
    '@echo off',
    'title RUBAIYA PHARMACY POS - Auto Silent Print Launcher',
    `set "APP_URL=${safeUrl}"`,
    'set "CHROME=%ProgramFiles%\\Google\\Chrome\\Application\\chrome.exe"',
    'if not exist "%CHROME%" set "CHROME=%ProgramFiles(x86)%\\Google\\Chrome\\Application\\chrome.exe"',
    'if not exist "%CHROME%" set "CHROME=%LocalAppData%\\Google\\Chrome\\Application\\chrome.exe"',
    'set "EDGE=%ProgramFiles(x86)%\\Microsoft\\Edge\\Application\\msedge.exe"',
    'if not exist "%EDGE%" set "EDGE=%ProgramFiles%\\Microsoft\\Edge\\Application\\msedge.exe"',
    'if exist "%CHROME%" (',
    '  start "" "%CHROME%" --app="%APP_URL%" --kiosk-printing --no-first-run',
    '  exit /b 0',
    ')',
    'if exist "%EDGE%" (',
    '  start "" "%EDGE%" --app="%APP_URL%" --kiosk-printing --no-first-run',
    '  exit /b 0',
    ')',
    'echo Chrome or Microsoft Edge was not found on this PC.',
    'pause',
  ];
  const blob = new Blob([batLines.join('\r\n')], { type: 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'Rubaiya-Pharmacy-POS-AutoPrint.bat';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
