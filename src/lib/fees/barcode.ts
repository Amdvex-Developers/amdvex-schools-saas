/**
 * Pure TypeScript Code 128-B Barcode generator shared by HTML/SVG challan views and PDF renderer.
 */

export const CODE128_PATTERNS: readonly string[] = [
  "212222", "222122", "222221", "121223", "121322", "131222", "122213", "122312",
  "132212", "221213", "221312", "231212", "112232", "122132", "122231", "113222",
  "123122", "123221", "223211", "221132", "221231", "213212", "223112", "312131",
  "311222", "321122", "321221", "312212", "322112", "322211", "212123", "212321",
  "232121", "111323", "131123", "131321", "112313", "132113", "132311", "211313",
  "231113", "231311", "112133", "112331", "132131", "113123", "113321", "133121",
  "313121", "211331", "231131", "213113", "213311", "213131", "311123", "311321",
  "331121", "312113", "312311", "332111", "314111", "221411", "431111", "111224",
  "111422", "121124", "121421", "141122", "141221", "112214", "112412", "122114",
  "122411", "142112", "142211", "241211", "221114", "413111", "241112", "134111",
  "111242", "121142", "121241", "114212", "124112", "124211", "411212", "421112",
  "421211", "212141", "214121", "412121", "111143", "111341", "131141", "114113",
  "114311", "411113", "411311", "113141", "114131", "311141", "411131", "211412",
  "211214", "211232", "2331112",
];

const START_B_CODE = 104;
const STOP_CODE = 106;

export interface BarcodeBar {
  x: number;
  width: number;
}

export interface Code128Encoding {
  normalizedText: string;
  totalModules: number;
  bars: BarcodeBar[];
}

export function sanitizeCode128Text(input: string): string {
  const trimmed = input.trim();
  const safe = Array.from(trimmed)
    .map((ch) => {
      const code = ch.charCodeAt(0);
      return code >= 32 && code <= 126 ? ch : "-";
    })
    .join("");
  return safe.length > 0 ? safe : "CHALLAN";
}

export function encodeCode128B(input: string, quietModules = 10): Code128Encoding {
  const normalizedText = sanitizeCode128Text(input);
  const symbolValues: number[] = [START_B_CODE];
  let checksum = START_B_CODE;

  for (let i = 0; i < normalizedText.length; i++) {
    const val = normalizedText.charCodeAt(i) - 32;
    symbolValues.push(val);
    checksum += val * (i + 1);
  }

  symbolValues.push(checksum % 103);
  symbolValues.push(STOP_CODE);

  const bars: BarcodeBar[] = [];
  let cursor = quietModules;

  for (const codeVal of symbolValues) {
    const pattern = CODE128_PATTERNS[codeVal] ?? CODE128_PATTERNS[0];
    for (let idx = 0; idx < pattern.length; idx++) {
      const w = Number.parseInt(pattern[idx] ?? "1", 10);
      if (idx % 2 === 0) {
        bars.push({ x: cursor, width: w });
      }
      cursor += w;
    }
  }

  return {
    normalizedText,
    totalModules: cursor + quietModules,
    bars,
  };
}

export function renderCode128SvgDataUri(
  value: string,
  options: { height?: number; barColor?: string } = {}
): { svg: string; widthModules: number } {
  const encoded = encodeCode128B(value);
  const height = options.height ?? 44;
  const fill = options.barColor ?? "#0f172a";

  const rects = encoded.bars
    .map(
      (b) =>
        `<rect x="${b.x}" y="0" width="${b.width}" height="${height}" fill="${fill}" />`
    )
    .join("");

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${encoded.totalModules} ${height}" preserveAspectRatio="none" role="img" aria-label="Barcode ${encoded.normalizedText}">${rects}</svg>`;
  return { svg, widthModules: encoded.totalModules };
}

