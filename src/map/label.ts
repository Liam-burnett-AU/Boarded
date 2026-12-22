/** Draws a train number as a white tag, matching the mockups. */
export function trainLabel(text: string, colour: string, selected: boolean, ratio: number): ImageData {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  const font = '700 14px "Barlow", system-ui, sans-serif';
  context.font = font;
  const pad = selected ? 5 : 1;
  const width = Math.ceil(context.measureText(text).width) + 18 + pad * 2;
  const height = 28 + pad * 2;
  canvas.width = width * ratio;
  canvas.height = height * ratio;
  context.scale(ratio, ratio);

  const box = (inset: number, radius: number, fill: string) => {
    context.beginPath();
    context.roundRect(inset, inset, width - inset * 2, height - inset * 2, radius);
    context.fillStyle = fill;
    context.fill();
  };
  // a ring and a border, so the chosen train does not rely on colour alone
  if (selected) {
    box(0, 12, '#ffffff');
    box(3, 10, '#0b0c1e');
  }
  box(pad, 8, colour);
  box(pad + 3, 6, '#ffffff');
  context.font = font;
  context.fillStyle = '#14162f';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(text, width / 2, height / 2 + 1);
  return context.getImageData(0, 0, canvas.width, canvas.height);
}

/** A small square tag for a platform number. */
export function platformLabel(text: string, ratio: number): ImageData {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  const font = '700 12px "Barlow", system-ui, sans-serif';
  context.font = font;
  const size = Math.max(20, Math.ceil(context.measureText(text).width) + 10);
  canvas.width = size * ratio;
  canvas.height = 20 * ratio;
  context.scale(ratio, ratio);
  context.beginPath();
  context.roundRect(0.5, 0.5, size - 1, 19, 4);
  context.fillStyle = '#3d5c93';
  context.fill();
  context.strokeStyle = '#ffffff';
  context.stroke();
  context.font = font;
  context.fillStyle = '#ffffff';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(text, size / 2, 11);
  return context.getImageData(0, 0, canvas.width, canvas.height);
}
