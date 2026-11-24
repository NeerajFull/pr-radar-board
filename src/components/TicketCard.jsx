import { memo } from 'react';
import { ExternalLink } from 'lucide-react';
import PrRow from '@/components/PrRow';

const TicketCard = ({ group, me, changed }) => (
  <section className="overflow-hidden rounded-xl border bg-card text-card-foreground shadow-xs">
    <header className="flex items-baseline gap-3 border-b bg-muted/50 px-4 py-2.5">
      {group.jiraUrl ? (
        <a href={group.jiraUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold whitespace-nowrap tabular-nums hover:underline">
          {group.key}
          <ExternalLink className="size-3 text-muted-foreground" />
        </a>
      ) : (
        <span className="font-semibold whitespace-nowrap">{group.key}</span>
      )}
      <span className="truncate text-sm text-muted-foreground">{group.title}</span>
    </header>
    <div className="divide-y divide-dashed">
      {group.rows.map((row, index) => (
        <PrRow key={row.url} row={row} index={index} me={me} highlighted={changed.has(row.url)} />
      ))}
    </div>
  </section>
);

export default memo(TicketCard);
