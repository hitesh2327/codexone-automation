import { createEffect, createSignal, For, onCleanup, Show, type JSX } from "solid-js";
import { A, Navigate, useParams } from "@solidjs/router";
import { ArrowUpRight } from "lucide-solid";

import { Logo, Wordmark } from "@/components/logo";
import { LEGAL_BY_SLUG, LEGAL_DOCS, type Block } from "@/content/legal";
import { COMPANY, MISSING, POLICY_UPDATED } from "@/lib/company";
import { cn } from "@/lib/utils";

/** Running text with **bold** and [links](href): internal paths stay in the app, others open in a new tab. */
function Text(props: { children: string }) {
  const parts = () => props.children.split(/(\*\*[^*]+\*\*|\[[^\]]+ to be added\]|\[[^\]]+\]\([^)]*\))/g);

  return (
    <For each={parts()}>
      {(part) => {
        const bold = part.match(/^\*\*(.+)\*\*$/);
        if (bold) return <strong class="font-semibold text-foreground">{bold[1]}</strong>;
        if (/^\[[^\]]+ to be added\]$/.test(part)) return <mark class="rounded-[3px] bg-wait/10 px-1 text-wait">{part}</mark>;
        const link = part.match(/^\[([^\]]+)\]\(([^)]*)\)$/);
        if (!link) return <span>{part}</span>;
        const [, label, href] = link;
        const cls = "text-[var(--mint)] underline-offset-4 hover:underline focus-ring rounded-sm";
        if (href.startsWith("/")) return <A href={href} class={cls}>{label}</A>;
        return (
          <a href={href} class={cls} {...(href.startsWith("http") ? { target: "_blank", rel: "noreferrer" } : {})}>
            {label}{href.startsWith("http") && <ArrowUpRight aria-hidden class="ml-0.5 inline size-3 align-[-1px]" />}
          </a>
        );
      }}
    </For>
  );
}

function Body(props: { block: Block }) {
  if (typeof props.block === "string") return <p class="max-w-[68ch]"><Text>{props.block}</Text></p>;
  return (
    <ul class="grid max-w-[68ch] gap-2">
      <For each={props.block.list}>
        {(item) => (
          <li class="flex gap-3">
            <span aria-hidden class="mt-[0.6em] size-1.5 shrink-0 rounded-[1px] bg-[var(--mint)]" />
            <span><Text>{item}</Text></span>
          </li>
        )}
      </For>
    </ul>
  );
}

/**
 * The public legal pages (/legal/:slug), in Mintly's own palette like the other signed-out screens. A long page
 * read top to bottom, so: numbered sections and a side index (as on Profile), a narrow column for reading.
 */
export default function LegalPage() {
  const params = useParams();
  const slug = () => params.slug || "terms";
  const doc = () => LEGAL_BY_SLUG[slug()];
  const [active, setActive] = createSignal<string | undefined>(undefined);

  createEffect(() => {
    const currentDoc = doc();
    if (!currentDoc) return;
    setActive(currentDoc.sections[0]?.id);
    document.title = `${currentDoc.title} · ${COMPANY.product}`;
    window.scrollTo(0, 0);

    const io = new IntersectionObserver(
      (entries) => {
        const vis = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (vis) setActive(vis.target.id);
      },
      { rootMargin: "-15% 0px -70% 0px" }
    );

    currentDoc.sections.forEach((s) => {
      const el = document.getElementById(s.id);
      if (el) io.observe(el);
    });

    onCleanup(() => io.disconnect());
  });

  const num = (i: number) => String(i + 1).padStart(2, "0");

  return (
    <Show when={doc()} fallback={<Navigate href="/legal/terms" />}>
      {(currentDoc) => (
        <div class="mintly min-h-dvh bg-background">
          <header class="border-b">
            <div class="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-4 md:px-8">
              <A href="/login" class="flex items-center gap-2.5 rounded-md focus-ring" aria-label="Mintly, sign in">
                <Logo class="size-8" /><Wordmark class="text-lg" />
              </A>
              <A href="/login" class="inline-flex h-10 items-center rounded-md px-3 text-sm text-muted-foreground hover:text-foreground focus-ring">Sign in</A>
            </div>
          </header>

          <main class="mx-auto max-w-5xl px-4 py-8 md:px-8 md:py-12">
            <p class="label-mono">Legal · {COMPANY.legalName}</p>
            <h1 class="mt-3 font-heading text-[30px] leading-tight font-semibold tracking-tight md:text-[38px]">{currentDoc().title}</h1>
            <p class="mt-2 max-w-prose text-sm text-muted-foreground">{currentDoc().summary}</p>
            <p class="mt-3 font-mono text-[11px] tabular-nums text-muted-foreground">Last updated {POLICY_UPDATED}</p>
            <span aria-hidden class="mt-6 block h-[3px] w-10 bg-[var(--mint)]" />

            {MISSING.length > 0 && (
              <p role="note" class="mt-6 max-w-[68ch] border-l-[3px] border-wait bg-wait/10 px-3 py-2 text-sm">
                <span class="font-semibold text-wait">Draft.</span> A few company details are still being added (marked in
                brackets). This page becomes final once they are in place.
              </p>
            )}

            <div class="mt-10 grid gap-10 lg:grid-cols-[13rem_minmax(0,1fr)]">
              <nav aria-label="On this page" class="sticky top-8 hidden h-fit lg:block">
                <ul class="grid gap-1 border-l">
                  <For each={currentDoc().sections}>
                    {(s, i) => (
                      <li>
                        <a
                          href={`#${s.id}`}
                          aria-current={active() === s.id ? "true" : undefined}
                          class={cn(
                            "-ml-px flex items-baseline gap-3 border-l-2 py-1.5 pl-4 text-sm transition-colors duration-(--dur-fast) focus-ring",
                            active() === s.id ? "border-[var(--mint)] text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"
                          )}
                        >
                          <span class="font-mono text-[11px] tabular-nums">{num(i())}</span>{s.title}
                        </a>
                      </li>
                    )}
                  </For>
                </ul>
              </nav>

              <article class="grid gap-10 text-sm leading-relaxed text-foreground/85">
                <For each={currentDoc().sections}>
                  {(s, i) => (
                    <section id={s.id} aria-labelledby={`${s.id}-h`} class="scroll-mt-8 border-t pt-8 first:border-t-0 first:pt-0">
                      <header class="mb-4 flex items-start gap-4">
                        <span aria-hidden class="num-badge">{num(i())}</span>
                        <h2 id={`${s.id}-h`} class="pt-1 font-heading text-xl font-semibold tracking-tight text-foreground md:text-2xl">{s.title}</h2>
                      </header>
                      <div class="grid gap-3">
                        <For each={s.body}>
                          {(b) => <Body block={b} />}
                        </For>
                      </div>
                    </section>
                  )}
                </For>
              </article>
            </div>
          </main>

          <LegalFooter />
        </div>
      )}
    </Show>
  );
}

/** Links to every legal page; also used under the sign-in screens and on the Subscription page. */
export function LegalFooter(props: { className?: string }) {
  return (
    <footer class={cn("border-t", props.className)}>
      <div class="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-6 text-xs text-muted-foreground md:px-8">
        <p>{COMPANY.product} is a product of {COMPANY.legalName}.</p>
        <LegalLinks />
      </div>
    </footer>
  );
}

export function LegalLinks(props: { class?: string; className?: string }): JSX.Element {
  return (
    <nav aria-label="Legal" class={props.class || props.className}>
      <ul class="flex flex-wrap gap-x-4 gap-y-1">
        <For each={LEGAL_DOCS}>
          {(d) => (
            <li>
              <A href={`/legal/${d.slug}`} class="inline-flex min-h-6 items-center rounded-sm hover:text-foreground focus-ring">{d.title}</A>
            </li>
          )}
        </For>
      </ul>
    </nav>
  );
}
