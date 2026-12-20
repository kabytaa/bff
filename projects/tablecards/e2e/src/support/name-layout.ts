import { expect, type Locator } from '@playwright/test';

// These examples use Garden Sage. Letter widths and space between the
// sprigs determine wrapping, so even a medium name can need two lines.
const gardenSageExamples = [
  { lines: ['Anaïs Dubois'], minimumSize: 22 },
  { lines: ['Alexandria Catherine', 'Montgomery-Sinclair'], minimumSize: 18 },
  { lines: ['Björn Hansen'], minimumSize: 22 },
  { lines: ['Olivia Rose', 'Bennett'], minimumSize: 22 },
  { lines: ['María Fernanda de', 'la Cruz Hernández'], minimumSize: 18 },
  { lines: ['José García'], minimumSize: 22 },
];

export const MIXED_EXAMPLE_NAMES = gardenSageExamples.map(({ lines }) =>
  lines.join(' '),
);

/** Checks actual SVG text, not a second call to the renderer under test. */
export async function expectExampleNameLayout(
  preview: Locator,
  names: readonly string[],
): Promise<string[]> {
  const text = await preview.locator('svg text').evaluateAll((elements) =>
    elements.map((element) => {
      const bounds = (element as SVGTextElement).getBBox();
      const style = getComputedStyle(element);
      return {
        text: element.textContent ?? '',
        size: Number(element.getAttribute('font-size')),
        inverted: element.hasAttribute('transform'),
        centerX: Number(element.getAttribute('x')),
        x: bounds.x,
        width: bounds.width,
        kerning: style.fontKerning,
        ligatures: style.fontVariantLigatures,
        rendering: style.textRendering.toLowerCase(),
        weight: style.fontWeight,
        letterSpacing: style.letterSpacing,
      };
    }),
  );
  const uprightLines: string[] = [];
  for (const name of names) {
    const lines = text.filter((line) => line.text && name.includes(line.text));
    const upright = lines.filter((line) => !line.inverted);
    const inverted = lines.filter((line) => line.inverted);
    const example = gardenSageExamples[MIXED_EXAMPLE_NAMES.indexOf(name)]!;
    expect(upright.map((line) => line.text)).toEqual(example.lines);
    expect(inverted.map((line) => line.text)).toEqual(example.lines);
    for (const line of lines) {
      expect(line.kerning).toBe('none');
      expect(line.ligatures).toBe('none');
      expect(line.rendering).toBe('geometricprecision');
      expect(line.weight).toBe('400');
      expect(line.letterSpacing).toBe('normal');
      expect(line.size).toBeGreaterThanOrEqual(example.minimumSize);
      expect(line.width).toBeLessThanOrEqual(204.5);
      expect(line.x).toBeGreaterThanOrEqual(line.centerX - 102.5);
      expect(line.x + line.width).toBeLessThanOrEqual(line.centerX + 102.5);
    }
    uprightLines.push(...upright.map((line) => line.text));
  }
  return uprightLines;
}
