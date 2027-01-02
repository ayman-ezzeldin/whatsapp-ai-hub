"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

type Summary = {
  conversations: {
    total: number;
    whatsapp: number;
    web: number;
    aiActive: number;
    humanHandoff: number;
  };
  messages: {
    total: number;
    customer: number;
    ai: number;
    agent: number;
    audio: number;
  };
  knowledgeArticles: number;
  aiUsage: {
    calls: number;
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
    avgLatencyMs: number;
    estimatedPaidCostUsd: number;
  };
  recentLogs: Array<{
    id: number;
    provider: string;
    model: string;
    prompt_tokens: number;
    completion_tokens: number;
    latency_ms: number;
    created_at: string;
  }>;
};

export default function AnalyticsPage() {
  const router = useRouter();
  const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";
  const [data, setData] = useState<Summary | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const token = localStorage.getItem("hub_token");
    if (!token) {
      router.push("/login");
      return;
    }

    fetch(`${apiUrl}/analytics/summary`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => {
        if (res.status === 401) {
          localStorage.removeItem("hub_token");
          router.push("/login");
          return null;
        }
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((json: Summary | null) => {
        if (json) setData(json);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load analytics"));
  }, [apiUrl, router]);

  return (
    <div className="min-h-screen bg-[#0b0f19] text-slate-100 flex flex-col">
      <header className="px-5 py-3 border-b border-slate-800 bg-slate-950 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link href="/" className="text-sm font-bold text-white hover:text-sky-300">
            WhatsApp &amp; Web AI Hub
          </Link>
          <span className="rounded-full bg-sky-500/15 border border-sky-500/35 px-2.5 py-0.5 text-[11px] text-sky-300">
            Usage &amp; Cost Analytics
          </span>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/knowledge"
            className="h-8 inline-flex items-center rounded-lg border border-violet-400/35 bg-violet-500/10 hover:bg-violet-500/20 px-3 text-xs text-violet-200 transition"
          >
            📚 قاعدة المعرفة
          </Link>
          <Link
            href="/inbox"
            className="h-8 inline-flex items-center rounded-lg border border-slate-700 bg-slate-900 px-3 text-xs text-slate-200 hover:border-sky-400 transition"
          >
            ← Live Inbox
          </Link>
        </div>
      </header>

      <main className="max-w-6xl w-full mx-auto p-6 space-y-6">
        {error && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-sm text-rose-300">
            {error}
          </div>
        )}

        {!data ? (
          <div className="text-sm text-slate-400">جاري تحميل الإحصائيات...</div>
        ) : (
          <>
            {/* KPI Cards */}
            <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
                <p className="text-xs text-slate-400">إجمالي المحادثات</p>
                <p className="mt-2 text-3xl font-bold text-white">{data.conversations.total}</p>
                <p className="mt-2 text-[11px] text-slate-400">
                  WA: {data.conversations.whatsapp} · Web: {data.conversations.web}
                </p>
              </div>

              <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
                <p className="text-xs text-slate-400">إجمالي الرسائل</p>
                <p className="mt-2 text-3xl font-bold text-white">{data.messages.total}</p>
                <p className="mt-2 text-[11px] text-slate-400">
                  عميل: {data.messages.customer} · AI: {data.messages.ai} · موظف: {data.messages.agent}
                </p>
              </div>

              <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
                <p className="text-xs text-slate-400">استدعاءات الـ AI / السرعة</p>
                <p className="mt-2 text-3xl font-bold text-sky-300">{data.aiUsage.calls}</p>
                <p className="mt-2 text-[11px] text-slate-400">
                  متوسط الاستجابة: {data.aiUsage.avgLatencyMs} ms
                </p>
              </div>

              <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
                <p className="text-xs text-slate-400">إجمالي التوكنز (تقدير مدفوع)</p>
                <p className="mt-2 text-3xl font-bold text-emerald-300">
                  {data.aiUsage.totalTokens.toLocaleString()}
                </p>
                <p className="mt-2 text-[11px] text-slate-400" dir="ltr">
                  Free Tier ($0) · Est. paid: ${data.aiUsage.estimatedPaidCostUsd}
                </p>
              </div>
            </section>

            {/* Secondary breakdown */}
            <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4 flex items-center justify-between">
                <span className="text-xs text-slate-400">محادثات بوضع AI</span>
                <span className="text-lg font-bold text-sky-300">{data.conversations.aiActive}</span>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4 flex items-center justify-between">
                <span className="text-xs text-slate-400">محادثات مع موظف (Handoff)</span>
                <span className="text-lg font-bold text-amber-300">{data.conversations.humanHandoff}</span>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4 flex items-center justify-between">
                <span className="text-xs text-slate-400">مقالات RAG / فويس نوت</span>
                <span className="text-lg font-bold text-violet-300">
                  {data.knowledgeArticles} / {data.messages.audio}
                </span>
              </div>
            </section>

            {/* Recent AI logs table */}
            <section className="rounded-2xl border border-slate-800 bg-slate-900/70 overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-800 font-bold text-sm text-white">
                آخر 15 استدعاء للذكاء الاصطناعي (ai_usage_logs)
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-right" dir="ltr">
                  <thead className="bg-slate-950/70 text-slate-400">
                    <tr>
                      <th className="px-4 py-3 text-left">ID</th>
                      <th className="px-4 py-3 text-left">Model</th>
                      <th className="px-4 py-3 text-left">Prompt Tokens</th>
                      <th className="px-4 py-3 text-left">Output Tokens</th>
                      <th className="px-4 py-3 text-left">Latency</th>
                      <th className="px-4 py-3 text-left">Time</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {data.recentLogs.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                          No AI usage logs yet.
                        </td>
                      </tr>
                    ) : (
                      data.recentLogs.map((log) => (
                        <tr key={log.id} className="hover:bg-slate-800/40">
                          <td className="px-4 py-2.5 text-slate-400">#{log.id}</td>
                          <td className="px-4 py-2.5 text-sky-300 font-mono">{log.model}</td>
                          <td className="px-4 py-2.5 text-slate-200">{log.prompt_tokens}</td>
                          <td className="px-4 py-2.5 text-slate-200">{log.completion_tokens}</td>
                          <td className="px-4 py-2.5 text-emerald-300">{log.latency_ms} ms</td>
                          <td className="px-4 py-2.5 text-slate-400">
                            {new Date(log.created_at).toLocaleString()}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}
      </main>
    </div>
  );
}
