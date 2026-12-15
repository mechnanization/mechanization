import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';

/** A card of «لوحة التحكم» that holds no chart: its title, one line saying what it counts, and the figures. */
export function DashboardCard({
  title,
  description,
  className,
  children,
}: {
  title: string;
  description: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <Card className={cn('min-w-0 space-y-4 p-4', className)}>
      <header className="space-y-1">
        <h3 className="font-semibold">{title}</h3>
        <p className="text-xs text-muted-foreground">{description}</p>
      </header>
      {children}
    </Card>
  );
}
