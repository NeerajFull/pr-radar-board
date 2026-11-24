import { memo, useMemo } from 'react';
import { cn } from '@/lib/utils';
import { TONE_CLASSES } from '@/lib/format';

const chipClass = 'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm transition outline-offset-[-2px] focus-visible:outline-2';

const StatusFilter = ({ rows, value, onChange }) => {
  const statuses = useMemo(() => {
    const counts = new Map();
    for (const row of rows) {
      const entry = counts.get(row.status.key) ?? { ...row.status, count: 0 };
      entry.count += 1;
      counts.set(row.status.key, entry);
    }
    return [...counts.values()].sort((a, b) => a.rank - b.rank);
  }, [rows]);

  return (
    <div className="flex flex-wrap gap-2" role="toolbar" aria-label="Filter by status">
      <button type="button" aria-pressed={!value} onClick={() => onChange(null)} className={cn(chipClass, TONE_CLASSES.neutral, !value && 'outline-2 outline-current')}>
        All <b className="tabular-nums">{rows.length}</b>
      </button>
      {statuses.map((s) => (
        <button
          key={s.key}
          type="button"
          aria-pressed={value === s.key}
          onClick={() => onChange(value === s.key ? null : s.key)}
          className={cn(chipClass, TONE_CLASSES[s.tone], value === s.key && 'outline-2 outline-current')}
        >
          {s.label} <b className="tabular-nums">{s.count}</b>
        </button>
      ))}
    </div>
  );
};

export default memo(StatusFilter);
