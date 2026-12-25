"use client";

import { useEffect, useRef, useState } from "react";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import { Mic, MicOff, Send, ShieldCheck, Sparkles } from "lucide-react";
import { ToolTrace, type ToolTraceEntry } from "./ToolTrace";

interface SpeechRecognitionResultEvent {
  results: ArrayLike<{ 0: { transcript: string } }>;
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((event: SpeechRecognitionResultEvent) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}

interface ChatProps {
  onToolCompleted: () => Promise<void>;
  externalPrompt?: string | null;
  onExternalPromptConsumed?: () => void;
}

const SUGGESTIONS = [
  "Find me a peanut-free veg meal under ₹300",
  "Show me Jain or vegan bowls nearby",
  "What's in my cart right now?",
  "Check my safety profile",
];

function extractToolTraces(parts: unknown[], messageId: string): ToolTraceEntry[] {
  const traces: ToolTraceEntry[] = [];
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i] as Record<string, unknown> | null;
    if (!part || typeof part !== "object") continue;
    const type = String(part.type ?? "");
    if (type.startsWith("tool-") || type === "dynamic-tool") {
      traces.push({
        id: String(part.toolCallId ?? `${messageId}-tool-${i}`),
        toolName: String(part.toolName ?? type.replace(/^tool-/, "")),
        state: String(part.state ?? "pending"),
        input: part.input ?? part.args,
        output: part.output ?? part.result,
      });
    }
  }
  return traces;
}

function formatChatError(err: Error): string {
  const raw = err.message?.trim();
  if (!raw || raw === "An error occurred.") {
    return "Something went wrong while generating a response. Please try again.";
  }
  if (raw.startsWith("{")) {
    try {
      const parsed = JSON.parse(raw) as { error?: unknown };
      if (typeof parsed.error === "string" && parsed.error.trim()) {
        return parsed.error;
      }
    } catch {
      // fall through to raw message
    }
  }
  return raw;
}

export function Chat({
  onToolCompleted,
  externalPrompt,
  onExternalPromptConsumed,
}: ChatProps) {
  const [input, setInput] = useState("");
  const [listening, setListening] = useState(false);
  const [voiceSupported, setVoiceSupported] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  const { messages, sendMessage, status, error } = useChat({
    transport: new DefaultChatTransport({ api: "/api/chat" }),
    onFinish: async () => {
      await onToolCompleted();
    },
  });

  useEffect(() => {
    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    setVoiceSupported(Boolean(w.SpeechRecognition || w.webkitSpeechRecognition));
  }, []);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, status]);

  useEffect(() => {
    if (externalPrompt) {
      setInput(externalPrompt);
      onExternalPromptConsumed?.();
    }
  }, [externalPrompt, onExternalPromptConsumed]);

  function toggleVoice() {
    if (!voiceSupported) return;
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }

    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const SpeechCtor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!SpeechCtor) return;

    const recognition = new SpeechCtor();
    recognition.lang = "en-IN";
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognition.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript ?? "";
      if (transcript) {
        setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
    };
    recognition.onerror = () => setListening(false);
    recognition.onend = () => setListening(false);
    recognitionRef.current = recognition;
    setListening(true);
    recognition.start();
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || status === "submitted" || status === "streaming") return;
    sendMessage({ text: trimmed });
    setInput("");
  }

  const isBusy = status === "submitted" || status === "streaming";

  return (
    <div className="flex h-[calc(100vh-8.5rem)] min-h-[520px] flex-col rounded-2xl border border-[var(--border)] bg-white shadow-sm">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-[var(--border)] px-4 py-3">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-[var(--brand)]" />
          <span className="text-sm font-bold text-[var(--text)]">Safe Food Assistant</span>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700">
          <ShieldCheck className="h-3.5 w-3.5" />
          Confirmation required before ordering
        </span>
      </div>

      {/* Messages */}
      <div className="flex-1 space-y-4 overflow-y-auto p-4">
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center">
            <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--surface-muted)] text-[var(--brand)]">
              <Sparkles className="h-6 w-6" />
            </span>
            <h2 className="text-base font-bold text-[var(--text)]">
              What are you craving today?
            </h2>
            <p className="mt-1 max-w-sm text-xs text-[var(--text-muted)]">
              I check every dish against your diet, allergens, and INR budget server-side — and
              never place an order until you explicitly say yes.
            </p>
            <div className="mt-5 flex max-w-lg flex-wrap justify-center gap-2">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  disabled={isBusy}
                  onClick={() => sendMessage({ text: s })}
                  className="rounded-full border border-[var(--border)] bg-[var(--bg)] px-3.5 py-1.5 text-xs font-medium text-[var(--text)] transition hover:border-[var(--brand)] hover:bg-[var(--surface-muted)] disabled:opacity-50"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((message) => {
            const isUser = message.role === "user";
            const parts = Array.isArray(message.parts) ? message.parts : [];
            const traces = extractToolTraces(parts, message.id);

            return (
              <div
                key={message.id}
                className={`flex ${isUser ? "justify-end" : "justify-start"}`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                    isUser
                      ? "bg-[var(--brand)] text-white"
                      : "border border-[var(--border)] bg-[var(--surface-muted)]/60 text-[var(--text)]"
                  }`}
                >
                  {parts.map((part, idx) => {
                    if (part.type === "text") {
                      return (
                        <div key={idx} className="whitespace-pre-wrap">
                          {part.text}
                        </div>
                      );
                    }
                    return null;
                  })}

                  {!isUser && traces.length > 0 && <ToolTrace traces={traces} />}
                </div>
              </div>
            );
          })
        )}

        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
            {formatChatError(error)}
          </div>
        )}

        <div ref={scrollEndRef} />
      </div>

      {/* Input */}
      <form
        onSubmit={handleSubmit}
        className="flex items-center gap-2 border-t border-[var(--border)] p-3"
      >
        {voiceSupported && (
          <button
            type="button"
            onClick={toggleVoice}
            title={listening ? "Stop voice input" : "Speak your food request"}
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition ${
              listening
                ? "border-red-400 bg-red-50 text-red-600 animate-pulse"
                : "border-[var(--border)] bg-[var(--bg)] text-[var(--text-muted)] hover:text-[var(--text)]"
            }`}
          >
            {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
          </button>
        )}

        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={isBusy}
          placeholder={
            listening
              ? "Listening…"
              : "Ask for a safe dish, e.g. 'veg lunch under ₹250 without peanuts'…"
          }
          className="h-10 flex-1 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 text-sm outline-none focus:border-[var(--brand)] disabled:opacity-60"
        />

        <button
          type="submit"
          disabled={isBusy || !input.trim()}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--brand)] text-white transition hover:bg-[var(--brand-hover)] disabled:opacity-50"
          title="Send message"
        >
          <Send className="h-4 w-4" />
        </button>
      </form>
    </div>
  );
}
