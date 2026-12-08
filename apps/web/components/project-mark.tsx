import { cn } from '@repo/ui/lib/utils';

export type ProjectMarkProject = {
  readonly key?: string | null;
  readonly name: string;
  readonly logo_url?: string | null;
  readonly logoUrl?: string | null;
};

type ProjectMarkProps = {
  readonly project: ProjectMarkProject | null | undefined;
  readonly className?: string;
  readonly sizeClassName?: string;
  /** `rounded` for backlog tiles; `circle` for collapsed sidebar switcher. */
  readonly shape?: 'rounded' | 'circle';
};

/** Compact project logo / key initials (plain img — avoids Avatar hydrate flicker). */
export function ProjectMark({
  project,
  className,
  sizeClassName = 'size-6',
  shape = 'rounded',
}: Readonly<ProjectMarkProps>) {
  if (!project) {
    return null;
  }

  const initials = (project.key || project.name).slice(0, 2).toUpperCase();
  const logoUrl = project.logoUrl ?? project.logo_url ?? null;
  const shapeClass = shape === 'circle' ? 'rounded-full' : 'rounded-md';
  const borderTone = shape === 'circle' ? 'border-primary/20' : 'border-border';

  if (logoUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- remote project logo URL
      <img
        src={logoUrl}
        alt=""
        title={project.name}
        className={cn(
          'shrink-0 border object-cover',
          shapeClass,
          borderTone,
          sizeClassName,
          shape === 'circle' && 'shadow-sm',
          className
        )}
      />
    );
  }

  return (
    <span
      title={project.name}
      className={cn(
        'bg-primary/10 text-primary flex shrink-0 items-center justify-center border text-[10px] font-bold',
        shapeClass,
        borderTone,
        sizeClassName,
        shape === 'circle' && 'shadow-sm',
        className
      )}
      aria-hidden
    >
      {initials}
    </span>
  );
}
