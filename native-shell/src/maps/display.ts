// Full-screen keeps the native map mounted. The camera, selection and current
// search survive both the controls collapsing and a switch to the list.
export type Display = 'browse' | 'full' | 'quiet' | 'search';
export function displayAfter(
  mode: Display,
  action: 'expand' | 'pan' | 'tap' | 'search' | 'exit' | 'select' | 'back',
): Display {
  if (action === 'exit') return 'browse';
  if (action === 'expand') return 'full';
  if (mode === 'browse') return mode;
  if (action === 'back') return mode === 'search' ? 'full' : 'browse';
  if (action === 'search') return 'search';
  if (action === 'pan') return 'quiet';
  if (action === 'tap' && mode === 'full') return 'quiet';
  return 'full';
}
