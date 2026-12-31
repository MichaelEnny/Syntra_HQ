import type { ReactNode } from "react";

export function Section({
  id,
  title,
  intro,
  children,
}: {
  id: string;
  title: string;
  intro?: string;
  children: ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="px-4 py-20 sm:px-6">
      <div className="mx-auto flex max-w-5xl flex-col gap-10">
        <div className="landing-reveal flex max-w-2xl flex-col gap-3">
          <h2 id={`${id}-title`} className="text-3xl font-semibold tracking-tight sm:text-4xl">
            {title}
          </h2>
          {intro && <p className="text-muted">{intro}</p>}
        </div>
        {children}
      </div>
    </section>
  );
}
