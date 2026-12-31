"use client";

import { useEffect, useState } from "react";

type HealthResponse = {
  status: string;
  service: string;
  step: number;
  timestamp: string;
};

export default function HomePage() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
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
  }, [apiUrl]);

  return (
    <main className="max-w-3xl mx-auto px-6 py-16">
      <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-8 shadow-xl">
        <span className="inline-block rounded-full bg-emerald-500/15 border border-emerald-500/40 px-3 py-1 text-xs font-semibold text-emerald-300">
          Step 1 — Scaffold Ready
        </span>
        <h1 className="mt-4 text-3xl font-bold text-white">
          WhatsApp &amp; Web AI Support Hub
        </h1>
        <p className="mt-2 text-slate-400 leading-relaxed">
          الواجهة الأساسية (`Next.js`) جاهزة ومربوطة بـ **`NestJS` API** — الخطوات الجاية
          هتضيف الـ Auth، شاشة الـ **Live Inbox**، زرار **Take Over / Resume AI**، وربط
          **WhatsApp Cloud API**.
        </p>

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
