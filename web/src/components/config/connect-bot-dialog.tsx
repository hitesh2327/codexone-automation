import { createEffect, createSignal } from "solid-js";
import { Bot, LoaderCircle, Send, Sparkles } from "lucide-solid";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface ConnectBotDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialBotName?: string;
  onConfirm: (botName: string) => Promise<void> | void;
  isConnecting?: boolean;
}

function sanitizeInitialName(raw?: string): string {
  if (!raw) return "";
  const lower = raw.toLowerCase().trim();
  if (lower.includes("codexonebyhitesh") || lower === "codexone assistant") {
    return "";
  }
  return raw.trim();
}

export function ConnectBotDialog(props: ConnectBotDialogProps) {
  const [name, setName] = createSignal(sanitizeInitialName(props.initialBotName));

  createEffect(() => {
    if (props.open) {
      setName(sanitizeInitialName(props.initialBotName));
    }
  });

  const handleSubmit = (e: SubmitEvent) => {
    e.preventDefault();
    const clean = name().trim();
    if (!clean || props.isConnecting) return;
    props.onConfirm(clean);
  };

  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent class="sm:max-w-md">
        <form onSubmit={handleSubmit} class="grid gap-4">
          <DialogHeader>
            <div class="mb-2 flex size-10 items-center justify-center rounded-xl bg-[var(--brand-accent)]/15 text-[var(--brand-accent)]">
              <Bot class="size-5" />
            </div>
            <DialogTitle class="text-base font-semibold">Name Your Telegram Bot</DialogTitle>
            <DialogDescription class="text-xs text-muted-foreground">
              What would you like your AI assistant bot to be called in Telegram?
              Telegram will display this as your bot's name when you connect.
            </DialogDescription>
          </DialogHeader>

          <div class="grid gap-2 py-2">
            <Label for="chatbot-name-input" class="text-xs font-medium">
              Bot Name <span class="text-[var(--brand-accent)]">*</span>
            </Label>
            <Input
              id="chatbot-name-input"
              type="text"
              value={name()}
              onInput={(e) => setName(e.currentTarget.value)}
              placeholder="e.g. My Content Assistant"
              maxLength={64}
              disabled={props.isConnecting}
              autofocus
              class="text-sm"
              required
            />
            <p class="flex items-center gap-1 text-[11px] text-muted-foreground">
              <Sparkles class="size-3 text-[var(--brand-accent)] shrink-0" />
              1–64 characters. This name will appear on your bot profile and Telegram chats.
            </p>
          </div>

          <DialogFooter class="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="ghost"
              onClick={() => props.onOpenChange(false)}
              disabled={props.isConnecting}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={props.isConnecting || !name().trim()}
              class="gap-2"
            >
              {props.isConnecting ? (
                <>
                  <LoaderCircle class="size-4 animate-spin" />
                  Connecting…
                </>
              ) : (
                <>
                  <Send class="size-4" />
                  Connect to Telegram
                </>
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
