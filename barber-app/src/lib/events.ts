// הודעה פשוטה בין מסכים: "הנתונים השתנו" (למשל העוזר שינה תור — היומן מתרענן)
const listeners = new Set<() => void>();

export function onDataChanged(fn: () => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

export function dataChanged() {
  listeners.forEach((fn) => fn());
}
