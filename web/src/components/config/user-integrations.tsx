/**
 * Per-user integration settings: Telegram 1-click connect/unlink/bot override, Instagram, YouTube.
 */
import { createEffect, createSignal, onCleanup, onMount, Show } from "solid-js";
import { Bot, Check, CircleDashed, ExternalLink, LoaderCircle, Pencil, RotateCcw, Send, Unlink } from "lucide-solid";
import { toast } from "solid-sonner";

function YouTubeIcon(props: { class?: string; className?: string }) {
  return (
    <svg class={props.class || props.className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z"/>
    </svg>
  );
}

function InstagramIcon(props: { class?: string; className?: string }) {
  return (
    <svg class={props.class || props.className} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
      <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
      <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
    </svg>
  );
}

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ConnectBotDialog } from "@/components/config/connect-bot-dialog";
import { ApiError } from "@/lib/api";
import {
  confirmTelegramLink, createInstagramLink, createTelegramLink, createYouTubeLink, deleteUserIntegration, getUserIntegrations, putUserIntegration,
  setCustomTelegramBot, setTelegramBotName, unlinkInstagram, unlinkTelegram, unlinkYouTube, type InstagramMeta, type KeyStatus, type TelegramLinkResponse, type TelegramMeta, type YouTubeMeta,
} from "@/lib/config";

// ------------------------------------------------------------------------------------------------
// Telegram 1-click connect + unlink + change bot
// ------------------------------------------------------------------------------------------------
function TelegramSection(props: {
  statuses: Record<string, KeyStatus>;
  meta?: TelegramMeta;
  onSaved: () => void;
}) {
  const [link, setLink] = createSignal<TelegramLinkResponse | null>(null);
  const [busy, setBusy] = createSignal<null | "link" | "confirm" | "unlink" | "bot" | "resetBot" | "manual" | "name">(null);
  const [error, setError] = createSignal<string | null>(null);
  const [showBotForm, setShowBotForm] = createSignal(false);
  const [showNameForm, setShowNameForm] = createSignal(false);
  const [showConnectBotDialog, setShowConnectBotDialog] = createSignal(false);
  const [botNameInput, setBotNameInput] = createSignal("");
  const [botToken, setBotToken] = createSignal("");
  const [manualChatId, setManualChatId] = createSignal("");

  let pollTimer: number | null = null;
  let pollAbort: AbortController | null = null;

  function stopPolling() {
    if (pollTimer !== null) {
      window.clearInterval(pollTimer);
      pollTimer = null;
    }
    pollAbort?.abort();
  }

  onCleanup(() => stopPolling());

  const chatStatus = () => props.statuses.TG_CHAT_ID;
  const botStatus = () => props.statuses.TG_BOT_TOKEN;
  const connected = () => Boolean(chatStatus()?.set || props.meta?.connected);
  const usingCustomBot = () => Boolean(botStatus()?.set || props.meta?.using_custom_bot);

  async function checkOnce(quiet = false) {
    if (!quiet) setBusy("confirm");
    pollAbort?.abort();
    const ctrl = new AbortController();
    pollAbort = ctrl;
    try {
      const res = await confirmTelegramLink(ctrl.signal);
      if (ctrl.signal.aborted) return;
      if (res.connected) {
        stopPolling();
        setLink(null);
        setError(null);
        props.onSaved();
        toast.success(res.chat_title ? `Telegram connected (${res.chat_title})` : "Telegram connected");
      } else if (!quiet) {
        setError("Haven't seen /start yet. Open the Telegram link, press Start, then click Check again.");
      }
    } catch (e) {
      if ((e as Error).name === "AbortError" || ctrl.signal.aborted) return;
      stopPolling();
      if (e instanceof ApiError && e.code === "telegram.link_expired") setLink(null);
      setError(e instanceof ApiError ? e.message : "Could not verify Telegram link.");
    } finally {
      if (!ctrl.signal.aborted && !quiet) setBusy(null);
    }
  }

  function handleConnect() {
    setShowConnectBotDialog(true);
  }

  async function handleConfirmConnect(botName: string) {
    setBusy("link");
    setError(null);
    stopPolling();
    try {
      const res = await createTelegramLink(botName);
      setLink(res);
      setShowConnectBotDialog(false);
      window.open(res.url, "_blank", "noopener,noreferrer");
      const deadline = Date.now() + 120_000;
      pollTimer = window.setInterval(() => {
        if (Date.now() > deadline) {
          stopPolling();
          return;
        }
        void checkOnce(true);
      }, 2500);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not create Telegram link.");
    } finally {
      setBusy(null);
    }
  }

  async function handleUnlink() {
    setBusy("unlink");
    setError(null);
    stopPolling();
    setLink(null);
    try {
      await unlinkTelegram(false);
      props.onSaved();
      toast.success("Telegram unlinked");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not unlink Telegram.");
    } finally {
      setBusy(null);
    }
  }

  async function handleSaveCustomBot() {
    const token = botToken().trim();
    if (!token) return;
    setBusy("bot");
    setError(null);
    stopPolling();
    setLink(null);
    try {
      const res = await setCustomTelegramBot(token);
      setBotToken("");
      setShowBotForm(false);
      props.onSaved();
      toast.success(`Switched to ${res.bot_username}`);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not save custom bot token.");
    } finally {
      setBusy(null);
    }
  }

  async function handleResetBot() {
    setBusy("resetBot");
    setError(null);
    stopPolling();
    setLink(null);
    try {
      await deleteUserIntegration("TG_BOT_TOKEN");
      setShowBotForm(false);
      props.onSaved();
      toast.success("Switched back to Mintly's default bot");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not reset bot.");
    } finally {
      setBusy(null);
    }
  }

  async function handleManualSave() {
    const val = manualChatId().trim();
    if (!val) return;
    setBusy("manual");
    setError(null);
    try {
      await putUserIntegration("TG_CHAT_ID", val);
      setManualChatId("");
      props.onSaved();
      toast.success("Telegram Chat ID saved");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not save Chat ID.");
    } finally {
      setBusy(null);
    }
  }

  const handleOpenNameForm = () => {
    setBotNameInput(props.meta?.bot_name || "");
    setShowNameForm((s) => !s);
    setShowBotForm(false);
  };

  const handleCancelNameForm = () => {
    setShowNameForm(false);
    setBotNameInput("");
  };

  async function handleSaveBotName() {
    const clean = botNameInput().trim();
    if (!clean) return;
    setBusy("name");
    setError(null);
    try {
      const res = await setTelegramBotName(clean);
      setShowNameForm(false);
      props.onSaved();
      toast.success(res.message || `Telegram bot name updated to '${clean}'`);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not update Telegram bot name.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <Card>
      <CardHeader class="pb-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <CardTitle class="text-base">Telegram</CardTitle>
          <Show
            when={connected()}
            fallback={
              <span class="inline-flex items-center gap-1 text-xs text-muted-foreground">
                <CircleDashed class="size-3" aria-hidden="true" />
                Not connected
              </span>
            }
          >
            <span class="inline-flex items-center gap-1 text-xs text-ok">
              <Check class="size-3" aria-hidden="true" />
              Connected{chatStatus()?.masked ? ` · Chat ${chatStatus()!.masked}` : ""}
            </span>
          </Show>
        </div>
      </CardHeader>
      <CardContent class="grid gap-4">
        <div class="flex flex-col gap-1">
          <p class="text-xs text-muted-foreground">
            {usingCustomBot()
              ? `Using your custom Telegram bot (${botStatus()?.masked ?? "saved"}).`
              : "Using Mintly's shared approval bot."}
          </p>
          <p class="text-xs font-medium text-foreground">
            Bot: {props.meta?.bot_name && !props.meta.bot_name.toLowerCase().includes("codexonebyhitesh") ? props.meta.bot_name : "AI Assistant"} {props.meta?.bot_username ? `(${props.meta.bot_username})` : ""}
          </p>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <Button size="sm" onClick={handleConnect} disabled={busy() !== null}>
            <Show when={busy() === "link"} fallback={<Send class="size-4" />}>
              <LoaderCircle class="size-4 animate-spin" />
            </Show>
            {connected() ? "Reconnect Telegram" : "Connect Telegram"}
          </Button>

          <Show when={connected()}>
            <Button size="sm" variant="outline" onClick={handleUnlink} disabled={busy() !== null}>
              <Show when={busy() === "unlink"} fallback={<Unlink class="size-4" />}>
                <LoaderCircle class="size-4 animate-spin" />
              </Show>
              Unlink
            </Button>
          </Show>

          <Button size="sm" variant="ghost" onClick={handleOpenNameForm} disabled={busy() !== null}>
            <Pencil class="size-4" />
            Change bot name
          </Button>

          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setShowBotForm((s) => !s);
              setShowNameForm(false);
            }}
            disabled={busy() !== null}
          >
            <Bot class="size-4" />
            Change bot
          </Button>

          <Show when={usingCustomBot()}>
            <Button size="sm" variant="ghost" onClick={handleResetBot} disabled={busy() !== null}>
              <Show when={busy() === "resetBot"} fallback={<RotateCcw class="size-4" />}>
                <LoaderCircle class="size-4 animate-spin" />
              </Show>
              Use default bot
            </Button>
          </Show>
        </div>

        <Show when={link()}>
          <div class="grid gap-2 rounded-md border border-primary/30 bg-primary/5 p-3 text-xs">
            <p class="font-medium text-foreground">
              Waiting for you to press <strong>Start</strong> in {link()!.bot_username}…
            </p>
            <div class="flex flex-wrap items-center gap-2">
              <Button size="sm" variant="outline">
                <a href={link()!.url} target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1">
                  Open {link()!.bot_username} <ExternalLink class="size-3.5" />
                </a>
              </Button>
              <Button size="sm" onClick={() => checkOnce(false)} disabled={busy() !== null}>
                <Show when={busy() === "confirm"}>
                  <LoaderCircle class="size-3.5 animate-spin mr-1" />
                </Show>
                I've pressed Start
              </Button>
              <Button size="sm" variant="ghost" onClick={() => { stopPolling(); setLink(null); }}>
                Cancel
              </Button>
            </div>
          </div>
        </Show>

        <Show when={showNameForm()}>
          <div class="grid gap-2 rounded-md border border-border bg-background/50 p-3">
            <Label for="ucf-TG_BOT_NAME" class="text-xs font-medium">
              Telegram bot display name
            </Label>
            <p class="text-xs text-muted-foreground">
              Enter a new display name for your Telegram bot (1–64 characters).
            </p>
            <div class="flex flex-wrap gap-2">
              <Input
                id="ucf-TG_BOT_NAME"
                type="text"
                placeholder="e.g. My Content Assistant"
                value={botNameInput()}
                onInput={(e) => setBotNameInput(e.currentTarget.value)}
                disabled={busy() !== null}
                maxLength={64}
                autocomplete="off"
                class="min-w-[14rem] flex-1 text-sm"
              />
              <Button size="sm" onClick={handleSaveBotName} disabled={busy() !== null || !botNameInput().trim()}>
                <Show when={busy() === "name"}>
                  <LoaderCircle class="size-4 animate-spin mr-1" />
                </Show>
                Save name
              </Button>
              <Button size="sm" variant="ghost" onClick={handleCancelNameForm} disabled={busy() !== null}>
                Cancel
              </Button>
            </div>
          </div>
        </Show>

        <Show when={showBotForm()}>
          <div class="grid gap-2 rounded-md border border-border bg-background/50 p-3">
            <Label for="ucf-TG_BOT_TOKEN" class="text-xs font-medium">
              Custom BotFather token (optional)
            </Label>
            <p class="text-xs text-muted-foreground">
              Paste a token from @BotFather to use your own bot instead of Mintly's default bot, then reconnect your chat.
            </p>
            <div class="flex flex-wrap gap-2">
              <Input
                id="ucf-TG_BOT_TOKEN"
                type="password"
                placeholder="123456789:AA..."
                value={botToken()}
                onInput={(e) => setBotToken(e.currentTarget.value)}
                disabled={busy() !== null}
                autocomplete="off"
                spellcheck={false}
                autocapitalize="none"
                class="min-w-[14rem] flex-1 font-mono text-sm"
              />
              <Button size="sm" onClick={handleSaveCustomBot} disabled={busy() !== null || !botToken().trim()}>
                {busy() === "bot" ? "Verifying…" : "Save custom bot"}
              </Button>
            </div>
          </div>
        </Show>

        <details class="text-xs text-muted-foreground">
          <summary class="cursor-pointer hover:text-foreground">Or enter Chat ID manually (e.g. for a group)</summary>
          <div class="mt-2 flex flex-wrap gap-2">
            <Input
              id="ucf-TG_CHAT_ID"
              type="text"
              placeholder={chatStatus()?.set ? `Current: ${chatStatus()!.masked ?? "set"}` : "123456789 (a group starts with -)"}
              value={manualChatId()}
              onInput={(e) => setManualChatId(e.currentTarget.value)}
              disabled={busy() !== null}
              autocomplete="off"
              spellcheck={false}
              class="min-w-[12rem] flex-1 font-mono text-sm"
            />
            <Button size="sm" variant="outline" onClick={handleManualSave} disabled={busy() !== null || !manualChatId().trim()}>
              {busy() === "manual" ? "Saving…" : "Save Chat ID"}
            </Button>
          </div>
        </details>

        <Show when={error()}>
          <p class="text-xs text-bad">{error()}</p>
        </Show>
      </CardContent>

      <ConnectBotDialog
        open={showConnectBotDialog()}
        onOpenChange={setShowConnectBotDialog}
        initialBotName={props.meta?.bot_name && !props.meta.bot_name.toLowerCase().includes("codexonebyhitesh") ? props.meta.bot_name : ""}
        onConfirm={handleConfirmConnect}
        isConnecting={busy() === "link"}
      />
    </Card>
  );
}

// ------------------------------------------------------------------------------------------------
// CustomFieldEditor
// ------------------------------------------------------------------------------------------------
function CustomFieldEditor(props: {
  keyName: string;
  label: string;
  placeholder: string;
  secret?: boolean;
  status?: KeyStatus;
  onSaved: () => void;
}) {
  const [val, setVal] = createSignal("");
  const [saving, setSaving] = createSignal(false);

  async function handleSave() {
    if (!val().trim()) return;
    setSaving(true);
    try {
      await putUserIntegration(props.keyName, val().trim());
      setVal("");
      props.onSaved();
      toast.success(`${props.label} saved`);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Failed to save.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    setSaving(true);
    try {
      await deleteUserIntegration(props.keyName);
      props.onSaved();
      toast.success(`${props.label} removed`);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Failed to delete.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div class="grid gap-1.5">
      <div class="flex items-center justify-between">
        <span class="text-xs font-medium text-foreground">{props.label}</span>
        <Show
          when={props.status?.set}
          fallback={<span class="text-[11px] text-muted-foreground">Not set</span>}
        >
          <span class="inline-flex items-center gap-1 text-[11px] text-ok">
            <Check class="size-3" />
            Set{props.status!.masked ? ` (${props.status!.masked})` : ""}
          </span>
        </Show>
      </div>
      <div class="flex gap-2">
        <Input
          type={props.secret ? "password" : "text"}
          placeholder={props.status?.set ? "Enter a new value to replace" : props.placeholder}
          value={val()}
          onInput={(e) => setVal(e.currentTarget.value)}
          disabled={saving()}
          autocomplete="off"
          class="h-8 font-mono text-xs"
        />
        <Button size="sm" variant="outline" class="h-8 text-xs shrink-0" onClick={handleSave} disabled={saving() || !val().trim()}>
          {saving() ? "…" : "Save"}
        </Button>
        <Show when={props.status?.set}>
          <Button size="sm" variant="ghost" class="h-8 text-xs text-bad hover:bg-bad/10" onClick={handleDelete} disabled={saving()}>
            Remove
          </Button>
        </Show>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------------------------------------
// YouTube 1-Click Connect + Disconnect + Channel Display
// ------------------------------------------------------------------------------------------------
function YouTubeSection(props: {
  statuses: Record<string, KeyStatus>;
  meta?: YouTubeMeta;
  onSaved: () => void;
}) {
  const [busy, setBusy] = createSignal<null | "link" | "unlink" | "privacy">(null);
  const [error, setError] = createSignal<string | null>(null);
  const [privacy, setPrivacy] = createSignal(props.meta?.privacy || "public");

  const connected = () => Boolean(props.meta?.connected || props.statuses.YT_REFRESH_TOKEN?.set);

  createEffect(() => {
    if (props.meta?.privacy) setPrivacy(props.meta.privacy);
  });

  async function handleConnect() {
    setBusy("link");
    setError(null);
    try {
      const res = await createYouTubeLink();
      window.location.href = res.url;
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not initialize YouTube connection.");
      setBusy(null);
    }
  }

  async function handleUnlink() {
    setBusy("unlink");
    setError(null);
    try {
      await unlinkYouTube();
      props.onSaved();
      toast.success("YouTube channel disconnected");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not disconnect YouTube.");
    } finally {
      setBusy(null);
    }
  }

  async function handlePrivacyChange(newPrivacy: string) {
    setPrivacy(newPrivacy);
    setBusy("privacy");
    try {
      await putUserIntegration("YT_PRIVACY", newPrivacy);
      props.onSaved();
      toast.success(`YouTube upload privacy set to ${newPrivacy}`);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not update privacy setting.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <Card class="overflow-hidden border-border/80">
      <CardHeader class="pb-3">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div class="flex items-center gap-2.5">
            <div class="flex size-9 items-center justify-center rounded-lg bg-red-600/10 text-red-600 dark:bg-red-600/20 dark:text-red-400">
              <YouTubeIcon class="size-5" />
            </div>
            <div>
              <CardTitle class="text-base font-semibold">YouTube Shorts</CardTitle>
              <p class="text-xs text-muted-foreground">
                Auto-publish approved 20–25s videos directly to your YouTube channel as Shorts.
              </p>
            </div>
          </div>
          <Show
            when={connected()}
            fallback={
              <span class="inline-flex items-center gap-1 text-xs text-muted-foreground">
                <CircleDashed class="size-3.5" />
                Not connected
              </span>
            }
          >
            <span class="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-xs font-medium text-emerald-500 dark:text-emerald-400">
              <Check class="size-3.5" />
              Connected
            </span>
          </Show>
        </div>
      </CardHeader>
      <CardContent class="grid gap-4 pt-1">
        <Show
          when={connected()}
          fallback={
            <div class="flex flex-col gap-3 rounded-xl border border-dashed border-border/80 bg-muted/20 p-5 text-center sm:text-left">
              <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div>
                  <h4 class="text-sm font-semibold text-foreground">Link your YouTube channel in 1 click</h4>
                  <p class="mt-0.5 max-w-prose text-xs text-muted-foreground">
                    Authorize Mintly to upload approved videos to your YouTube channel as Shorts. No Google Cloud Console or developer keys required.
                  </p>
                </div>
                <Button
                  size="sm"
                  onClick={handleConnect}
                  disabled={busy() !== null}
                  class="shrink-0 bg-red-600 text-white hover:bg-red-700 dark:bg-red-600 dark:hover:bg-red-700"
                >
                  <Show when={busy() === "link"} fallback={<><YouTubeIcon class="mr-1.5 size-4" />Connect YouTube</>}>
                    <LoaderCircle class="mr-1.5 size-3.5 animate-spin" />
                    Opening Google…
                  </Show>
                </Button>
              </div>
            </div>
          }
        >
          <div class="grid gap-4 rounded-xl border border-border/70 bg-card/60 p-4">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div class="flex items-center gap-3">
                <Show
                  when={props.meta?.channel_thumb}
                  fallback={
                    <div class="flex size-11 items-center justify-center rounded-full bg-muted text-muted-foreground">
                      <YouTubeIcon class="size-5" />
                    </div>
                  }
                >
                  <img
                    src={props.meta!.channel_thumb!}
                    alt={props.meta?.channel_title || "YouTube Channel"}
                    class="size-11 rounded-full border border-border object-cover"
                  />
                </Show>
                <div>
                  <h4 class="text-sm font-semibold text-foreground">
                    {props.meta?.channel_title || "Connected YouTube Channel"}
                  </h4>
                  <p class="text-xs text-muted-foreground">
                    {props.meta?.channel_handle || props.meta?.channel_id || "Ready to publish Shorts"}
                  </p>
                </div>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={handleUnlink}
                disabled={busy() !== null}
                class="text-xs text-bad hover:bg-bad/10 hover:text-bad"
              >
                <Show when={busy() === "unlink"} fallback={<><Unlink class="mr-1.5 size-3.5" />Disconnect</>}>
                  <LoaderCircle class="mr-1.5 size-3.5 animate-spin" />
                  Disconnecting…
                </Show>
              </Button>
            </div>

            <div class="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 pt-3">
              <div>
                <Label for="yt-privacy-select" class="text-xs font-medium">
                  Upload Privacy
                </Label>
                <p class="text-[11px] text-muted-foreground">
                  Controls whether uploaded Shorts are immediately visible to everyone.
                </p>
              </div>
              <select
                id="yt-privacy-select"
                value={privacy()}
                onChange={(e) => handlePrivacyChange(e.currentTarget.value)}
                disabled={busy() !== null}
                class="h-8 rounded-md border border-input bg-background px-2.5 text-xs shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary"
              >
                <option value="public">Public (Recommended for Shorts)</option>
                <option value="unlisted">Unlisted</option>
                <option value="private">Private</option>
              </select>
            </div>
          </div>
        </Show>

        <details class="text-xs text-muted-foreground">
          <summary class="cursor-pointer hover:text-foreground">
            Advanced: Enter custom Google Cloud credentials
          </summary>
          <div class="mt-3 grid gap-3 rounded-lg border border-border/60 bg-muted/20 p-3.5">
            <p class="text-[11px] text-muted-foreground leading-relaxed">
              If your organization uses its own dedicated Google Cloud OAuth Client ID, you can override the central platform credentials here.
            </p>
            <CustomFieldEditor
              keyName="YT_CLIENT_ID"
              label="Custom OAuth Client ID"
              placeholder="....apps.googleusercontent.com"
              status={props.statuses.YT_CLIENT_ID}
              onSaved={props.onSaved}
            />
            <CustomFieldEditor
              keyName="YT_CLIENT_SECRET"
              label="Custom OAuth Client Secret"
              placeholder="GOCSPX-..."
              secret
              status={props.statuses.YT_CLIENT_SECRET}
              onSaved={props.onSaved}
            />
          </div>
        </details>

        <Show when={error()}>
          <p class="text-xs text-bad">{error()}</p>
        </Show>
      </CardContent>
    </Card>
  );
}

// ------------------------------------------------------------------------------------------------
// Instagram 1-Click Connect + Disconnect + Profile Display
// ------------------------------------------------------------------------------------------------
function InstagramSection(props: {
  statuses: Record<string, KeyStatus>;
  meta?: InstagramMeta;
  onSaved: () => void;
}) {
  const [busy, setBusy] = createSignal<null | "link" | "unlink">(null);
  const [error, setError] = createSignal<string | null>(null);

  const connected = () => Boolean(props.meta?.connected || (props.statuses.IG_ACCESS_TOKEN?.set && props.statuses.IG_USER_ID?.set));

  async function handleConnect() {
    setBusy("link");
    setError(null);
    try {
      const res = await createInstagramLink();
      window.location.href = res.url;
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not initialize Instagram connection.");
      setBusy(null);
    }
  }

  async function handleUnlink() {
    setBusy("unlink");
    setError(null);
    try {
      await unlinkInstagram();
      props.onSaved();
      toast.success("Instagram account disconnected");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not disconnect Instagram.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <Card class="overflow-hidden border-border/80">
      <CardHeader class="pb-3">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div class="flex items-center gap-2.5">
            <div class="flex size-9 items-center justify-center rounded-lg bg-pink-500/10 text-pink-500 dark:bg-pink-500/20 dark:text-pink-400">
              <InstagramIcon class="size-5" />
            </div>
            <div>
              <CardTitle class="text-base font-semibold">Instagram Professional</CardTitle>
              <p class="text-xs text-muted-foreground">
                Auto-publish approved 20–25s Reels and multi-slide carousels directly to your Instagram account.
              </p>
            </div>
          </div>
          <Show
            when={connected()}
            fallback={
              <span class="inline-flex items-center gap-1 text-xs text-muted-foreground">
                <CircleDashed class="size-3.5" />
                Not connected
              </span>
            }
          >
            <span class="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-xs font-medium text-emerald-500 dark:text-emerald-400">
              <Check class="size-3.5" />
              Connected
            </span>
          </Show>
        </div>
      </CardHeader>
      <CardContent class="grid gap-4 pt-1">
        <Show
          when={connected()}
          fallback={
            <div class="flex flex-col gap-3 rounded-xl border border-border/70 bg-card/40 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p class="text-sm font-medium text-foreground">Connect with Meta in 1 click</p>
                <p class="text-xs text-muted-foreground">
                  Authorize Mintly to publish approved reels &amp; carousels to your Instagram Creator or Business account.
                </p>
              </div>
              <Button
                size="sm"
                onClick={handleConnect}
                disabled={busy() !== null}
                class="shrink-0 bg-gradient-to-r from-pink-600 to-rose-600 text-white hover:from-pink-700 hover:to-rose-700 font-medium"
              >
                <Show
                  when={busy() === "link"}
                  fallback={<><InstagramIcon class="mr-1.5 size-4" />Connect Instagram<ExternalLink class="ml-1.5 size-3.5 opacity-70" /></>}
                >
                  <LoaderCircle class="mr-1.5 size-3.5 animate-spin" />
                  Opening Meta…
                </Show>
              </Button>
            </div>
          }
        >
          <div class="grid gap-4 rounded-xl border border-border/70 bg-card/60 p-4">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div class="flex items-center gap-3">
                <Show
                  when={props.meta?.profile_picture}
                  fallback={
                    <div class="flex size-11 items-center justify-center rounded-full bg-muted text-muted-foreground">
                      <InstagramIcon class="size-5 text-pink-500" />
                    </div>
                  }
                >
                  <img
                    src={props.meta!.profile_picture!}
                    alt={props.meta?.username || "Instagram Profile"}
                    class="size-11 rounded-full border border-border object-cover"
                  />
                </Show>
                <div>
                  <h4 class="text-sm font-semibold text-foreground">
                    {props.meta?.name || (props.meta?.username ? `@${props.meta.username}` : "Connected Instagram Account")}
                  </h4>
                  <p class="text-xs text-muted-foreground">
                    {props.meta?.username ? `@${props.meta.username} · ` : ""}ID: {props.meta?.account_id || props.statuses.IG_USER_ID?.masked || "Linked"}
                  </p>
                </div>
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={handleUnlink}
                disabled={busy() !== null}
                class="text-xs text-bad hover:border-bad/40 hover:bg-bad/10"
              >
                <Show when={busy() === "unlink"} fallback={<><Unlink class="mr-1.5 size-3.5" />Disconnect</>}>
                  <LoaderCircle class="mr-1.5 size-3.5 animate-spin" />
                  Disconnecting…
                </Show>
              </Button>
            </div>
          </div>
        </Show>

        <details class="text-xs text-muted-foreground">
          <summary class="cursor-pointer hover:text-foreground">
            Advanced: Enter custom Meta App credentials or manual access token
          </summary>
          <div class="mt-3 grid gap-3 rounded-lg border border-border/60 bg-muted/20 p-3.5">
            <p class="text-[11px] text-muted-foreground leading-relaxed">
              If your organization uses its own Meta App or manual long-lived token from Graph API Explorer, you can override platform defaults here.
            </p>
            <CustomFieldEditor
              keyName="IG_APP_ID"
              label="Custom Meta App ID"
              placeholder="123456789012345"
              status={props.statuses.IG_APP_ID}
              onSaved={props.onSaved}
            />
            <CustomFieldEditor
              keyName="IG_APP_SECRET"
              label="Custom Meta App Secret"
              placeholder="a1b2c3d4e5..."
              secret
              status={props.statuses.IG_APP_SECRET}
              onSaved={props.onSaved}
            />
            <CustomFieldEditor
              keyName="IG_USER_ID"
              label="Manual Instagram User ID"
              placeholder="17841400000000000"
              status={props.statuses.IG_USER_ID}
              onSaved={props.onSaved}
            />
            <CustomFieldEditor
              keyName="IG_ACCESS_TOKEN"
              label="Manual Access Token"
              placeholder="EAA..."
              secret
              status={props.statuses.IG_ACCESS_TOKEN}
              onSaved={props.onSaved}
            />
          </div>
        </details>

        <Show when={error()}>
          <p class="text-xs text-bad">{error()}</p>
        </Show>
      </CardContent>
    </Card>
  );
}

// ------------------------------------------------------------------------------------------------
// Full component
// ------------------------------------------------------------------------------------------------
export function UserIntegrations() {
  const [statuses, setStatuses] = createSignal<Record<string, KeyStatus>>({});
  const [tgMeta, setTgMeta] = createSignal<TelegramMeta | undefined>(undefined);
  const [ytMeta, setYtMeta] = createSignal<YouTubeMeta | undefined>(undefined);
  const [igMeta, setIgMeta] = createSignal<InstagramMeta | undefined>(undefined);
  const [loadError, setLoadError] = createSignal<string | null>(null);

  function load() {
    getUserIntegrations()
      .then((r) => {
        setStatuses(r.values);
        setTgMeta(r.telegram);
        setYtMeta(r.youtube);
        setIgMeta(r.instagram);
        setLoadError(null);
      })
      .catch((e) => setLoadError(e instanceof ApiError ? e.message : "Couldn't load integration status."));
  }

  onMount(() => {
    load();

    const params = new URLSearchParams(window.location.search);
    if (params.get("connected") === "youtube") {
      toast.success("YouTube channel connected!", {
        description: "Your channel is now ready for auto-publishing approved YouTube Shorts.",
      });
      load();
      params.delete("connected");
      const next = window.location.pathname + (params.toString() ? `?${params}` : "");
      window.history.replaceState({}, "", next);
    } else if (params.get("connected") === "instagram") {
      toast.success("Instagram account connected!", {
        description: "Your account is now ready for auto-publishing approved reels and carousels.",
      });
      load();
      params.delete("connected");
      const next = window.location.pathname + (params.toString() ? `?${params}` : "");
      window.history.replaceState({}, "", next);
    } else if (params.get("error")?.startsWith("youtube")) {
      const err = params.get("error") || "";
      const msg = err.includes("no_youtube_channel")
        ? "No YouTube channel found on this Google account. Please create a channel on youtube.com first."
        : "YouTube connection was cancelled or rejected. Please try again.";
      toast.error("Could not connect YouTube", { description: msg });
      params.delete("error");
      const next = window.location.pathname + (params.toString() ? `?${params}` : "");
      window.history.replaceState({}, "", next);
    } else if (params.get("error")?.startsWith("instagram")) {
      const err = params.get("error") || "";
      const msg = err.includes("access_denied")
        ? "Instagram connection permission was declined. Please try again."
        : "Instagram connection could not be completed. Please try again.";
      toast.error("Could not connect Instagram", { description: msg });
      params.delete("error");
      const next = window.location.pathname + (params.toString() ? `?${params}` : "");
      window.history.replaceState({}, "", next);
    }
  });

  return (
    <div class="grid gap-6">
      <div>
        <p class="label-mono">My Integrations</p>
        <h2 class="mt-1 font-heading text-2xl font-semibold tracking-tight">Your publishing accounts</h2>
        <p class="mt-2 max-w-prose text-sm text-muted-foreground">
          Connect your Telegram chat, Instagram account, and YouTube channel. These are stored securely and used only for your content.
        </p>
      </div>
      <Show when={loadError()}>
        <p class="rounded-md border border-bad/40 bg-bad/10 p-4 text-sm text-bad">{loadError()}</p>
      </Show>
      <TelegramSection statuses={statuses()} meta={tgMeta()} onSaved={load} />
      <InstagramSection statuses={statuses()} meta={igMeta()} onSaved={load} />
      <YouTubeSection statuses={statuses()} meta={ytMeta()} onSaved={load} />
    </div>
  );
}
