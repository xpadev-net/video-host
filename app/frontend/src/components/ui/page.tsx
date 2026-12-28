import type { ReactNode } from "react";

type PageHeaderProps = {
  title: ReactNode;
  action?: ReactNode;
};

export function PageHeader({ title, action }: PageHeaderProps) {
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
      <h1 className="min-w-0 text-2xl font-bold text-foreground wrap-anywhere">
        {title}
      </h1>
      {action}
    </div>
  );
}

type PageStateProps = PageHeaderProps & {
  description?: ReactNode;
  icon?: ReactNode;
  alert?: boolean;
  standalone?: boolean;
};

export function PageState({
  title,
  description,
  action,
  icon,
  alert,
  standalone,
}: PageStateProps) {
  const Heading = standalone ? "h1" : "h2";
  return (
    <div
      className="mx-auto flex max-w-lg flex-col items-center px-4 py-12 text-center text-foreground wrap-anywhere"
      role={alert ? "alert" : undefined}
    >
      {icon && (
        <div aria-hidden="true" className="mb-5 text-muted-foreground">
          {icon}
        </div>
      )}
      <Heading
        className={standalone ? "text-2xl font-bold" : "text-lg font-semibold"}
      >
        {title}
      </Heading>
      {description && (
        <div className="mt-2 text-sm leading-relaxed text-muted-foreground text-balance">
          {description}
        </div>
      )}
      {action && (
        <div className="mt-6 flex flex-wrap justify-center gap-2">{action}</div>
      )}
    </div>
  );
}
