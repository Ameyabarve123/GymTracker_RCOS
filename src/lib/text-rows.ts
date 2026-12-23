/** One printed line found by text recognition, with its place in the photo. */
export type TextLine = {
  text: string;
  left: number;
  top: number;
  right: number;
  bottom: number;
  /** Tilt in degrees, clockwise. */
  angle: number;
};

type Placed = { text: string; left: number; middle: number; height: number };

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

/**
 * Puts text back into the rows a person sees. Labels print the name on the left and the amount
 * far to the right ("Calories        230"), and text recognition returns those as separate pieces.
 */
export function toRows(lines: readonly TextLine[]): string[] {
  // Straighten a slightly tilted photo, or the right side drifts into the row above or below.
  const angles: number[] = [];
  for (const line of lines) {
    if (Math.abs(line.angle) <= 20) angles.push(line.angle);
  }
  const tilt = (median(angles) * Math.PI) / 180;

  const placed: Placed[] = [];
  for (const line of lines) {
    const centerX = (line.left + line.right) / 2;
    const centerY = (line.top + line.bottom) / 2;
    // A tilted line has a taller box than its letters, so take the tilt back out.
    const width = line.right - line.left;
    const height = Math.max(line.bottom - line.top - width * Math.abs(Math.sin(tilt)), 1);
    placed.push({
      text: line.text.trim(),
      left: line.left,
      middle: centerY * Math.cos(tilt) - centerX * Math.sin(tilt),
      height,
    });
  }
  placed.sort((a, b) => a.middle - b.middle);

  const rows: { middle: number; height: number; pieces: Placed[] }[] = [];
  for (const piece of placed) {
    if (!piece.text) continue;
    let home = null;
    let nearest = Infinity;
    for (const row of rows) {
      const distance = Math.abs(row.middle - piece.middle);
      // Same row when the middles are closer than half the smaller letters. A big calorie number
      // sits slightly off its word, which the larger height allows for.
      const reach = Math.min(row.height, piece.height) * 0.5 + Math.abs(row.height - piece.height) * 0.2;
      if (distance <= reach && distance < nearest) {
        home = row;
        nearest = distance;
      }
    }
    if (home) home.pieces.push(piece);
    else rows.push({ middle: piece.middle, height: piece.height, pieces: [piece] });
  }

  const result: string[] = [];
  for (const row of rows) {
    row.pieces.sort((a, b) => a.left - b.left);
    const words: string[] = [];
    for (const piece of row.pieces) words.push(piece.text);
    result.push(words.join(' '));
  }
  return result;
}
