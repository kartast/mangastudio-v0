'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { STAGES } from '@/stages/index';
import { Separator } from '@/components/ui/separator';

export function WizardHeader({ slug }: { slug: string }) {
  const pathname = usePathname();

  return (
    <header className="border-b bg-background sticky top-0 z-10">
      <div className="max-w-5xl mx-auto px-4 py-3 flex items-center gap-1">
        <Link href="/" className="text-sm font-semibold text-muted-foreground hover:text-foreground mr-4">
          MangaStudio
        </Link>
        <Separator orientation="vertical" className="h-4 mr-4" />
        {STAGES.map((stage, i) => {
          const href = `/${slug}/${stage.id}`;
          const active = pathname === href;
          return (
            <span key={stage.id} className="flex items-center gap-1">
              {i > 0 && <span className="text-muted-foreground text-xs">›</span>}
              <Link
                href={href}
                className={`text-sm px-2 py-1 rounded transition-colors ${
                  active ? 'bg-primary text-primary-foreground font-medium' : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {stage.title}
              </Link>
            </span>
          );
        })}
      </div>
    </header>
  );
}
