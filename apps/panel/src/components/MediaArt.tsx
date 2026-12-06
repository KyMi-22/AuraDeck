import { Disc3 } from 'lucide-react';
import { artUrl } from '../lib/api';
import type { MediaInfo } from '../lib/types';

interface Props {
  media: MediaInfo | null;
  className?: string;
  iconSize?: number;
}

export function MediaArt({ media, className = '', iconSize = 22 }: Props) {
  const url = media ? artUrl(media.artRev) : null;
  if (!url) {
    return (
      <div className={`flex items-center justify-center border border-line bg-surface2 text-subtle ${className}`}>
        <Disc3 size={iconSize} strokeWidth={1.6} />
      </div>
    );
  }
  return <img src={url} alt={media?.album || '专辑封面'} className={`border border-line object-cover ${className}`} draggable={false} />;
}