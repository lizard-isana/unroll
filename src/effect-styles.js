function slide(axis, direction) {
  return (progress, distance = 40, unit = 'px') => ({
    opacity: progress,
    transform: `translate${axis}(${direction * distance * (1 - progress)}${unit})`,
  });
}

export const effectStyles = new Map([
  ['fade', progress => ({ opacity: progress })],
  ['slide-up', slide('Y', 1)],
  ['slide-down', slide('Y', -1)],
  ['slide-left', slide('X', 1)],
  ['slide-right', slide('X', -1)],
  ['scale-in', progress => ({ opacity: progress, transform: `scale(${1 - 0.2 * (1 - progress)})`, 'transform-origin': 'center' })],
  ['scale-out', progress => ({ opacity: progress, transform: `scale(${1 + 0.2 * (1 - progress)})`, 'transform-origin': 'center' })],
  ['blur', progress => ({ opacity: progress, filter: `blur(${8 * (1 - progress)}px)` })],
]);
