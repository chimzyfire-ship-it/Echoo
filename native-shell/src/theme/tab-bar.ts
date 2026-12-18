import { Colors } from './tokens';

export function tabBarStyle(bottom: number) {
  return {
    backgroundColor: Colors.surface,
    borderTopColor: Colors.border,
    height: 60 + Math.max(bottom, 8),
    paddingTop: 7,
    paddingBottom: Math.max(bottom, 8),
  };
}
