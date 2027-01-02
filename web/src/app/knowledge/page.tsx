"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

type KnowledgeEntry = {
  id: number;
  title: string;
  content: string;
  created_at: string;
};

export default function KnowledgePage() {
  const router = useRouter();
  const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

  const [token, setToken] = useState<string | null>(null);
  const [entries, setEntries] = useState<KnowledgeEntry[]>([]);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const saved = localStorage.getItem("hub_token");
    if (!saved) {
      router.push("/login");
      return;
    }
    setToken(saved);
    fetchEntries(saved);
  }, [router]);

  async function fetchEntries(authToken: string) {
    const res = await fetch(`${apiUrl}/knowledge`, {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    if (res.status === 401) {
      localStorage.removeItem("hub_token");
      router.push("/login");
      return;
    }
    const data = (await res.json()) as { entries: KnowledgeEntry[] };
    setEntries(data.entries ?? []);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!token || !title.trim() || !content.trim() || saving) return;
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch(`${apiUrl}/knowledge`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ title: title.trim(), content: content.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || `HTTP ${res.status}`);
      setTitle("");
      setContent("");
      setMessage("✅ تم الحفظ وتحويل النص إلى Vector (pgvector) بنجاح!");
      await fetchEntries(token);
    } catch (err) {
      setError(err instanceof Error ? err.message : "فشل الحفظ");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: number) {
    if (!token || !window.confirm("هل تريد حذف هذا المقال من قاعدة المعرفة؟")) return;
    const res = await fetch(`${apiUrl}/knowledge/${id}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      setEntries((prev) => prev.filter((e) => e.id !== id));
    }
  }

  return (
    <div className="min-h-screen bg-[#0b0f19] text-slate-100 flex flex-col">
      <header className="px-5 py-3 border-b border-slate-800 bg-slate-950 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link href="/" className="text-sm font-bold text-white hover:text-sky-300">
            WhatsApp &amp; Web AI Hub
          </Link>
          <span className="rounded-full bg-violet-500/15 border border-violet-500/35 px-2.5 py-0.5 text-[11px] text-violet-300">
            RAG Knowledge Base · pgvector
          </span>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/orders"
            className="h-8 inline-flex items-center rounded-lg border border-emerald-400/35 bg-emerald-500/10 hover:bg-emerald-500/20 px-3 text-xs text-emerald-200 transition"
          >
            📦 الطلبات
          </Link>
          <Link
            href="/analytics"
            className="h-8 inline-flex items-center rounded-lg border border-sky-400/35 bg-sky-500/10 hover:bg-sky-500/20 px-3 text-xs text-sky-200 transition"
          >
            📊 الإحصائيات
          </Link>
          <Link
            href="/inbox"
            className="h-8 inline-flex items-center rounded-lg border border-slate-700 bg-slate-900 px-3 text-xs text-slate-200 hover:border-sky-400"
          >
            ← العودة للـ Live Inbox
          </Link>
        </div>
      </header>

      <main className="max-w-5xl w-full mx-auto p-6 grid grid-cols-1 lg:grid-cols-[400px_1fr] gap-6">
        {/* Add / Update Article */}
        <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 h-fit">
          <h1 className="text-base font-bold text-white">إضافة / تحديث معرفة للبوت</h1>
          <p className="mt-1 text-xs text-slate-400 leading-relaxed">
            أضف أسعار المنتجات، سياسات الشحن، الاسترجاع، أو الفروع — البوت بيحوّلها تلقائياً
            إلى <code className="text-violet-300">vector(3072)</code> ويجاوب منها على الويب وواتساب!
          </p>

          <form onSubmit={handleSave} className="mt-4 space-y-3">
            <div>
              <label className="block text-xs text-slate-300 mb-1">العنوان</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="مثال: الشحن والتوصيل"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-violet-500"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1">المحتوى والتفاصيل</label>
              <textarea
                required
                rows={6}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="الشحن داخل القاهرة خلال 24 ساعة بـ 60 جنيه، وللمحافظات 3-5 أيام بـ 100 جنيه..."
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-violet-500 resize-y"
              />
            </div>

            {message && (
              <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
                {message}
              </div>
            )}
            {error && (
              <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={saving}
              className="w-full rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-60 py-2.5 text-sm font-semibold text-white transition"
            >
              {saving ? "جاري التضمين والحفظ..." : "حفظ في pgvector"}
            </button>
          </form>
        </section>

        {/* Entries list */}
        <section className="space-y-3">
          <h2 className="text-sm font-bold text-slate-200">
            المقالات المحفوظة في قاعدة المعرفة ({entries.length})
          </h2>

          {entries.length === 0 ? (
            <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-6 text-xs text-slate-400">
              لا توجد مقالات بعد. أضف أول سياسة أو قائمة منتجات من الفورم على اليمين عشان البوت
              يجاوب منها فوراً!
            </div>
          ) : (
            entries.map((entry) => (
              <article
                key={entry.id}
                className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 flex flex-col gap-2"
              >
                <div className="flex items-start justify-between gap-3">
                  <h3 className="font-bold text-white text-sm">{entry.title}</h3>
                  <button
                    onClick={() => handleDelete(entry.id)}
                    className="h-7 px-2.5 rounded-lg border border-rose-400/30 bg-rose-500/10 hover:bg-rose-500/25 text-[11px] text-rose-300 transition shrink-0"
                  >
                    حذف
                  </button>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed whitespace-pre-wrap">
                  {entry.content}
                </p>
              </article>
            ))
          )}
        </section>
      </main>
    </div>
  );
}
