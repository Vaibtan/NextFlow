/**
 * Tiny `clsx`-style class joiner. Filters falsy values and joins with a
 * single space. Pull-in clsx/tailwind-merge later if class collisions become
 * a problem; for now this keeps the dep graph small.
 */
export function cn(...inputs: Array<string | false | null | undefined>): string {
  return inputs.filter(Boolean).join(" ");
}
