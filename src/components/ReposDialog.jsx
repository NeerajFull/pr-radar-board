import { memo, useState } from 'react';
import { ArrowDown, ArrowUp, Loader2, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { resolveRepo } from '@/lib/api';

const MAX_LABEL = 30;
const defaultLabel = (name) => name.split('/')[1];

const ReposDialog = ({ open, onOpenChange, repos, onChange }) => {
  const [repoInput, setRepoInput] = useState('');
  const [labelInput, setLabelInput] = useState('');
  const [error, setError] = useState('');
  const [adding, setAdding] = useState(false);

  const move = (from, to) => {
    const next = [...repos];
    [next[from], next[to]] = [next[to], next[from]];
    onChange(next);
  };

  const relabel = (index, label) => {
    onChange(repos.map((r, i) => (i === index ? { ...r, label: label.trim().slice(0, MAX_LABEL) || defaultLabel(r.name) } : r)));
  };

  const add = async (event) => {
    event.preventDefault();
    setAdding(true);
    setError('');
    try {
      const { name } = await resolveRepo(repoInput);
      if (repos.some((r) => r.name.toLowerCase() === name.toLowerCase())) throw new Error(`${name} is already added.`);
      onChange([...repos, { name, label: labelInput.trim().slice(0, MAX_LABEL) || defaultLabel(name) }]);
      setRepoInput('');
      setLabelInput('');
    } catch (e) {
      setError(e.message);
    } finally {
      setAdding(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Repositories</DialogTitle>
          <DialogDescription>
            PRs from these repositories show on your board: PRs you opened or are assigned to, and PRs you review. The order sets first, second, and so on inside each ticket. Saved in this browser.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-2">
          {repos.length === 0 && <p className="text-sm text-muted-foreground">No repositories added yet.</p>}
          {repos.map((repo, index) => (
            <div key={repo.name} className="grid grid-cols-[minmax(0,1fr)_8rem_auto] items-center gap-2">
              <code className="truncate text-sm" title={repo.name}>{index + 1}. {repo.name}</code>
              <Input defaultValue={repo.label} aria-label={`Label for ${repo.name}`} onBlur={(e) => relabel(index, e.target.value)} />
              <div className="flex gap-1">
                <Button variant="outline" size="icon" aria-label="Move up" disabled={index === 0} onClick={() => move(index, index - 1)}><ArrowUp /></Button>
                <Button variant="outline" size="icon" aria-label="Move down" disabled={index === repos.length - 1} onClick={() => move(index, index + 1)}><ArrowDown /></Button>
                <Button variant="outline" size="icon" aria-label={`Remove ${repo.name}`} onClick={() => onChange(repos.filter((_, i) => i !== index))}><Trash2 /></Button>
              </div>
            </div>
          ))}
        </div>
        <form onSubmit={add} className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_8rem_auto]">
          <Input required value={repoInput} onChange={(e) => setRepoInput(e.target.value)} placeholder="owner/name or GitHub link" aria-label="Repository" />
          <Input value={labelInput} onChange={(e) => setLabelInput(e.target.value)} placeholder="Label, e.g. Frontend" aria-label="Label" />
          <Button type="submit" disabled={adding}>
            {adding && <Loader2 className="animate-spin" />}
            Add
          </Button>
        </form>
        {error && <p className="text-sm text-destructive">{error}</p>}
      </DialogContent>
    </Dialog>
  );
};

export default memo(ReposDialog);
