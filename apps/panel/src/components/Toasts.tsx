import { AnimatePresence, motion } from 'motion/react';
import { X } from 'lucide-react';
import { useApp } from '../store';

export function Toasts() {
  const toasts = useApp((s) => s.toasts);
  const dismiss = useApp((s) => s.dismiss);

  return (
    <div role="status" aria-live="polite" className="pointer-events-none fixed bottom-4 left-1/2 z-[60] flex w-[min(92vw,420px)] -translate-x-1/2 flex-col gap-2">
      <AnimatePresence initial={false}>
        {toasts.map((toast) => (
          <motion.div
            key={toast.id}
            layout
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ type: 'spring', stiffness: 420, damping: 34 }}
            className="pointer-events-auto flex items-center justify-between gap-3 rounded-tile border border-line bg-surface px-3.5 py-2 text-xs hard-shadow"
          >
            <span className="flex items-center gap-2">
              <span className={`h-2 w-2 rounded-sm ${toast.tone === 'danger' ? 'bg-danger' : 'bg-accent'}`} />
              <span className={toast.tone === 'danger' ? 'text-danger' : 'text-ink'}>{toast.text}</span>
            </span>
            <button type="button" onClick={() => dismiss(toast.id)} aria-label="关闭提示" className="text-subtle hover:text-ink">
              <X size={13} />
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}