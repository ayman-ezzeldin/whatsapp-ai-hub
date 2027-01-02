"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { io, type Socket } from "socket.io-client";

type Conversation = {
  id: string;
  channel: "whatsapp" | "web" | "telegram";
  external_id: string;
  customer_name: string;
  mode: "AI_ACTIVE" | "HUMAN_HANDOFF";
  unread_count: number;
  last_message_at: string;
  last_message_body?: string | null;
};

type Message = {
  id: number;
  conversation_id: string;
  sender: "customer" | "ai" | "agent" | "system";
  body: string;
  media_type?: string;
  created_at: string;
};

export default function LiveInboxPage() {
  const router = useRouter();
  const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

  const [token, setToken] = useState<string | null>(null);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [reply, setReply] = useState("");
  const [sending, setSending] = useState(false);
  const [modeBusy, setModeBusy] = useState(false);
  const [alert, setAlert] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"all" | "whatsapp" | "telegram" | "web" | "handoff">("all");

  const selectedIdRef = useRef<string | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);
  selectedIdRef.current = selectedId;

  useEffect(() => {
    const savedToken = localStorage.getItem("hub_token");
    if (!savedToken) {
      router.push("/login");
      return;
    }
    setToken(savedToken);

    fetch(`${apiUrl}/inbox/conversations`, {
      headers: { Authorization: `Bearer ${savedToken}` },
    })
      .then((res) => {
        if (res.status === 401) {
          localStorage.removeItem("hub_token");
          router.push("/login");
          return null;
        }
        return res.json();
      })
      .then((data: { conversations: Conversation[] } | null) => {
        if (!data) return;
        setConversations(data.conversations);
        if (data.conversations.length > 0 && !selectedIdRef.current) {
          setSelectedId(data.conversations[0].id);
        }
      });

    const socket: Socket = io(apiUrl);
    socket.on("connect", () => {
      socket.emit("join:inbox");
    });

    socket.on("conversation:updated", (updated: Conversation) => {
      setConversations((prev) => {
        const rest = prev.filter((c) => c.id !== updated.id);
        return [updated, ...rest];
      });
    });

    socket.on("message:new", (msg: Message) => {
      if (msg.conversation_id === selectedIdRef.current) {
        setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
      }
    });

    socket.on("mode:changed", (p: { conversationId: string; mode: "AI_ACTIVE" | "HUMAN_HANDOFF" }) => {
      setConversations((prev) =>
        prev.map((c) => (c.id === p.conversationId ? { ...c, mode: p.mode } : c))
      );
    });

    socket.on("handoff:alert", (p: { conversationId: string; customerName: string; reason: string }) => {
      setAlert(`🔔 طلب تحويل بشري من ${p.customerName}: ${p.reason}`);
    });

    socket.on("conversation:deleted", (p: { conversationId: string }) => {
      setConversations((prev) => prev.filter((c) => c.id !== p.conversationId));
      if (selectedIdRef.current === p.conversationId) {
        setSelectedId(null);
        setMessages([]);
      }
    });

    return () => {
      socket.disconnect();
    };
  }, [apiUrl, router]);

  useEffect(() => {
    if (!selectedId || !token) return;
    fetch(`${apiUrl}/inbox/conversations/${selectedId}/messages`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((r) => r.json())
      .then((data: { messages: Message[] }) => setMessages(data.messages ?? []));
  }, [apiUrl, selectedId, token]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const selectedConv = conversations.find((c) => c.id === selectedId) ?? null;

  const filteredConversations = conversations.filter((c) => {
    if (filter === "whatsapp" && c.channel !== "whatsapp") return false;
    if (filter === "telegram" && c.channel !== "telegram") return false;
    if (filter === "web" && c.channel !== "web") return false;
    if (filter === "handoff" && c.mode !== "HUMAN_HANDOFF") return false;

    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      c.customer_name.toLowerCase().includes(q) ||
      c.external_id.toLowerCase().includes(q) ||
      (c.last_message_body ?? "").toLowerCase().includes(q)
    );
  });

  async function deleteSelectedConversation() {
    if (!selectedConv || !token) return;
    if (!window.confirm(`هل أنت متأكد من حذف محادثة "${selectedConv.customer_name}" نهائياً؟`)) {
      return;
    }
    try {
      const res = await fetch(`${apiUrl}/inbox/conversations/${selectedConv.id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setConversations((prev) => prev.filter((c) => c.id !== selectedConv.id));
      setSelectedId(null);
      setMessages([]);
    } catch (err) {
      setAlert(`تعذّر حذف المحادثة: ${err instanceof Error ? err.message : "خطأ"}`);
    }
  }

  async function toggleMode(mode: "AI_ACTIVE" | "HUMAN_HANDOFF") {
    if (!selectedConv || !token || modeBusy) return;
    setModeBusy(true);
    try {
      const res = await fetch(`${apiUrl}/inbox/conversations/${selectedConv.id}/mode`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ mode }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || `HTTP ${res.status}`);

      // تحديث فوري للحالة من استجابة HTTP (بدون الاعتماد على WebSocket لوحده!)
      if (data.conversation) {
        setConversations((prev) =>
          prev.map((c) => (c.id === data.conversation.id ? { ...c, ...data.conversation } : c))
        );
      } else {
        setConversations((prev) =>
          prev.map((c) => (c.id === selectedConv.id ? { ...c, mode } : c))
        );
      }
    } catch (err) {
      setAlert(`تعذّر تغيير حالة المحادثة: ${err instanceof Error ? err.message : "خطأ غير معروف"}`);
    } finally {
      setModeBusy(false);
    }
  }

  async function sendReply(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedConv || !token || !reply.trim() || sending) return;
    setSending(true);
    const body = reply.trim();
    setReply("");
    try {
      await fetch(`${apiUrl}/inbox/conversations/${selectedConv.id}/reply`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ body }),
      });
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="h-screen flex flex-col bg-[#0b0f19] text-slate-100">
      <header className="px-5 py-3 border-b border-slate-800 bg-slate-950 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link href="/" className="text-sm font-bold text-white hover:text-sky-300">
            WhatsApp &amp; Web AI Hub
          </Link>
          <span className="rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-0.5 text-[11px] text-emerald-300">
            Live Inbox · WebSockets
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
            href="/knowledge"
            className="h-8 inline-flex items-center rounded-lg border border-violet-400/35 bg-violet-500/10 hover:bg-violet-500/20 px-3 text-xs text-violet-200 transition"
          >
            📚 قاعدة المعرفة (RAG)
          </Link>
          <Link
            href="/chat"
            target="_blank"
            className="h-8 inline-flex items-center rounded-lg border border-slate-700 bg-slate-900 px-3 text-xs text-slate-200 hover:border-sky-400 transition"
          >
            فتح شات العميل ↗
          </Link>
        </div>
      </header>

      {alert && (
        <div className="px-5 py-2 bg-amber-500/15 border-b border-amber-500/30 text-amber-200 text-xs flex items-center justify-between">
          <span>{alert}</span>
          <button onClick={() => setAlert(null)} className="text-amber-300 hover:underline">
            إغلاق
          </button>
        </div>
      )}

      <div className="flex-1 grid grid-cols-1 md:grid-cols-[340px_1fr] overflow-hidden">
        {/* Conversations sidebar */}
        <aside className="border-l border-slate-800 bg-slate-900/60 flex flex-col overflow-hidden">
          <div className="p-3 border-b border-slate-800 space-y-2.5">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-400">
              <span>المحادثات ({filteredConversations.length} / {conversations.length})</span>
              {search && (
                <button
                  onClick={() => setSearch("")}
                  className="text-[11px] text-sky-400 hover:underline"
                >
                  مسح البحث
                </button>
              )}
            </div>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="🔍 ابحث بالاسم أو الرقم أو نص الرسالة..."
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white placeholder:text-slate-500 outline-none focus:border-sky-500"
            />
            <div className="flex gap-1.5 flex-wrap">
              {[
                { id: "all", label: "الكل" },
                { id: "telegram", label: "TG" },
                { id: "whatsapp", label: "WA" },
                { id: "web", label: "WEB" },
                { id: "handoff", label: "موظف" },
              ].map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setFilter(tab.id as "all" | "whatsapp" | "telegram" | "web" | "handoff")}
                  className={`px-2.5 py-1 rounded-full text-[11px] border transition ${
                    filter === tab.id
                      ? "bg-sky-600 text-white border-sky-500"
                      : "bg-slate-950 text-slate-400 border-slate-800 hover:text-white"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto">
            {filteredConversations.length === 0 ? (
              <p className="p-4 text-xs text-slate-500">
                {conversations.length === 0
                  ? "لا توجد محادثات بعد. افتح صفحة /chat وابعت رسالة للتجربة!"
                  : "لا توجد محادثات مطابقة للبحث أو الفلتر."}
              </p>
            ) : (
              filteredConversations.map((c) => {
                const active = c.id === selectedId;
                return (
                  <button
                    key={c.id}
                    onClick={() => setSelectedId(c.id)}
                    className={`w-full text-right p-3.5 border-b border-slate-800/80 transition ${
                      active ? "bg-slate-800/90" : "hover:bg-slate-800/40"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-sm text-white truncate">
                        {c.customer_name}
                      </span>
                      <span
                        className={`text-[10px] px-2 py-0.5 rounded-full border ${
                          c.mode === "HUMAN_HANDOFF"
                            ? "bg-amber-500/15 text-amber-300 border-amber-500/40"
                            : "bg-sky-500/15 text-sky-300 border-sky-500/40"
                        }`}
                      >
                        {c.mode === "HUMAN_HANDOFF" ? "موظف" : "AI"}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center justify-between gap-2 text-xs text-slate-400">
                      <span className="truncate">{c.last_message_body || "—"}</span>
                      <span className="text-[10px] shrink-0 uppercase">
                        {c.channel === "whatsapp" ? "WA" : c.channel === "telegram" ? "TG" : "WEB"}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* Active thread */}
        <section className="flex flex-col overflow-hidden">
          {!selectedConv ? (
            <div className="flex-1 flex items-center justify-center text-slate-500 text-sm">
              اختر محادثة من القائمة لمتابعتها والرد عليها.
            </div>
          ) : (
            <>
              <div className="px-5 py-3 border-b border-slate-800 bg-slate-900/50 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-bold text-white text-sm">{selectedConv.customer_name}</h2>
                  <p className="text-[11px] text-slate-400" dir="ltr">
                    {selectedConv.channel.toUpperCase()} · {selectedConv.external_id}
                  </p>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  {selectedConv.mode === "AI_ACTIVE" ? (
                    <button
                      onClick={() => toggleMode("HUMAN_HANDOFF")}
                      disabled={modeBusy}
                      className="h-8 inline-flex items-center gap-1.5 rounded-lg border border-amber-400/40 bg-amber-500/15 hover:bg-amber-500/25 disabled:opacity-60 px-3.5 text-xs font-semibold text-amber-200 transition"
                    >
                      {modeBusy ? "جاري التحويل..." : "Take Over · استلام"}
                    </button>
                  ) : (
                    <button
                      onClick={() => toggleMode("AI_ACTIVE")}
                      disabled={modeBusy}
                      className="h-8 inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/40 bg-emerald-500/15 hover:bg-emerald-500/25 disabled:opacity-60 px-3.5 text-xs font-semibold text-emerald-200 transition"
                    >
                      {modeBusy ? "جاري التفعيل..." : "Resume AI · تشغيل البوت"}
                    </button>
                  )}
                  <button
                    onClick={() => {
                      setSelectedId(null);
                      setMessages([]);
                    }}
                    title="إغلاق العرض"
                    className="h-8 inline-flex items-center gap-1.5 rounded-lg border border-slate-600/70 bg-slate-800/80 hover:bg-slate-700/80 px-3 text-xs font-medium text-slate-200 transition"
                  >
                    إغلاق ✕
                  </button>
                  <button
                    onClick={deleteSelectedConversation}
                    title="حذف المحادثة نهائياً"
                    className="h-8 inline-flex items-center gap-1.5 rounded-lg border border-rose-400/35 bg-rose-500/10 hover:bg-rose-500/25 px-3 text-xs font-medium text-rose-300 hover:text-rose-200 transition"
                  >
                    حذف
                  </button>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-5 space-y-3">
                {messages.map((m) => {
                  if (m.sender === "system") {
                    return (
                      <div key={m.id} className="text-center">
                        <span className="inline-block rounded-full bg-slate-800 border border-slate-700 px-3 py-1 text-[11px] text-slate-300">
                          {m.body}
                        </span>
                      </div>
                    );
                  }
                  const isCustomer = m.sender === "customer";
                  return (
                    <div
                      key={m.id}
                      className={`flex ${isCustomer ? "justify-start" : "justify-end"}`}
                    >
                      <div
                        className={`max-w-[75%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap ${
                          isCustomer
                            ? "bg-slate-800 border border-slate-700 text-white rounded-br-sm"
                            : m.sender === "agent"
                            ? "bg-emerald-700 text-white rounded-bl-sm"
                            : "bg-sky-700/80 text-white rounded-bl-sm"
                        }`}
                      >
                        <div className="text-[10px] opacity-80 mb-1">
                          {m.sender === "customer"
                            ? m.media_type === "audio"
                              ? "🎤 العميل (رسالة صوتية)"
                              : "العميل"
                            : m.sender === "agent"
                            ? "👤 رد الموظف"
                            : "🤖 رد الـ AI"}
                        </div>
                        {m.body}
                      </div>
                    </div>
                  );
                })}
                <div ref={endRef} />
              </div>

              <form onSubmit={sendReply} className="p-3 border-t border-slate-800 bg-slate-950/60 flex gap-2">
                <input
                  type="text"
                  value={reply}
                  onChange={(e) => setReply(e.target.value)}
                  placeholder="اكتب رد الموظف (سيصل للعميل فوراً ويوقف البوت تلقائياً)..."
                  className="flex-1 rounded-xl border border-slate-700 bg-slate-900 px-4 py-2.5 text-sm text-white outline-none focus:border-emerald-500"
                />
                <button
                  type="submit"
                  disabled={sending}
                  className="rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 px-5 py-2.5 text-sm font-semibold text-white"
                >
                  إرسال رد
                </button>
              </form>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
