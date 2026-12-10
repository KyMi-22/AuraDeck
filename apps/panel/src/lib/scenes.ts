/** A time window only takes effect when both ends are present. */
export function timeWindowIncomplete(start?: string | null, end?: string | null): boolean {
  return Boolean(start) !== Boolean(end);
}

/** Card label for a complete window; equal ends mean all day in the agent. */
export function timeWindowLabel(start?: string | null, end?: string | null): string {
  if (!start || !end) return '';
  return start === end ? '全天' : `${start}–${end}`;
}

export function sceneReasonLabel(reason?: string | null): string {
  switch (reason) {
    case 'process': return '进程启动';
    case 'fullscreen': return '全屏';
    case 'manual': return '手动';
    case 'refresh': return '配置更新';
    case 'process ended': return '进程结束';
    case 'gate ended': return '条件失效';
    case 'fullscreen ended': return '全屏结束';
    default: return reason ?? '—';
  }
}
