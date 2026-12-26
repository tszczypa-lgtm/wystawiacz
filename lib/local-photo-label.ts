import { labelRequest, labelResult, labelSchema } from './label-ocr';

export class LocalLabelError extends Error {
  constructor(public code: 'lm_label_structure' | 'lm_label_lines' | 'lm_label_warnings' | 'lm_label_codes') { super(code); }
}
export function localLabelSpec(image: string, model: string) {
  const spec = labelRequest(image, model);
  // Match the existing validator; never change the cloud OCR contract.
  const schema = structuredClone(labelSchema);
  Object.assign(schema.properties.numbers.items.properties.number, {
    minLength: 3, maxLength: 80, pattern: '^[A-Za-z0-9][A-Za-z0-9 ./_-]{2,79}$',
  });
  Object.assign(schema.properties.warnings.items, { maxLength: 500 });
  return {
    instructions: spec.instructions + ' Return empty arrays when nothing can be read. Never use empty number strings, null placeholders or manufacturer names as part numbers. A number must include a visible digit. Every candidate must cite its original label line. Do not repair characters to satisfy the schema.',
    schema,
  };
}
export function localLabelResult(raw: unknown) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new LocalLabelError('lm_label_structure');
  const data = raw as Record<string, unknown>;
  if (!Array.isArray(data.numbers) || data.numbers.length > 12) throw new LocalLabelError('lm_label_structure');
  if (!Array.isArray(data.lines) || data.lines.length > 12 || data.lines.some(line => typeof line !== 'string' || line.length > 160)) throw new LocalLabelError('lm_label_lines');
  if (!Array.isArray(data.warnings) || data.warnings.length > 8 || data.warnings.some(warning => typeof warning !== 'string' || warning.length > 500)) throw new LocalLabelError('lm_label_warnings');
  if (!Array.isArray(data.codes) || data.codes.length > 3 || data.codes.some(code => !['barcode','qr','data_matrix'].includes(code))) throw new LocalLabelError('lm_label_codes');
  const numbers = data.numbers.filter(item => item && typeof item === 'object' && !Array.isArray(item)
    && typeof item.number === 'string' && /^[A-Za-z0-9][A-Za-z0-9 ./_-]{2,79}$/.test(item.number) && /\d/.test(item.number)
    && ['oem','supplier','unknown'].includes(item.kind) && ['clear','uncertain'].includes(item.legibility));
  const skipped = data.numbers.length - numbers.length;
  const warnings = skipped ? [`Pominieto ${skipped} nieprawidlowych wpisow OCR. Nie uzupelniano ani nie poprawiano numerow.`, ...data.warnings].slice(0,8) : data.warnings;
  // Grounding, separate-number checks and VIN rejection remain mandatory.
  return labelResult({ status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify({ lines: data.lines, numbers, codes: data.codes, warnings }) }] }] });
}
