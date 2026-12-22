/** A result that follows the slider in a straight line: `base` at zero, then `each` for one more. */
export interface SliderResult {
  name: string;
  base: number;
  each: number;
}

/** What a result says for a value. At most two decimals: more would claim a precision. */
export function resultAt({ base, each }: SliderResult, value: number): string {
  return (base + each * value).toLocaleString('en', { maximumFractionDigits: 2 });
}

/** The table that stands for the slider where nothing can be moved. */
export function sliderRows(values: number[], results: SliderResult[]): string[][] {
  return [...new Set(values)].map((value) => [
    value.toLocaleString('en'),
    ...results.map((result) => resultAt(result, value)),
  ]);
}
