import { describe, expect, it } from 'vitest';
import { DEFAULT_ZOOM, MAX_ZOOM, MIN_ZOOM, clampZoom, parseZoomFile, stepZoom } from './zoom.js';

describe('zoom do app desktop', () => {
  it('padrão é 90% e valores inválidos voltam ao padrão', () => {
    expect(DEFAULT_ZOOM).toBe(0.9);
    expect(clampZoom('abc')).toBe(0.9);
    expect(clampZoom(0)).toBe(0.9);
    expect(clampZoom(-1)).toBe(0.9);
  });
  it('fica dentro dos limites e arredonda', () => {
    expect(clampZoom(5)).toBe(MAX_ZOOM);
    expect(clampZoom(0.1)).toBe(MIN_ZOOM);
    expect(clampZoom(0.8000001)).toBe(0.8);
  });
  it('anda de 10 em 10%', () => {
    expect(stepZoom(0.9, 1)).toBe(1);
    expect(stepZoom(0.9, -1)).toBe(0.8);
    expect(stepZoom(MAX_ZOOM, 1)).toBe(MAX_ZOOM);
  });
  it('lê o arquivo salvo', () => {
    expect(parseZoomFile('{"zoom":0.8}')).toBe(0.8);
    expect(parseZoomFile('')).toBe(0.9);
    expect(parseZoomFile('{quebrado')).toBe(0.9);
  });
});
