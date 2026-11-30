/**
 * Generador minimalista de documentos PDF 1.4 de página única a partir de bytes JPEG (/DCTDecode).
 * Ajusta el tamaño al ancho A4 (595.28 pt) con altura continua proporcional y límite seguro de 14400 pt.
 */

const PDF_A4_WIDTH_PT = 595.28;
const PDF_MAX_DIM_PT = 14400;

/**
 * Construye un archivo PDF binario válido (%PDF-1.4) que incrusta directamente una imagen JPEG.
 * @param {Uint8Array | ArrayBuffer} jpegInput - Bytes codificados de una imagen JPEG.
 * @param {number} pixelWidth - Ancho real en píxeles de la imagen.
 * @param {number} pixelHeight - Alto real en píxeles de la imagen.
 * @returns {Uint8Array} Bytes completos del PDF listo para descargar.
 */
export function buildSinglePagePdfFromJpeg(jpegInput, pixelWidth, pixelHeight) {
  const jpegBytes =
    jpegInput instanceof Uint8Array
      ? jpegInput
      : jpegInput instanceof ArrayBuffer
        ? new Uint8Array(jpegInput)
        : null;

  if (!jpegBytes || jpegBytes.length === 0) {
    throw new Error('Se requieren bytes JPEG válidos para generar el PDF');
  }
  if (!Number.isFinite(pixelWidth) || pixelWidth <= 0 || !Number.isFinite(pixelHeight) || pixelHeight <= 0) {
    throw new Error('Dimensiones de imagen inválidas para generar el PDF');
  }

  let pageW = PDF_A4_WIDTH_PT;
  let pageH = PDF_A4_WIDTH_PT * (pixelHeight / pixelWidth);

  if (pageH > PDF_MAX_DIM_PT) {
    const scale = PDF_MAX_DIM_PT / pageH;
    pageH = PDF_MAX_DIM_PT;
    pageW = pageW * scale;
  }
  if (pageW > PDF_MAX_DIM_PT) {
    const scale = PDF_MAX_DIM_PT / pageW;
    pageW = PDF_MAX_DIM_PT;
    pageH = pageH * scale;
  }

  const wStr = pageW.toFixed(2);
  const hStr = pageH.toFixed(2);
  const encoder = new TextEncoder();

  const chunks = [];
  let byteLength = 0;
  const pushBytes = (bytes) => {
    chunks.push(bytes);
    byteLength += bytes.length;
  };
  const pushAscii = (text) => pushBytes(encoder.encode(text));

  // Encabezado PDF 1.4 con bytes binarios de comentario según especificación
  pushAscii('%PDF-1.4\n');
  pushBytes(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

  const offsets = new Array(6).fill(0);

  // 1: Catalog
  offsets[1] = byteLength;
  pushAscii('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  // 2: Pages
  offsets[2] = byteLength;
  pushAscii('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n');

  // 3: Page
  offsets[3] = byteLength;
  pushAscii(
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${wStr} ${hStr}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n`,
  );

  // 4: Image XObject (JPEG directo vía DCTDecode)
  offsets[4] = byteLength;
  pushAscii(
    `4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${Math.round(pixelWidth)} /Height ${Math.round(pixelHeight)} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>\nstream\n`,
  );
  pushBytes(jpegBytes);
  pushAscii('\nendstream\nendobj\n');

  // 5: Content stream
  const contentStream = `q\n${wStr} 0 0 ${hStr} 0 0 cm\n/Im0 Do\nQ\n`;
  const contentBytes = encoder.encode(contentStream);
  offsets[5] = byteLength;
  pushAscii(`5 0 obj\n<< /Length ${contentBytes.length} >>\nstream\n`);
  pushBytes(contentBytes);
  pushAscii('endstream\nendobj\n');

  // Tabla xref
  const xrefOffset = byteLength;
  pushAscii('xref\n0 6\n');
  pushAscii('0000000000 65535 f \n');
  for (let i = 1; i <= 5; i++) {
    const offStr = String(offsets[i]).padStart(10, '0');
    pushAscii(`${offStr} 00000 n \n`);
  }

  pushAscii(`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`);

  const out = new Uint8Array(byteLength);
  let pos = 0;
  for (const chunk of chunks) {
    out.set(chunk, pos);
    pos += chunk.length;
  }
  return out;
}
