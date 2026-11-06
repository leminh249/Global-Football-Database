import { PageHeader } from '../components/ui';

export interface PlaceholderPageProps {
  title: string;
}

export function PlaceholderPage({ title }: PlaceholderPageProps) {
  return (
    <div className="space-y-8">
      <PageHeader
        title={title}
        description="This surface is wired into the app shell. Its data views arrive in the next build steps."
      />
      <div className="rounded-xl border border-dashed border-[var(--border)] bg-[var(--surface)]/60 px-6 py-12 text-center">
        <p className="text-sm text-[var(--muted)]">Nothing to show here yet.</p>
      </div>
    </div>
  );
}
