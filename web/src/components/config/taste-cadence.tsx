import { createEffect, createSignal, For, Show } from "solid-js";
import { useNavigate } from "@solidjs/router";
import {
  AlertCircle,
  Brain,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  LoaderCircle,
  Palette,
  Plus,
  RefreshCw,
  Rss,
  Save,
  Sliders,
  Sparkles,
  X,
} from "lucide-solid";
import { toast } from "solid-sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api, ApiError } from "@/lib/api";
import { useAuth, type CategoryConfig, type TopicSourceConfig, type User } from "@/lib/auth";
import { cn } from "@/lib/utils";

function InstagramIcon(props: { class?: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class={props.class || props.className}>
      <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
      <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
      <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
    </svg>
  );
}

function YoutubeIcon(props: { class?: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" class={props.class || props.className}>
      <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z" />
    </svg>
  );
}

const NICHE_GROUPS = [
  {
    label: "Tech & Dev",
    niches: [
      "AI & Machine Learning",
      "Software Engineering & Dev",
      "Cybersecurity & Cloud",
      "Fintech & Crypto",
      "Startup & Entrepreneurship",
      "Productivity & Tech Tools",
      "Design & UI/UX",
    ],
  },
  {
    label: "Food & Lifestyle",
    niches: [
      "Food & Cooking",
      "Travel & Adventure",
      "Fashion & Beauty",
      "Health & Wellness",
      "Fitness & Workout",
      "Home Decor & DIY",
      "Parenting & Family",
    ],
  },
  {
    label: "Education & Knowledge",
    niches: [
      "Science & Research",
      "History & Culture",
      "Mathematics & Logic",
      "Language Learning",
      "Kids & Education",
      "Books & Literature",
      "Personal Development",
    ],
  },
  {
    label: "Entertainment",
    niches: [
      "Gaming & Esports",
      "Movies & TV",
      "Music & Audio",
      "Comedy & Memes",
      "Sports & Athletes",
      "Photography & Art",
      "Animation & Cartoons",
    ],
  },
  {
    label: "Business & Finance",
    niches: [
      "Business & Entrepreneurship",
      "Personal Finance & Investing",
      "Marketing & Growth",
      "Real Estate",
      "Career & Job Search",
      "Freelancing & Creators",
    ],
  },
];

const TONES = [
  "Punchy & High Energy",
  "Educational & Insightful",
  "Authoritative & Deep",
  "Conversational & Friendly",
  "Provocative & Thought-Provoking",
  "Storytelling & Narrative",
  "Entertaining & Fun",
  "Inspirational & Motivational",
];

const CONTENT_TYPES = [
  "Educational & How-To",
  "Entertainment & Fun",
  "Inspirational & Motivational",
  "Tutorial & Walkthrough",
  "News & Commentary",
  "Product & Review",
  "Behind the Scenes",
];

const AESTHETICS = [
  "Dark Minimalist Luxury",
  "Cyberpunk Neon Glow",
  "Bright & Vibrant Energy",
  "Clean Modern Pastel",
  "Natural & Organic Warm",
  "High-Contrast Cinematic",
  "Playful & Colorful",
  "Retro Pixel / Terminal",
  "Editorial Typography",
];

const TEMPLATE_STYLES = [
  { value: "Technical Dark", label: "Animated Diagrams", desc: "Code & system diagrams — best for tech" },
  { value: "Minimal Clean", label: "Minimal Clean", desc: "Light cards, any niche" },
  { value: "Vibrant Lifestyle", label: "Vibrant Lifestyle", desc: "Warm & bright — food, travel, wellness" },
  { value: "Playful Colorful", label: "Playful & Colorful", desc: "Bold colors — kids, entertainment, gaming" },
];

const DEFAULT_SLOTS = ["10:00", "18:00", "14:00", "21:00"];

const DAYS_SHORT = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
const DAYS_LABEL: Record<string, string> = {
  mon: "Mon", tue: "Tue", wed: "Wed", thu: "Thu", fri: "Fri", sat: "Sat", sun: "Sun",
};
type DayKey = typeof DAYS_SHORT[number];
type WeeklySlots = Record<DayKey, string[] | null>;

function defaultWeeklySlots(slots: string[]): WeeklySlots {
  return Object.fromEntries(DAYS_SHORT.map((d) => [d, [...slots]])) as WeeklySlots;
}

function normalizeCategoryList(raw?: (string | CategoryConfig)[]): CategoryConfig[] {
  if (!Array.isArray(raw)) return [];
  const out: CategoryConfig[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    const cfg: CategoryConfig =
      typeof item === "string"
        ? { name: item.trim(), description: "", keywords: [], weight: 20, prompt_style: "" }
        : {
            name: String(item.name || "").trim(),
            description: item.description || "",
            keywords: Array.isArray(item.keywords) ? item.keywords : [],
            weight: typeof item.weight === "number" && item.weight >= 1 ? Math.min(100, Math.round(item.weight)) : 20,
            prompt_style: item.prompt_style || "",
          };
    if (!cfg.name || seen.has(cfg.name.toLowerCase())) continue;
    seen.add(cfg.name.toLowerCase());
    out.push(cfg);
  }
  return out;
}

type FeedTestPreview = {
  locator: string;
  resolved_url?: string;
  headlines?: { title: string; url: string; published?: string }[];
  error?: string;
};

export function TasteCadenceConfig(props: {
  isOnboarding?: boolean;
  onComplete?: () => void;
}) {
  const auth = useAuth();
  const navigate = useNavigate();

  const [niche, setNiche] = createSignal(auth.user()?.taste?.niche || "");
  const [categories, setCategories] = createSignal<CategoryConfig[]>(
    normalizeCategoryList(auth.user()?.taste?.categories)
  );
  const [expandedCategory, setExpandedCategory] = createSignal<string | null>(null);
  const [categoryInput, setCategoryInput] = createSignal("");
  const [categoriesLoading, setCategoriesLoading] = createSignal(false);
  const [categoriesReasoning, setCategoriesReasoning] = createSignal("");
  const [suggestedSubs, setSuggestedSubs] = createSignal<string[]>([]);

  const [sources, setSources] = createSignal<TopicSourceConfig[]>(
    Array.isArray(auth.user()?.taste?.sources) ? auth.user()!.taste!.sources! : []
  );
  const [sourceType, setSourceType] = createSignal<"rss" | "substack" | "reddit">("rss");
  const [sourceLocator, setSourceLocator] = createSignal("");
  const [sourceCategory, setSourceCategory] = createSignal("");
  const [testingSourceKey, setTestingSourceKey] = createSignal<string | null>(null);
  const [feedPreview, setFeedPreview] = createSignal<FeedTestPreview | null>(null);
  const [tone, setTone] = createSignal(auth.user()?.taste?.tone || "Educational & Insightful");
  const [contentType, setContentType] = createSignal(auth.user()?.taste?.content_type || "Educational & How-To");
  const [aesthetic, setAesthetic] = createSignal(auth.user()?.taste?.aesthetic || "Dark Minimalist Luxury");
  const [templateStyle, setTemplateStyle] = createSignal(auth.user()?.taste?.template_style || "Technical Dark");
  const [targetAudience, setTargetAudience] = createSignal(auth.user()?.taste?.target_audience || "");
  const [promptInstructions, setPromptInstructions] = createSignal(auth.user()?.taste?.prompt_instructions || "");

  const [platforms, setPlatforms] = createSignal<string[]>(
    auth.user()?.taste?.default_targets || ["ig", "yt"]
  );
  const [defaultLanguage, setDefaultLanguage] = createSignal<"en" | "hi">(
    auth.user()?.taste?.default_language === "hi" ? "hi" : "en"
  );
  const [defaultPostFormat, setDefaultPostFormat] = createSignal<"carousel" | "image_reel">(
    auth.user()?.taste?.default_post_format === "image_reel" ? "image_reel" : "carousel"
  );
  const [targetDuration, setTargetDuration] = createSignal<"16-20" | "20-25" | "25-30">(
    auth.user()?.taste?.target_duration === "16-20" || auth.user()?.taste?.target_duration === "25-30"
      ? auth.user()!.taste!.target_duration!
      : "20-25"
  );

  const [postsPerDay, setPostsPerDay] = createSignal<number>(
    auth.user()?.cadence?.posts_per_day || 2
  );
  const [slots, setSlots] = createSignal<string[]>(
    auth.user()?.cadence?.slots || ["10:00", "18:00"]
  );
  const [scheduleMode, setScheduleMode] = createSignal<"uniform" | "weekly" | "ai">(
    (auth.user()?.cadence?.schedule_mode as "uniform" | "weekly" | "ai") || "uniform"
  );
  const [weeklySlots, setWeeklySlots] = createSignal<WeeklySlots>(
    (auth.user()?.cadence?.weekly_slots as WeeklySlots) || defaultWeeklySlots(auth.user()?.cadence?.slots || ["10:00", "18:00"])
  );
  const [aiSchedule, setAiSchedule] = createSignal<Record<string, string[]>>(
    auth.user()?.cadence?.ai_schedule || {}
  );
  const [aiReasoning, setAiReasoning] = createSignal<string>("");
  const [aiLoading, setAiLoading] = createSignal(false);
  const [saving, setSaving] = createSignal(false);

  createEffect(() => {
    const u = auth.user();
    if (u?.taste) {
      if (u.taste.niche) setNiche(u.taste.niche);
      if (u.taste.categories) setCategories(normalizeCategoryList(u.taste.categories));
      if (u.taste.sources) setSources(u.taste.sources);
      if (u.taste.tone) setTone(u.taste.tone);
      if (u.taste.content_type) setContentType(u.taste.content_type);
      if (u.taste.aesthetic) setAesthetic(u.taste.aesthetic);
      if (u.taste.template_style) setTemplateStyle(u.taste.template_style);
      if (u.taste.target_audience) setTargetAudience(u.taste.target_audience);
      if (u.taste.prompt_instructions !== undefined) setPromptInstructions(u.taste.prompt_instructions);
      if (u.taste.default_targets) setPlatforms(u.taste.default_targets);
      if (u.taste.default_language === "en" || u.taste.default_language === "hi") setDefaultLanguage(u.taste.default_language);
      if (u.taste.default_post_format === "carousel" || u.taste.default_post_format === "image_reel") setDefaultPostFormat(u.taste.default_post_format);
      if (u.taste.target_duration === "16-20" || u.taste.target_duration === "20-25" || u.taste.target_duration === "25-30") setTargetDuration(u.taste.target_duration);
    }
    if (u?.cadence) {
      if (u.cadence.posts_per_day) setPostsPerDay(u.cadence.posts_per_day);
      if (u.cadence.slots) setSlots(u.cadence.slots);
      if (u.cadence.schedule_mode) setScheduleMode(u.cadence.schedule_mode as "uniform" | "weekly" | "ai");
      if (u.cadence.weekly_slots) setWeeklySlots(u.cadence.weekly_slots as WeeklySlots);
      if (u.cadence.ai_schedule) setAiSchedule(u.cadence.ai_schedule);
    }
  });

  function handlePostsPerDayChange(count: number) {
    setPostsPerDay(count);
    const newSlots = [...slots()];
    while (newSlots.length < count) newSlots.push(DEFAULT_SLOTS[newSlots.length] || "12:00");
    const resized = newSlots.slice(0, count);
    setSlots(resized);
    setWeeklySlots((prev) => {
      const next = { ...prev };
      for (const d of DAYS_SHORT) {
        const cur = next[d];
        if (cur === null) continue;
        const expanded = [...(cur || [])];
        while (expanded.length < count) expanded.push(DEFAULT_SLOTS[expanded.length] || "12:00");
        next[d] = expanded.slice(0, count);
      }
      return next;
    });
  }

  function handleWeeklySlotChange(day: DayKey, index: number, value: string) {
    setWeeklySlots((prev) => {
      const cur = prev[day] ? [...prev[day]!] : [...slots()];
      cur[index] = value;
      return { ...prev, [day]: cur };
    });
  }

  function toggleDayEnabled(day: DayKey) {
    setWeeklySlots((prev) => ({
      ...prev,
      [day]: prev[day] === null ? [...slots()] : null,
    }));
  }

  async function handleGetAiSuggestions() {
    setAiLoading(true);
    try {
      const result = await api<Record<string, string[] | string>>("/api/profile/suggest-schedule", { method: "POST" });
      const schedule: Record<string, string[]> = {};
      let reasoning = "";
      for (const [k, v] of Object.entries(result)) {
        if (k === "reasoning") { reasoning = v as string; continue; }
        if (Array.isArray(v)) schedule[k] = v;
      }
      setAiSchedule(schedule);
      setAiReasoning(reasoning);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not get AI suggestions. Make sure GEMINI_API_KEY is configured.");
    } finally {
      setAiLoading(false);
    }
  }

  function handleSlotTimeChange(index: number, value: string) {
    const next = [...slots()];
    next[index] = value;
    setSlots(next);
  }

  function togglePlatform(target: string) {
    setPlatforms((prev) =>
      prev.includes(target) ? prev.filter((p) => p !== target) : [...prev, target]
    );
  }

  async function handleSuggestCategories() {
    if (!niche().trim()) {
      toast.error("Set your niche first so AI knows what categories to suggest.");
      return;
    }
    setCategoriesLoading(true);
    try {
      const result = await api<{
        categories: string[];
        category_configs?: CategoryConfig[];
        suggested_subreddits?: string[];
        reasoning: string;
      }>("/api/profile/suggest-categories", {
        method: "POST",
        body: {
          niche: niche().trim(),
          content_type: contentType(),
          target_audience: targetAudience().trim(),
        },
      });
      if (result.category_configs && result.category_configs.length > 0) {
        setCategories(normalizeCategoryList(result.category_configs));
      } else {
        setCategories(normalizeCategoryList(result.categories));
      }
      setSuggestedSubs(result.suggested_subreddits || []);
      setCategoriesReasoning(result.reasoning);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not get suggestions. Make sure GEMINI_API_KEY is configured.");
    } finally {
      setCategoriesLoading(false);
    }
  }

  function handleAddCategory() {
    const val = categoryInput().trim();
    if (!val) return;
    if (categories().some((c) => c.name.toLowerCase() === val.toLowerCase())) {
      setCategoryInput("");
      return;
    }
    if (categories().length >= 12) {
      toast.error("Maximum 12 content pillars allowed.");
      return;
    }
    setCategories((prev) => [...prev, { name: val, description: "", keywords: [], weight: 20, prompt_style: "" }]);
    setCategoryInput("");
  }

  function handleRemoveCategory(catName: string) {
    setCategories((prev) => prev.filter((c) => c.name !== catName));
    if (expandedCategory() === catName) setExpandedCategory(null);
  }

  function handleUpdateCategory(catName: string, patch: Partial<CategoryConfig>) {
    setCategories((prev) => prev.map((c) => (c.name === catName ? { ...c, ...patch } : c)));
  }

  async function runSourceTest(type: "rss" | "substack" | "reddit", locator: string, key: string) {
    const trimmed = locator.trim();
    if (!trimmed) {
      toast.error("Enter a feed URL, Substack slug, or subreddit first.");
      return;
    }
    setTestingSourceKey(key);
    setFeedPreview(null);
    try {
      const res = await api<{
        ok: boolean;
        resolved_url: string;
        headlines: { title: string; url: string; published?: string }[];
      }>("/api/profile/sources/test", {
        method: "POST",
        body: { source_type: type, locator: trimmed },
      });
      setFeedPreview({
        locator: trimmed,
        resolved_url: res.resolved_url,
        headlines: res.headlines,
      });
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : "Could not fetch feed";
      setFeedPreview({ locator: trimmed, error: msg });
    } finally {
      setTestingSourceKey(null);
    }
  }

  function handleAddSource(overrideType?: "rss" | "substack" | "reddit", overrideLocator?: string) {
    const st = overrideType ?? sourceType();
    const raw = (overrideLocator ?? sourceLocator()).trim();
    if (!raw) return;
    const normalizedLoc = st === "reddit" ? raw.replace(/^\/?r\//, "") : raw;
    if (sources().some((s) => s.source_type === st && s.locator.toLowerCase() === normalizedLoc.toLowerCase())) {
      if (!overrideLocator) setSourceLocator("");
      return;
    }
    setSources((prev) => [
      ...prev,
      {
        source_type: st,
        locator: normalizedLoc,
        category: overrideLocator ? "" : sourceCategory(),
        enabled: true,
      },
    ]);
    if (!overrideLocator) {
      setSourceLocator("");
      setSourceCategory("");
    }
  }

  function handleRemoveSource(st: string, locator: string) {
    setSources((prev) => prev.filter((s) => !(s.source_type === st && s.locator === locator)));
  }

  function handleToggleSource(st: string, locator: string) {
    setSources((prev) =>
      prev.map((s) => (s.source_type === st && s.locator === locator ? { ...s, enabled: s.enabled === false } : s))
    );
  }

  async function handleSave(completeOnboarding = false) {
    if (platforms().length === 0) {
      toast.error("Please select at least one publishing platform (Instagram or YouTube).");
      return;
    }

    setSaving(true);
    const payload = {
      taste: {
        niche: niche(),
        categories: categories().length > 0 ? categories() : undefined,
        sources: sources(),
        tone: tone(),
        content_type: contentType(),
        aesthetic: aesthetic(),
        template_style: templateStyle(),
        target_audience: targetAudience(),
        prompt_instructions: promptInstructions(),
        default_targets: platforms(),
        default_language: defaultLanguage(),
        default_post_format: defaultPostFormat(),
        target_duration: targetDuration(),
      },
      cadence: {
        posts_per_day: postsPerDay(),
        slots: slots(),
        schedule_mode: scheduleMode(),
        weekly_slots: scheduleMode() === "weekly" ? weeklySlots() : undefined,
        ai_schedule: scheduleMode() === "ai" ? aiSchedule() : undefined,
      },
      config_completed: completeOnboarding ? true : auth.user()?.config_completed ?? true,
    };

    try {
      const updated = await api<User>("/api/profile", {
        method: "PATCH",
        body: payload,
      });
      auth.patchUser({
        taste: updated.taste,
        cadence: updated.cadence,
        config_completed: updated.config_completed,
      });
      toast.success(
        completeOnboarding
          ? "🎉 Setup complete! Welcome to your dashboard."
          : "Taste & Cadence preferences saved successfully."
      );
      if (completeOnboarding) {
        if (props.onComplete) props.onComplete();
        navigate("/dashboard");
      }
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Failed to save preferences");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section class="grid gap-8 border-t border-rule pt-8" id="taste-cadence">
      <header class="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div class="flex items-center gap-2">
            <span class="num-badge">00</span>
            <h2 class="font-heading text-2xl font-semibold tracking-tight">
              Content Taste, Platforms & Publishing Cadence
            </h2>
          </div>
          <p class="mt-1 max-w-2xl text-sm text-muted-foreground">
            Configure your AI persona, aesthetic style, target social destinations, and daily posting frequency.
          </p>
        </div>
        <Show when={props.isOnboarding}>
          <span class="rounded-full bg-signal/20 px-3 py-1 text-xs font-semibold text-signal">
            Step 1: Required Onboarding
          </span>
        </Show>
      </header>

      <div class="grid gap-8 lg:grid-cols-2">
        {/* Card 1: Taste & Style */}
        <div class="grid content-start gap-6 rounded-xl border border-border bg-raised/40 p-6 backdrop-blur">
          <div class="flex items-center gap-2.5 font-heading text-lg font-semibold">
            <Palette class="size-5 text-primary" />
            <span>Content Taste & Style Persona</span>
          </div>

          {/* Niche */}
          <div class="grid gap-2">
            <label class="text-xs font-medium text-muted-foreground">Primary Niche / Subject</label>
            <div class="grid gap-2">
              <For each={NICHE_GROUPS}>
                {(group) => (
                  <div class="grid gap-1">
                    <span class="text-xs text-muted-foreground/60">{group.label}</span>
                    <div class="flex flex-wrap gap-1.5">
                      <For each={group.niches}>
                        {(n) => (
                          <button
                            type="button"
                            onClick={() => setNiche(n)}
                            class={cn(
                              "rounded-md border px-2.5 py-1 text-xs transition-colors",
                              niche() === n
                                ? "border-primary bg-primary/10 font-medium text-foreground"
                                : "border-border bg-background/50 text-muted-foreground hover:bg-raised hover:text-foreground"
                            )}
                          >
                            {n}
                          </button>
                        )}
                      </For>
                    </div>
                  </div>
                )}
              </For>
            </div>
            <Input
              value={niche()}
              onInput={(e) => setNiche(e.currentTarget.value)}
              placeholder="Or type a custom niche (e.g. Vegan Recipes, Anime, Real Estate India)"
              class="mt-1 h-9 text-sm"
            />
          </div>

          {/* Content Type */}
          <div class="grid gap-2">
            <label class="text-xs font-medium text-muted-foreground">Content Type</label>
            <div class="flex flex-wrap gap-1.5">
              <For each={CONTENT_TYPES}>
                {(ct) => (
                  <button
                    type="button"
                    onClick={() => setContentType(ct)}
                    class={cn(
                      "rounded-md border px-2.5 py-1 text-xs transition-colors",
                      contentType() === ct
                        ? "border-primary bg-primary/10 font-medium text-foreground"
                        : "border-border bg-background/50 text-muted-foreground hover:bg-raised hover:text-foreground"
                    )}
                  >
                    {ct}
                  </button>
                )}
              </For>
            </div>
          </div>

          {/* Content Categories & Weights */}
          <div class="grid gap-2.5">
            <div class="flex items-center justify-between">
              <label class="text-xs font-medium text-muted-foreground">Content Pillars & Weights</label>
              <button
                type="button"
                onClick={handleSuggestCategories}
                disabled={categoriesLoading()}
                class="flex items-center gap-1.5 rounded-md border border-primary/40 bg-primary/5 px-2.5 py-1 text-xs font-medium text-primary transition-colors hover:bg-primary/10 disabled:opacity-50"
              >
                <Show when={categoriesLoading()} fallback={<Sparkles class="size-3.5" />}>
                  <LoaderCircle class="size-3.5 animate-spin" />
                </Show>
                {categories().length ? "Re-suggest" : "AI Suggest"}
              </button>
            </div>
            <p class="text-[11px] text-muted-foreground/70">
              Adjust pillar weights (%) to control rotation frequency, and expand any pillar to set description, keywords, or prompt style.
            </p>
            <Show
              when={categories().length > 0}
              fallback={
                <p class="rounded-md border border-dashed border-border/60 px-4 py-3 text-center text-xs text-muted-foreground">
                  No categories set — click "AI Suggest" or add manually below.
                </p>
              }
            >
              <div class="grid gap-2">
                {(() => {
                  const totalWeight = () => categories().reduce((sum, c) => sum + Math.max(1, c.weight), 0) || 1;
                  return (
                    <For each={categories()}>
                      {(cat) => {
                        const pct = () => Math.round((Math.max(1, cat.weight) / totalWeight()) * 100);
                        const isOpen = () => expandedCategory() === cat.name;

                        return (
                          <div class="grid gap-2 rounded-lg border border-border bg-background/50 p-2.5">
                            <div class="flex flex-wrap items-center justify-between gap-2">
                              <div class="flex items-center gap-2">
                                <span class="text-xs font-semibold text-foreground">{cat.name}</span>
                                <span class="rounded bg-primary/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-primary">
                                  {pct()}%
                                </span>
                              </div>
                              <div class="flex items-center gap-2">
                                <input
                                  type="range"
                                  min={1}
                                  max={100}
                                  aria-label={`${cat.name} weight`}
                                  value={cat.weight}
                                  onInput={(e) => handleUpdateCategory(cat.name, { weight: Number(e.currentTarget.value) || 1 })}
                                  class="h-1.5 w-24 accent-primary cursor-pointer"
                                />
                                <Input
                                  type="number"
                                  min={1}
                                  max={100}
                                  aria-label={`${cat.name} weight value`}
                                  value={cat.weight}
                                  onInput={(e) => handleUpdateCategory(cat.name, {
                                    weight: Math.max(1, Math.min(100, Number(e.currentTarget.value) || 1)),
                                  })}
                                  class="h-7 w-14 px-1.5 text-center font-mono text-xs"
                                />
                                <button
                                  type="button"
                                  onClick={() => setExpandedCategory(isOpen() ? null : cat.name)}
                                  class="flex items-center gap-0.5 rounded px-1.5 py-1 text-[11px] text-muted-foreground hover:bg-raised hover:text-foreground"
                                >
                                  Style {isOpen() ? <ChevronUp class="size-3" /> : <ChevronDown class="size-3" />}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveCategory(cat.name)}
                                  aria-label={`Remove ${cat.name}`}
                                  class="text-muted-foreground hover:text-foreground"
                                >
                                  <X class="size-3.5" />
                                </button>
                              </div>
                            </div>
                            <Show when={isOpen()}>
                              <div class="grid gap-2 border-t border-border/60 pt-2">
                                <Input
                                  value={cat.description || ""}
                                  onInput={(e) => handleUpdateCategory(cat.name, { description: e.currentTarget.value })}
                                  placeholder="Description (helps AI match trending topics to this pillar)"
                                  class="h-8 text-xs"
                                />
                                <Input
                                  value={(cat.keywords || []).join(", ")}
                                  onInput={(e) =>
                                    handleUpdateCategory(cat.name, {
                                      keywords: e.currentTarget.value.split(",").map((k) => k.trim()).filter(Boolean),
                                    })
                                  }
                                  placeholder="Optional hint keywords (comma-separated)"
                                  class="h-8 text-xs"
                                />
                                <Input
                                  value={cat.prompt_style || ""}
                                  onInput={(e) => handleUpdateCategory(cat.name, { prompt_style: e.currentTarget.value })}
                                  placeholder="Style & Angle directive (e.g. Punchy 3s hook, zero hype)"
                                  class="h-8 text-xs"
                                />
                              </div>
                            </Show>
                          </div>
                        );
                      }}
                    </For>
                  );
                })()}
              </div>
            </Show>
            <Show when={categoriesReasoning()}>
              <p class="rounded-md border border-border/50 bg-background/40 px-3 py-2 text-xs leading-relaxed text-muted-foreground">
                <span class="font-medium text-foreground/70">Why: </span>{categoriesReasoning()}
              </p>
            </Show>
            <Show when={suggestedSubs().length > 0}>
              <div class="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                <span>Suggested subreddits:</span>
                <For each={suggestedSubs()}>
                  {(sub) => (
                    <button
                      type="button"
                      onClick={() => handleAddSource("reddit", sub)}
                      class="rounded border border-border bg-background/60 px-2 py-0.5 font-mono text-[11px] hover:border-primary/50 hover:text-foreground"
                    >
                      + r/{sub}
                    </button>
                  )}
                </For>
              </div>
            </Show>
            <div class="flex gap-2">
              <Input
                value={categoryInput()}
                onInput={(e) => setCategoryInput(e.currentTarget.value)}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); handleAddCategory(); } }}
                placeholder="Add a custom category..."
                class="h-8 text-xs"
              />
              <button
                type="button"
                onClick={handleAddCategory}
                disabled={!categoryInput().trim()}
                class="flex items-center gap-1 rounded-md border border-border bg-background/50 px-2.5 py-1 text-xs text-muted-foreground hover:bg-raised hover:text-foreground disabled:opacity-40"
              >
                <Plus class="size-3.5" />Add
              </button>
            </div>
          </div>

          {/* Custom Content Sources */}
          <div class="grid gap-2.5 rounded-lg border border-border/70 bg-background/30 p-3.5">
            <div class="flex items-center gap-2">
              <Rss class="size-3.5 text-primary" />
              <label class="text-xs font-medium text-muted-foreground">
                Custom Topic Sources (RSS, Substack &amp; Subreddits)
              </label>
            </div>
            <p class="text-[11px] text-muted-foreground/70">
              Add HTTPS RSS/Atom feeds, Substack newsletters, or niche subreddits. Non-tech niches skip developer feeds automatically.
            </p>
            <Show when={sources().length > 0}>
              <div class="grid gap-1.5">
                <For each={sources()}>
                  {(src) => {
                    const sKey = `${src.source_type}:${src.locator}`;
                    return (
                      <div
                        class={cn(
                          "flex flex-wrap items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 text-xs",
                          src.enabled === false ? "border-border/40 opacity-55" : "border-border bg-background/60"
                        )}
                      >
                        <div class="flex min-w-0 items-center gap-2">
                          <span class="rounded bg-primary/10 px-1.5 py-0.5 font-mono text-[10px] uppercase text-primary">
                            {src.source_type}
                          </span>
                          <span class="truncate font-mono text-[11px] text-foreground">{src.locator}</span>
                          <Show when={src.category}>
                            <span class="rounded border border-border px-1.5 py-0.5 text-[10px] text-muted-foreground">
                              {src.category}
                            </span>
                          </Show>
                        </div>
                        <div class="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => runSourceTest(src.source_type, src.locator, sKey)}
                            disabled={testingSourceKey() === sKey}
                            class="rounded border border-border px-2 py-0.5 text-[11px] text-muted-foreground hover:bg-raised hover:text-foreground disabled:opacity-50"
                          >
                            {testingSourceKey() === sKey ? "Testing..." : "Test Feed"}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleSource(src.source_type, src.locator)}
                            class="rounded border border-border px-2 py-0.5 text-[11px] text-muted-foreground hover:bg-raised hover:text-foreground"
                          >
                            {src.enabled === false ? "Enable" : "Disable"}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveSource(src.source_type, src.locator)}
                            aria-label={`Remove ${src.locator}`}
                            class="text-muted-foreground hover:text-foreground"
                          >
                            <X class="size-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  }}
                </For>
              </div>
            </Show>
            <div class="grid gap-2 sm:grid-cols-[110px_1fr]">
              <select
                aria-label="Source type"
                value={sourceType()}
                onChange={(e) => setSourceType(e.currentTarget.value as "rss" | "substack" | "reddit")}
                class="h-8 rounded-md border border-input bg-background/60 px-2 text-xs text-foreground"
              >
                <option value="rss">HTTPS RSS</option>
                <option value="substack">Substack</option>
                <option value="reddit">Subreddit</option>
              </select>
              <Input
                value={sourceLocator()}
                onInput={(e) => setSourceLocator(e.currentTarget.value)}
                placeholder={
                  sourceType() === "reddit"
                    ? "e.g. personalfinance"
                    : sourceType() === "substack"
                      ? "e.g. stratechery or https://stratechery.substack.com"
                      : "https://example.com/feed.xml"
                }
                class="h-8 text-xs"
              />
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <Show when={categories().length > 0}>
                <select
                  aria-label="Pin source to category"
                  value={sourceCategory()}
                  onChange={(e) => setSourceCategory(e.currentTarget.value)}
                  class="h-8 rounded-md border border-input bg-background/60 px-2 text-xs text-foreground"
                >
                  <option value="">Auto-match category</option>
                  <For each={categories()}>
                    {(c) => <option value={c.name}>{c.name}</option>}
                  </For>
                </select>
              </Show>
              <button
                type="button"
                onClick={() => runSourceTest(sourceType(), sourceLocator(), "draft")}
                disabled={!sourceLocator().trim() || testingSourceKey() === "draft"}
                class="flex items-center gap-1 rounded-md border border-primary/40 bg-primary/5 px-2.5 py-1 text-xs font-medium text-primary hover:bg-primary/10 disabled:opacity-40"
              >
                <Show when={testingSourceKey() === "draft"}>
                  <LoaderCircle class="size-3 animate-spin" />
                </Show>
                Test Feed
              </button>
              <button
                type="button"
                onClick={() => handleAddSource()}
                disabled={!sourceLocator().trim()}
                class="flex items-center gap-1 rounded-md border border-border bg-background/50 px-2.5 py-1 text-xs text-muted-foreground hover:bg-raised hover:text-foreground disabled:opacity-40"
              >
                <Plus class="size-3.5" />Add Source
              </button>
            </div>
            <Show when={feedPreview()}>
              <div
                class={cn(
                  "grid gap-1.5 rounded-md border p-2.5 text-xs",
                  feedPreview()!.error
                    ? "border-destructive/50 bg-destructive/10 text-destructive"
                    : "border-primary/30 bg-primary/5 text-foreground"
                )}
              >
                <Show
                  when={!feedPreview()!.error}
                  fallback={
                    <div class="flex items-start gap-2">
                      <AlertCircle class="mt-0.5 size-3.5 shrink-0" />
                      <span>{feedPreview()!.error}</span>
                    </div>
                  }
                >
                  <div class="flex items-center justify-between text-[11px] text-muted-foreground">
                    <span class="truncate font-mono">{feedPreview()!.resolved_url}</span>
                    <span>{(feedPreview()!.headlines || []).length} preview items</span>
                  </div>
                  <Show
                    when={(feedPreview()!.headlines || []).length > 0}
                    fallback={<span class="text-[11px] text-muted-foreground">Feed reachable, but returned 0 entries.</span>}
                  >
                    <ul class="grid gap-1">
                      <For each={feedPreview()!.headlines}>
                        {(h) => (
                          <li class="flex items-center justify-between gap-2 text-[11px]">
                            <span class="truncate font-medium">{h.title}</span>
                            <Show when={h.url}>
                              <a href={h.url} target="_blank" rel="noreferrer" class="shrink-0 text-primary hover:underline">
                                <ExternalLink class="size-3" />
                              </a>
                            </Show>
                          </li>
                        )}
                      </For>
                    </ul>
                  </Show>
                </Show>
              </div>
            </Show>
          </div>

          {/* Tone */}
          <div class="grid gap-2">
            <label class="text-xs font-medium text-muted-foreground">Voice & Tone</label>
            <div class="flex flex-wrap gap-1.5">
              <For each={TONES}>
                {(t) => (
                  <button
                    type="button"
                    onClick={() => setTone(t)}
                    class={cn(
                      "rounded-md border px-2.5 py-1 text-xs transition-colors",
                      tone() === t
                        ? "border-primary bg-primary/10 font-medium text-foreground"
                        : "border-border bg-background/50 text-muted-foreground hover:bg-raised hover:text-foreground"
                    )}
                  >
                    {t}
                  </button>
                )}
              </For>
            </div>
            <Input
              value={tone()}
              onInput={(e) => setTone(e.currentTarget.value)}
              placeholder="Custom tone instructions..."
              class="mt-1 h-9 text-sm"
            />
          </div>

          {/* Visual Aesthetic */}
          <div class="grid gap-2">
            <label class="text-xs font-medium text-muted-foreground">Visual Aesthetic & Color Theme</label>
            <div class="flex flex-wrap gap-1.5">
              <For each={AESTHETICS}>
                {(a) => (
                  <button
                    type="button"
                    onClick={() => setAesthetic(a)}
                    class={cn(
                      "rounded-md border px-2.5 py-1 text-xs transition-colors",
                      aesthetic() === a
                        ? "border-primary bg-primary/10 font-medium text-foreground"
                        : "border-border bg-background/50 text-muted-foreground hover:bg-raised hover:text-foreground"
                    )}
                  >
                    {a}
                  </button>
                )}
              </For>
            </div>
          </div>

          {/* Template Style */}
          <div class="grid gap-2">
            <label class="text-xs font-medium text-muted-foreground">Slide & Reel Template Style</label>
            <div class="grid grid-cols-2 gap-2">
              <For each={TEMPLATE_STYLES}>
                {(ts) => (
                  <button
                    type="button"
                    onClick={() => setTemplateStyle(ts.value)}
                    class={cn(
                      "flex flex-col items-start gap-0.5 rounded-lg border p-3 text-left transition-colors",
                      templateStyle() === ts.value
                        ? "border-primary bg-primary/10"
                        : "border-border bg-background/50 hover:bg-raised"
                    )}
                  >
                    <span class={cn("text-xs font-semibold", templateStyle() === ts.value ? "text-foreground" : "text-muted-foreground")}>
                      {ts.label}
                    </span>
                    <span class="text-[11px] text-muted-foreground/70">{ts.desc}</span>
                  </button>
                )}
              </For>
            </div>
          </div>

          {/* Target Audience */}
          <div class="grid gap-2">
            <label class="text-xs font-medium text-muted-foreground">Target Audience</label>
            <Input
              value={targetAudience()}
              onInput={(e) => setTargetAudience(e.currentTarget.value)}
              placeholder="e.g. Home cooks aged 25-40 who want quick weeknight meals"
              class="h-9 text-sm"
            />
          </div>

          {/* Custom Prompt Directives */}
          <div class="grid gap-2">
            <label class="text-xs font-medium text-muted-foreground">Custom AI Prompt Directives</label>
            <textarea
              value={promptInstructions()}
              onInput={(e) => setPromptInstructions(e.currentTarget.value)}
              rows={3}
              placeholder="e.g. Always include 3 actionable tips and end with a curiosity question."
              class="rounded-md border border-input bg-background/60 p-2.5 text-xs text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary"
            />
          </div>
        </div>

        {/* Card 2: Destinations & Cadence */}
        <div class="grid content-start gap-6 rounded-xl border border-border bg-raised/40 p-6 backdrop-blur">
          <div class="flex items-center gap-2.5 font-heading text-lg font-semibold">
            <Sliders class="size-5 text-signal" />
            <span>Target Platforms & Daily Cadence</span>
          </div>

          {/* Platform Selection */}
          <div class="grid gap-3">
            <label class="text-xs font-medium text-muted-foreground">
              Posting Destinations (Select All That Apply)
            </label>
            <div class="grid grid-cols-2 gap-3">
              {/* Instagram */}
              <div
                role="checkbox"
                aria-checked={platforms().includes("ig")}
                tabIndex={0}
                onClick={() => togglePlatform("ig")}
                onKeyDown={(e) => {
                  if (e.key === " " || e.key === "Enter") {
                    e.preventDefault();
                    togglePlatform("ig");
                  }
                }}
                class={cn(
                  "flex cursor-pointer items-center justify-between rounded-lg border p-3.5 transition-colors",
                  platforms().includes("ig")
                    ? "border-primary/80 bg-primary/10 shadow-sm"
                    : "border-border bg-background/50 hover:bg-raised"
                )}
              >
                <div class="flex items-center gap-2.5">
                  <div class="flex size-8 items-center justify-center rounded-md bg-gradient-to-tr from-yellow-500 via-pink-500 to-purple-600 text-white">
                    <InstagramIcon class="size-4" />
                  </div>
                  <div>
                    <div class="text-sm font-semibold">Instagram</div>
                    <div class="text-[11px] text-muted-foreground">Reels & Carousels</div>
                  </div>
                </div>
                <div
                  class={cn(
                    "flex size-5 items-center justify-center rounded border",
                    platforms().includes("ig")
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-muted-foreground/40"
                  )}
                >
                  <Show when={platforms().includes("ig")}>
                    <Check class="size-3.5" />
                  </Show>
                </div>
              </div>

              {/* YouTube */}
              <div
                role="checkbox"
                aria-checked={platforms().includes("yt")}
                tabIndex={0}
                onClick={() => togglePlatform("yt")}
                onKeyDown={(e) => {
                  if (e.key === " " || e.key === "Enter") {
                    e.preventDefault();
                    togglePlatform("yt");
                  }
                }}
                class={cn(
                  "flex cursor-pointer items-center justify-between rounded-lg border p-3.5 transition-colors",
                  platforms().includes("yt")
                    ? "border-primary/80 bg-primary/10 shadow-sm"
                    : "border-border bg-background/50 hover:bg-raised"
                )}
              >
                <div class="flex items-center gap-2.5">
                  <div class="flex size-8 items-center justify-center rounded-md bg-red-600 text-white">
                    <YoutubeIcon class="size-4" />
                  </div>
                  <div>
                    <div class="text-sm font-semibold">YouTube</div>
                    <div class="text-[11px] text-muted-foreground">Shorts Pipeline</div>
                  </div>
                </div>
                <div
                  class={cn(
                    "flex size-5 items-center justify-center rounded border",
                    platforms().includes("yt")
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-muted-foreground/40"
                  )}
                >
                  <Show when={platforms().includes("yt")}>
                    <Check class="size-3.5" />
                  </Show>
                </div>
              </div>
            </div>
          </div>

          {/* Default Narration, Post Format & Reel Duration */}
          <div class="grid gap-4 sm:grid-cols-3">
            <div class="grid gap-2">
              <label class="text-xs font-medium text-muted-foreground">Default Narration Language</label>
              <div class="grid grid-cols-2 gap-1.5 rounded-lg border border-border bg-background/50 p-1">
                <For each={[
                  { value: "en" as const, label: "English" },
                  { value: "hi" as const, label: "Hinglish" },
                ]}>
                  {(opt) => (
                    <button
                      type="button"
                      onClick={() => setDefaultLanguage(opt.value)}
                      class={cn(
                        "rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors",
                        defaultLanguage() === opt.value
                          ? "bg-primary/10 text-primary shadow-sm"
                          : "text-muted-foreground hover:bg-raised hover:text-foreground"
                      )}
                    >
                      {opt.label}
                    </button>
                  )}
                </For>
              </div>
              <p class="text-[11px] text-muted-foreground/70">
                Used by Generate & scheduled runs unless overridden.
              </p>
            </div>

            <div class="grid gap-2">
              <label class="text-xs font-medium text-muted-foreground">Default Post Format</label>
              <div class="grid grid-cols-2 gap-1.5 rounded-lg border border-border bg-background/50 p-1">
                <For each={[
                  { value: "carousel" as const, label: "Carousel" },
                  { value: "image_reel" as const, label: "Image reel" },
                ]}>
                  {(opt) => (
                    <button
                      type="button"
                      onClick={() => setDefaultPostFormat(opt.value)}
                      class={cn(
                        "rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors",
                        defaultPostFormat() === opt.value
                          ? "bg-primary/10 text-primary shadow-sm"
                          : "text-muted-foreground hover:bg-raised hover:text-foreground"
                      )}
                    >
                      {opt.label}
                    </button>
                  )}
                </For>
              </div>
              <p class="text-[11px] text-muted-foreground/70">
                Second item paired with the main reel.
              </p>
            </div>

            <div class="grid gap-2">
              <label class="text-xs font-medium text-muted-foreground">Target Reel Duration</label>
              <div class="grid grid-cols-3 gap-1 rounded-lg border border-border bg-background/50 p-1">
                <For each={[
                  { value: "16-20" as const, label: "16–20s" },
                  { value: "20-25" as const, label: "20–25s" },
                  { value: "25-30" as const, label: "25–30s" },
                ]}>
                  {(opt) => (
                    <button
                      type="button"
                      onClick={() => setTargetDuration(opt.value)}
                      class={cn(
                        "rounded-md px-1.5 py-1.5 text-center text-xs font-medium transition-colors",
                        targetDuration() === opt.value
                          ? "bg-primary/10 text-primary shadow-sm"
                          : "text-muted-foreground hover:bg-raised hover:text-foreground"
                      )}
                    >
                      {opt.label}
                    </button>
                  )}
                </For>
              </div>
              <p class="text-[11px] text-muted-foreground/70">
                Optimal retention sweet spot for Shorts and Reels.
              </p>
            </div>
          </div>

          {/* Daily Post Cadence */}
          <div class="grid gap-3">
            <div class="flex items-baseline justify-between">
              <label class="text-xs font-medium text-muted-foreground">Automated Posts Per Day</label>
              <span class="font-mono text-xs text-signal font-semibold">
                {postsPerDay()} {postsPerDay() === 1 ? "Slot" : "Slots"} Scheduled
              </span>
            </div>

            <div class="grid grid-cols-4 gap-2">
              <For each={[1, 2, 3, 4]}>
                {(count) => (
                  <button
                    type="button"
                    onClick={() => handlePostsPerDayChange(count)}
                    class={cn(
                      "flex flex-col items-center justify-center rounded-lg border py-2.5 transition-colors",
                      postsPerDay() === count
                        ? "border-signal bg-signal/10 font-bold text-signal shadow-sm"
                        : "border-border bg-background/50 text-muted-foreground hover:bg-raised hover:text-foreground"
                    )}
                  >
                    <span class="font-heading text-lg">{count}</span>
                    <span class="text-xs">{count === 1 ? "Post" : "Posts"}</span>
                  </button>
                )}
              </For>
            </div>
          </div>

          {/* Schedule Mode */}
          <div class="grid gap-3">
            <label class="text-xs font-medium text-muted-foreground">Posting Schedule</label>
            <div class="grid grid-cols-3 gap-1.5 rounded-lg border border-border bg-background/50 p-1">
              <For each={[
                { mode: "uniform" as const, icon: Clock, label: "Same Every Day" },
                { mode: "weekly" as const, icon: CalendarDays, label: "Per Day of Week" },
                { mode: "ai" as const, icon: Brain, label: "AI Picks Best Time" },
              ]}>
                {({ mode, icon: Icon, label }) => (
                  <button
                    type="button"
                    onClick={() => setScheduleMode(mode)}
                    class={cn(
                      "flex flex-col items-center gap-1 rounded-md px-2 py-2 text-xs font-medium tracking-wide transition-colors",
                      scheduleMode() === mode
                        ? "bg-primary/10 text-primary shadow-sm"
                        : "text-muted-foreground hover:bg-raised hover:text-foreground"
                    )}
                  >
                    <Icon class="size-3.5" />
                    {label}
                  </button>
                )}
              </For>
            </div>
          </div>

          {/* Uniform */}
          <Show when={scheduleMode() === "uniform"}>
            <div class="grid gap-2">
              <label class="text-xs font-medium text-muted-foreground">Slot Times (24h IST)</label>
              <div class="grid gap-2 sm:grid-cols-2">
                <For each={slots()}>
                  {(slotTime, i) => (
                    <div class="flex items-center justify-between gap-2 rounded-md border border-border bg-background/60 px-3 py-1.5">
                      <div class="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                        <Clock class="size-3.5 text-primary" />
                        <span>Slot #{i() + 1}</span>
                      </div>
                      <Input
                        type="time"
                        value={slotTime}
                        onChange={(e) => handleSlotTimeChange(i(), e.currentTarget.value)}
                        class="h-8 w-28 font-mono text-xs"
                      />
                    </div>
                  )}
                </For>
              </div>
            </div>
          </Show>

          {/* Weekly */}
          <Show when={scheduleMode() === "weekly"}>
            <div class="grid gap-2">
              <label class="text-xs font-medium text-muted-foreground">
                Times Per Day (24h IST) — toggle a day off to skip it
              </label>
              <div class="grid gap-1.5">
                <For each={DAYS_SHORT}>
                  {(day) => {
                    const enabled = () => weeklySlots()[day] !== null;
                    const daytimes = () => weeklySlots()[day] || slots();
                    return (
                      <div
                        class={cn(
                          "flex flex-wrap items-center gap-2 rounded-md border px-3 py-2 transition-colors",
                          enabled() ? "border-border bg-background/60" : "border-border/40 bg-background/20 opacity-50"
                        )}
                      >
                        <button
                          type="button"
                          onClick={() => toggleDayEnabled(day)}
                          class={cn(
                            "flex size-6 shrink-0 items-center justify-center rounded border transition-colors",
                            enabled() ? "border-primary bg-primary text-primary-foreground" : "border-muted-foreground/40"
                          )}
                        >
                          <Show when={enabled()}>
                            <Check class="size-3.5" />
                          </Show>
                        </button>
                        <span class="w-8 font-mono text-xs font-medium">{DAYS_LABEL[day]}</span>
                        <Show when={enabled()} fallback={<span class="text-xs text-muted-foreground italic">No posts</span>}>
                          <For each={daytimes().slice(0, postsPerDay())}>
                            {(t, i) => (
                              <Input
                                type="time"
                                value={t}
                                onChange={(e) => handleWeeklySlotChange(day, i(), e.currentTarget.value)}
                                class="h-7 w-24 font-mono text-xs"
                              />
                            )}
                          </For>
                        </Show>
                      </div>
                    );
                  }}
                </For>
              </div>
            </div>
          </Show>

          {/* AI */}
          <Show when={scheduleMode() === "ai"}>
            <div class="grid gap-3">
              <div class="flex items-center justify-between">
                <label class="text-xs font-medium text-muted-foreground">AI-Suggested Times (IST)</label>
                <button
                  type="button"
                  onClick={handleGetAiSuggestions}
                  disabled={aiLoading()}
                  class="flex items-center gap-1.5 rounded-md border border-primary/40 bg-primary/5 px-2.5 py-1 text-xs font-medium text-primary transition-colors hover:bg-primary/10 disabled:opacity-50"
                >
                  <Show when={aiLoading()} fallback={<Sparkles class="size-3.5" />}>
                    <LoaderCircle class="size-3.5 animate-spin" />
                  </Show>
                  {Object.keys(aiSchedule()).length ? "Re-suggest" : "Get Suggestions"}
                </button>
              </div>
              <Show
                when={Object.keys(aiSchedule()).length > 0}
                fallback={
                  <p class="rounded-md border border-dashed border-border/60 px-4 py-5 text-center text-xs text-muted-foreground">
                    Click "Get Suggestions" and Gemini will recommend the best posting times for your niche and platforms.
                  </p>
                }
              >
                <div class="grid gap-2">
                  <For each={Object.entries(aiSchedule())}>
                    {([plat, times]) => (
                      <div class="flex flex-wrap items-center gap-2 rounded-md border border-border bg-background/60 px-3 py-2">
                        <span class="w-16 text-xs font-semibold text-muted-foreground">
                          {plat === "ig" ? "Instagram" : plat === "yt" ? "YouTube" : plat}
                        </span>
                        <For each={times || []}>
                          {(t) => (
                            <span class="flex items-center gap-1 rounded border border-primary/30 bg-primary/5 px-2 py-0.5 font-mono text-xs text-primary">
                              <Clock class="size-3" />{t}
                            </span>
                          )}
                        </For>
                      </div>
                    )}
                  </For>
                  <Show when={aiReasoning()}>
                    <p class="rounded-md border border-border/50 bg-background/40 px-3 py-2 text-xs leading-relaxed text-muted-foreground">
                      <span class="font-medium text-foreground/70">Why: </span>{aiReasoning()}
                    </p>
                  </Show>
                  <button
                    type="button"
                    onClick={handleGetAiSuggestions}
                    disabled={aiLoading()}
                    class="flex items-center gap-1.5 self-start text-xs text-muted-foreground hover:text-foreground"
                  >
                    <RefreshCw class="size-3" />Refresh suggestions
                  </button>
                </div>
              </Show>
            </div>
          </Show>

          {/* Action Button */}
          <div class="mt-auto pt-4">
            <Show
              when={props.isOnboarding}
              fallback={
                <Button onClick={() => handleSave(false)} disabled={saving()} class="w-full">
                  <Show when={saving()} fallback={<Save class="size-4" />}>
                    <LoaderCircle class="size-4 animate-spin" />
                  </Show>
                  Save Taste & Cadence Settings
                </Button>
              }
            >
              <Button
                onClick={() => handleSave(true)}
                disabled={saving()}
                class="w-full py-6 text-sm font-semibold shadow-lg shadow-primary/20"
              >
                <Show when={saving()} fallback={<Sparkles class="size-4" />}>
                  <LoaderCircle class="size-4 animate-spin" />
                </Show>
                Complete Onboarding & Unlock Full Desk
              </Button>
            </Show>
          </div>
        </div>
      </div>
    </section>
  );
}
