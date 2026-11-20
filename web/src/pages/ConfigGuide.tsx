import { createEffect, createMemo, For, Show } from "solid-js";
import { A, useLocation, useParams } from "@solidjs/router";
import { ArrowLeft, ArrowUpRight } from "lucide-solid";

import { AppShell } from "@/components/app-shell";
import { GuideBody, Unverified } from "@/components/config/parts";
import { PageHeader } from "@/components/page-header";
import { buttonVariants } from "@/components/ui/button";
import { errorAnchor } from "@/lib/config-format";
import { GLOSSARY, GUIDES, TROUBLESHOOTING, VERIFIED_ON } from "@/lib/config-guides";

const TOPICS = [
  ...GUIDES.map((g) => ({ id: g.id, label: g.title.replace(/ \(.*\)$/, "") })),
  { id: "errors", label: "Troubleshooting" },
  { id: "glossary", label: "Glossary" },
];

const GROUPS: [string, string][] = [
  ["verify", "General"],
  ["gemini", "Gemini"],
  ["telegram", "Telegram"],
  ["cloudinary", "Cloudinary"],
  ["github", "GitHub"],
  ["database", "Database & master key"],
];

function Index() {
  return (
    <ol class="grid border-t border-rule">
      <For each={GUIDES}>
        {(g, i) => (
          <li>
            <A href={`/config/guide/${g.id}`} class="grid grid-cols-[2.5rem_minmax(0,1fr)] gap-x-3 gap-y-1 border-b border-rule py-4 hover:bg-raised sm:grid-cols-[2.5rem_14rem_minmax(0,1fr)_auto] sm:items-baseline">
              <span class="numeral text-xs text-signal">{String(i() + 1).padStart(2, "0")}</span>
              <span class="font-medium">{g.title}</span>
              <span class="col-start-2 text-sm text-muted-foreground sm:col-start-3">{g.purpose}</span>
              <span class="col-start-2 font-mono text-[11px] text-muted-foreground sm:col-start-4">{g.minutes ? `~${g.minutes} min` : "at install"}</span>
            </A>
          </li>
        )}
      </For>
      <li>
        <A href="/config/guide/errors" class="grid grid-cols-[2.5rem_minmax(0,1fr)] gap-x-3 border-b border-rule py-4 hover:bg-raised">
          <span class="numeral text-xs text-signal">?</span>
          <span><span class="font-medium">Troubleshooting</span><span class="block text-sm text-muted-foreground">Every message a check can show, what causes it and the exact fix.</span></span>
        </A>
      </li>
    </ol>
  );
}

function Errors() {
  return (
    <div class="grid gap-12">
      <For each={GROUPS}>
        {([prefix, label]) => (
          <section aria-labelledby={`grp-${prefix}`}>
            <h2 id={`grp-${prefix}`} class="label-mono mb-3">{label}</h2>
            <div class="grid border-t border-rule">
              <For each={Object.entries(TROUBLESHOOTING).filter(([code]) => code.startsWith(`${prefix}.`))}>
                {([code, t]) => (
                  <article id={errorAnchor(code)} tabIndex={-1} class="scroll-mt-24 border-b border-rule py-5 target:bg-selected target:px-4">
                    <header class="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                      <h3 class="font-heading text-lg font-semibold">{t.title}</h3>
                      <code class="font-mono text-[11px] text-muted-foreground">{code}</code>
                    </header>
                    <p class="mt-1 max-w-prose text-sm text-muted-foreground">{t.cause}</p>
                    <ol class="mt-3 grid gap-1.5 text-sm">
                      <For each={t.fix}>
                        {(f, i) => (
                          <li class="flex gap-2.5">
                            <span class="numeral w-4 shrink-0 text-xs text-signal">{i() + 1}</span>{f}
                          </li>
                        )}
                      </For>
                    </ol>
                    <Show when={t.link}>
                      <p class="mt-2 text-sm">
                        <a href={t.link!.href} target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-0.5 text-primary underline-offset-4 hover:underline">
                          {t.link!.label}<ArrowUpRight class="size-3" aria-hidden="true" /><span class="sr-only"> (opens in a new tab)</span>
                        </a>
                      </p>
                    </Show>
                    <Show when={t.unverified}>
                      <Unverified why={t.unverified!} />
                    </Show>
                  </article>
                )}
              </For>
            </div>
          </section>
        )}
      </For>
    </div>
  );
}

function Glossary() {
  return (
    <dl class="grid border-t border-rule">
      <For each={GLOSSARY}>
        {(g) => (
          <div id={`term-${g.term.toLowerCase().replace(/[^a-z]+/g, "-")}`} class="grid gap-x-6 gap-y-1 border-b border-rule py-4 sm:grid-cols-[13rem_minmax(0,1fr)]">
            <dt class="font-medium">{g.term}</dt>
            <dd class="text-sm text-muted-foreground">{g.text}</dd>
          </div>
        )}
      </For>
    </dl>
  );
}

export default function ConfigGuidePage() {
  const params = useParams();
  const location = useLocation();
  const guide = createMemo(() => GUIDES.find((g) => g.id === params.topic));
  const title = createMemo(() => guide()?.title ?? (params.topic === "errors" ? "Troubleshooting" : params.topic === "glossary" ? "Glossary" : "Setup guide"));
  const lead = createMemo(() =>
    guide()
      ? `${guide()!.minutes ? `About ${guide()!.minutes} minutes.` : "Done when the app is installed."} Follow along in another tab.`
      : params.topic === "errors"
      ? "Every message a check can show: the cause, the exact fix, and the official page behind it."
      : params.topic === "glossary"
      ? "The words used on the Config page, in plain language."
      : "How to get each value, step by step, with links to the exact console pages. About 10 minutes for everything needed to generate."
  );

  createEffect(() => {
    if (!location.hash) { window.scrollTo({ top: 0 }); return; }
    const el = document.getElementById(decodeURIComponent(location.hash.slice(1)));
    if (el) { el.scrollIntoView({ block: "start" }); (el as HTMLElement).focus?.(); }
  });

  return (
    <AppShell>
      <div class="mx-auto grid max-w-[72rem] gap-8 px-4 py-6 md:px-8 md:py-9">
        <PageHeader
          index="05"
          eyebrow={<A href="/config" class="hover:text-foreground">Config</A>}
          title={title()}
          lead={lead()}
          actions={
            <A href="/config" class={buttonVariants({ variant: "outline", size: "sm" })}>
              <ArrowLeft class="mr-1 size-4" />Back to Config
            </A>
          }
        />
        <div class="grid gap-10 lg:grid-cols-[12rem_minmax(0,1fr)]">
          <nav aria-label="Guide topics" class="h-fit lg:sticky lg:top-8">
            <ul class="grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-4 lg:grid-cols-1 lg:border-l lg:border-rule">
              <li>
                <A
                  end
                  href="/config/guide"
                  activeClass="text-foreground lg:border-signal"
                  inactiveClass="text-muted-foreground hover:text-foreground lg:border-transparent"
                  class="block py-1.5 text-sm lg:-ml-px lg:border-l-2 lg:pl-4"
                >
                  Overview
                </A>
              </li>
              <For each={TOPICS}>
                {(t) => (
                  <li>
                    <A
                      href={`/config/guide/${t.id}`}
                      activeClass="text-foreground lg:border-signal"
                      inactiveClass="text-muted-foreground hover:text-foreground lg:border-transparent"
                      class="block py-1.5 text-sm lg:-ml-px lg:border-l-2 lg:pl-4"
                    >
                      {t.label}
                    </A>
                  </li>
                )}
              </For>
            </ul>
            <p class="mt-6 hidden text-xs leading-relaxed text-muted-foreground lg:block">
              Checked against the providers' official documentation on {VERIFIED_ON}. Consoles change; anything we couldn't confirm is tagged Unverified.
            </p>
          </nav>
          <div class="min-w-0">
            <Show
              when={guide()}
              fallback={
                <Show when={params.topic === "errors"} fallback={<Show when={params.topic === "glossary"} fallback={<Index />}><Glossary /></Show>}>
                  <Errors />
                </Show>
              }
            >
              <GuideBody guide={guide()!} />
            </Show>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
