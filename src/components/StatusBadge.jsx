import { memo } from 'react';
import { cn } from '@/lib/utils';
import { TONE_CLASSES } from '@/lib/format';

const StatusBadge = ({ status, className }) => (
  <span className={cn('inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap', TONE_CLASSES[status.tone], className)}>
    {status.label}
  </span>
);

export default memo(StatusBadge);
