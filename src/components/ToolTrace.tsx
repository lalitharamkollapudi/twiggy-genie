"use client";

import { useState } from "react";
import { CheckCircle2, ChevronDown, ChevronRight, Loader2, ShieldAlert, Wrench } from "lucide-react";

export interface ToolTraceEntry {
  id: string;
  toolName: string;
  state: string;
  input?: unknown;
  output?: unknown;
}

export function ToolTrace({ traces }: { traces: ToolTraceEntry[] }) {
  const [expandedId, setExpandedId] = useState<string | null>(null);

  if (traces.length === 0) return null;

  return (
    <div className="mt-2.5 space-y-1.5">
      {traces.map((trace) => {
        const isOpen = expandedId === trace.id;
        const outputObj =
          trace.output && typeof trace.output === "object"
            ? (trace.output as Record<string, unknown>)
            : null;
        const structured =
          outputObj?.structuredContent && typeof outputObj.structuredContent === "object"
            ? (outputObj.structuredContent as Record<string, unknown>)
            : outputObj;
        const errorObj =
          structured?.error && typeof structured.error === "object"
            ? (structured.error as Record<string, unknown>)
            : null;
        const isBlocked = structured?.ok === false || outputObj?.isError === true;
        const errorCode = typeof errorObj?.code === "string" ? errorObj.code : "blocked";
        const isDone =
          trace.state === "output-available" ||
          trace.state === "result" ||
          trace.output !== undefined;

        return (
          <div
            key={trace.id}
            className="overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--bg)] text-xs"
          >
            <button
              type="button"
              onClick={() => setExpandedId(isOpen ? null : trace.id)}
              className="flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left hover:bg-[var(--surface-muted)]"
            >
              <span className="flex items-center gap-1.5 font-medium text-[var(--text)]">
                {!isDone ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--brand)]" />
                ) : isBlocked ? (
                  <ShieldAlert className="h-3.5 w-3.5 text-red-600" />
                ) : (
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                )}
                <Wrench className="h-3 w-3 text-[var(--text-muted)]" />
                <span className="font-mono">{trace.toolName}</span>
                {isBlocked && (
                  <span className="rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-semibold text-red-700">
                    {errorCode}
                  </span>
                )}
              </span>
              {isOpen ? (
                <ChevronDown className="h-3.5 w-3.5 text-[var(--text-muted)]" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5 text-[var(--text-muted)]" />
              )}
            </button>

            {isOpen && (
              <div className="space-y-2 border-t border-[var(--border)] bg-white p-2.5 font-mono text-[11px] text-[var(--text-muted)]">
                {trace.input !== undefined && (
                  <div>
                    <div className="mb-0.5 font-sans font-semibold uppercase tracking-wide text-[10px] text-[var(--text)]">
                      Input
                    </div>
                    <pre className="max-h-36 overflow-auto whitespace-pre-wrap break-all rounded bg-[var(--bg)] p-2">
                      {JSON.stringify(trace.input, null, 2)}
                    </pre>
                  </div>
                )}
                {trace.output !== undefined && (
                  <div>
                    <div className="mb-0.5 font-sans font-semibold uppercase tracking-wide text-[10px] text-[var(--text)]">
                      Output
                    </div>
                    <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-all rounded bg-[var(--bg)] p-2">
                      {JSON.stringify(trace.output, null, 2)}
                    </pre>
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
