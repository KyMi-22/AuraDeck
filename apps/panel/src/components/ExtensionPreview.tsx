import { useLayoutEffect, useRef } from 'react';
import { ArrowLeft } from 'lucide-react';
import type { ExtensionManifest } from '../lib/types';
import { useApp } from '../store';
import { api } from '../lib/api';

const CALLABLE = ['state.read', 'media.control', 'volume.control', 'scenes.activate', 'shortcuts.run', 'qoder.read'] as const;

// Extensions follow the panel theme: the host resolves these tokens and pushes them in.
const THEME_TOKENS = [
  '--bg', '--surface', '--surface2', '--line', '--ink', '--muted', '--subtle',
  '--accent', '--accent-ink', '--accent2', '--accent3', '--warn', '--danger', '--ok',
] as const;

function readTheme() {
  const root = document.documentElement;
  const style = getComputedStyle(root);
  const tokens: Record<string, string> = {};
  for (const name of THEME_TOKENS) tokens[name] = style.getPropertyValue(name).trim();
  return { theme: root.dataset.theme ?? '', mode: root.dataset.mode ?? '', tokens };
}

interface Props {
  extension: ExtensionManifest | null;
  reloadKey?: number;
  fullscreen?: boolean;
  onClose: () => void;
}

export function ExtensionPreview({ extension, reloadKey = 0, fullscreen = false, onClose }: Props) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const themeKey = useRef('');

  // The sandboxed iframe can post before a passive effect runs; a layout effect
  // attaches the bridge before the frame document can execute.
  useLayoutEffect(() => {
    if (!extension) return;
    themeKey.current = '';
    const allowed = extension.permissions ?? [];
    const can = (permission: string) => allowed.includes(permission);
    const reply = (id: unknown, ok: boolean, payload: unknown) => {
      frameRef.current?.contentWindow?.postMessage(
        ok ? { type: 'auradeck:result', id, ok, data: payload } : { type: 'auradeck:result', id, ok, error: payload },
        '*',
      );
    };
    const pushTheme = () => {
      const snapshot = readTheme();
      const key = JSON.stringify(snapshot);
      if (key === themeKey.current) return;
      themeKey.current = key;
      frameRef.current?.contentWindow?.postMessage({ type: 'auradeck:theme', ...snapshot }, '*');
    };
    const send = () => {
      pushTheme();
      if (!can('state.read')) return;
      frameRef.current?.contentWindow?.postMessage(
        { type: 'auradeck:state', payload: useApp.getState().state },
        '*',
      );
    };
    const call = async (message: { id: unknown; method: string; params?: Record<string, unknown> }) => {
      const { id, method, params } = message;
      try {
        if (!CALLABLE.includes(method as never)) throw new Error('unknown method');
        if (!can(method)) throw new Error(`permission ${method} is required`);
        switch (method) {
          case 'state.read':
            reply(id, true, useApp.getState().state);
            break;
          case 'media.control': {
            const action = String(params?.action ?? '');
            if (!['playpause', 'next', 'prev'].includes(action)) throw new Error('unknown media action');
            await api.media(action as 'playpause' | 'next' | 'prev');
            reply(id, true, { ok: true });
            break;
          }
          case 'volume.control': {
            const level = params?.level == null ? undefined : Number(params.level);
            const muted = typeof params?.muted === 'boolean' ? params.muted : undefined;
            if (level == null && muted == null) throw new Error('level or muted is required');
            reply(id, true, await api.volume(level, muted));
            break;
          }
          case 'scenes.activate':
            await api.activate(String(params?.id ?? ''));
            reply(id, true, { ok: true });
            break;
          case 'shortcuts.run':
            await api.run(String(params?.id ?? ''));
            reply(id, true, { ok: true });
            break;
          case 'qoder.read':
            reply(id, true, await api.qoder());
            break;
        }
      } catch (error) {
        reply(id, false, error instanceof Error ? error.message : String(error));
      }
    };
    send();
    const timer = window.setInterval(send, 1000);
    const onMessage = (event: MessageEvent) => {
      if (event.data?.type === 'auradeck:ready') {
        // The first push can land before the frame exists; always re-send on ready.
        themeKey.current = '';
        send();
      }
      if (event.data?.type === 'auradeck:call') void call(event.data);
    };
    window.addEventListener('message', onMessage);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('message', onMessage);
    };
  }, [extension]);

  if (!extension) return null;

  // Extensions never get a title bar: the host only floats a back button over them.
  const backButton = (className: string) => (
    <button
      type="button"
      onClick={onClose}
      aria-label="返回"
      className={`z-10 flex items-center justify-center rounded-full border border-line bg-surface text-subtle shadow-lg transition-colors hover:text-ink ${className}`}
    >
      <ArrowLeft size={16} />
    </button>
  );

  const frame = (className: string) => (
    <iframe
      key={reloadKey}
      ref={frameRef}
      title={extension.name}
      src={`/extensions/${encodeURIComponent(extension.id)}/${extension.entry}`}
      sandbox="allow-scripts"
      className={`border-0 ${className}`}
    />
  );

  if (fullscreen) {
    return (
      <div className="fixed inset-0 z-50 bg-bg">
        {frame('h-full w-full')}
        {backButton('fixed right-3 top-3 h-10 w-10')}
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-bg p-5">
      <div className="relative flex max-h-full w-full max-w-[680px] flex-col overflow-hidden rounded-card border border-line bg-surface">
        {frame('h-[420px] w-full')}
        <p className="border-t border-line px-4 py-2 font-mono text-[10px] text-subtle">
          permissions: {extension.permissions.join(' · ') || 'none'} — sandboxed iframe, state only via postMessage
        </p>
        {backButton('absolute right-2 top-2 h-9 w-9')}
      </div>
    </div>
  );
}