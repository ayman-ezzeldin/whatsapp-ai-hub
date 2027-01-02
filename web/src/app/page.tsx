"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

type HealthResponse = {
  status: string;
  service: string;
  step: number;
  dbConnected?: boolean;
  timestamp: string;
};

type User = {
  id: number;
  name: string;
  email: string;
  role: "admin" | "agent";
};

export default function HomePage() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [error, setError] = useState<string | null>(null);

  const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

  useEffect(() => {
    fetch(`${apiUrl}/health`)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((data: HealthResponse) => setHealth(data))
      .catch((err: Error) => setError(err.message));

    const token = localStorage.getItem("hub_token");
    if (!token) return;
    fetch(`${apiUrl}/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => {
        if (!res.ok) throw new Error("unauthorized");
        return res.json();
      })
      .then((data: { user: User }) => setUser(data.user))
      .catch(() => {
        localStorage.removeItem("hub_token");
        localStorage.removeItem("hub_user");
        setUser(null);
      });
  }, [apiUrl]);

  function handleLogout() {
    localStorage.removeItem("hub_token");
    localStorage.removeItem("hub_user");
    setUser(null);
  }

  return (
    <main className="max-w-3xl mx-auto px-6 py-16">
      <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-8 shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="inline-block rounded-full bg-emerald-500/15 border border-emerald-500/40 px-3 py-1 text-xs font-semibold text-emerald-300">
            Step 2 — DB Schema + JWT Auth
          </span>
          {user ? (
            <div className="flex items-center gap-3 text-xs">
              <span className="text-slate-300">
                مرحباً، <strong className="text-white">{user.name}</strong> ({user.role})
              </span>
              <button
                onClick={handleLogout}
                className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-slate-200 hover:border-red-400/60 hover:text-red-200 transition"
              >
                تسجيل خروج
              </button>
            </div>
          ) : (
            <Link
              href="/login"
              className="rounded-lg bg-sky-600 hover:bg-sky-500 px-4 py-1.5 text-xs font-semibold text-white transition"
            >
              تسجيل الدخول
            </Link>
          )}
        </div>

        <h1 className="mt-4 text-3xl font-bold text-white">
          WhatsApp &amp; Web AI Support Hub
        </h1>
        <p className="mt-2 text-slate-400 leading-relaxed">
          الخطوة 2 جاهزة: جداول{" "}
          <strong className="text-slate-200">PostgreSQL + pgvector</strong> الخمسة
          متأسسة تلقائياً (
          <code className="text-sky-300 text-xs">
            users, conversations, messages, knowledge_chunks, ai_usage_logs
          </code>
          ) مع نظام دخول <strong className="text-slate-200">JWT Auth</strong>{" "}
          للموظفين والأدمن.
        </p>

        <div className="mt-5 flex flex-wrap gap-3">
          <Link
            href="/inbox"
            className="rounded-xl bg-sky-600 hover:bg-sky-500 px-5 py-2.5 text-sm font-semibold text-white transition"
          >
            📥 فتح Live Inbox (للموظف)
          </Link>
          <Link
            href="/orders"
            className="rounded-xl border border-emerald-400/40 bg-emerald-500/15 hover:bg-emerald-500/25 px-5 py-2.5 text-sm font-semibold text-emerald-200 transition"
          >
            📦 الطلبات (/orders)
          </Link>
          <Link
            href="/analytics"
            className="rounded-xl border border-sky-400/35 bg-sky-500/10 hover:bg-sky-500/20 px-5 py-2.5 text-sm font-semibold text-sky-200 transition"
          >
            📊 الإحصائيات
          </Link>
          <Link
            href="/knowledge"
            className="rounded-xl border border-violet-400/35 bg-violet-500/10 hover:bg-violet-500/20 px-5 py-2.5 text-sm font-semibold text-violet-200 transition"
          >
            📚 قاعدة المعرفة
          </Link>
          <Link
            href="/chat"
            className="rounded-xl border border-slate-700 bg-slate-800 hover:border-emerald-400/60 px-5 py-2.5 text-sm font-semibold text-slate-100 transition"
          >
            💬 فتح شات العميل (/chat)
          </Link>
        </div>

        <div className="mt-6 rounded-xl border border-slate-800 bg-slate-950/70 p-4 font-mono text-sm" dir="ltr">
          <p className="text-slate-400 text-xs mb-2">GET {apiUrl}/health</p>
          {health ? (
            <pre className="text-emerald-300 overflow-x-auto">
              {JSON.stringify(health, null, 2)}
            </pre>
          ) : error ? (
            <p className="text-amber-300">
              API not reachable yet ({error}). Start it with: cd api &amp;&amp; npm run dev
            </p>
          ) : (
            <p className="text-slate-400">Checking API connection...</p>
          )}
        </div>
      </div>
    </main>
  );
}
