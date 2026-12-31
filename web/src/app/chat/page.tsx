"use client";

import { useEffect, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";

type Message = {
  id: number;
  conversation_id: string;
  sender: "customer" | "ai" | "agent" | "system";
  body: string;
  created_at: string;
};

type Conversation = {
  id: string;
  mode: "AI_ACTIVE" | "HUMAN_HANDOFF";
};

export default function CustomerChatPage() {
  const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";
  const [externalId, setExternalId] = useState<string>("");
  const [customerName, setCustomerName] = useState<string>("");
  const [nameSet, setNameSet] = useState(false);
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const socketRef = useRef<Socket | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let savedId = localStorage.getItem("hub_customer_id");
    if (!savedId) {
      savedId = "web-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6);
      localStorage.setItem("hub_customer_id", savedId);
    }
    setExternalId(savedId);

    const savedName = localStorage.getItem("hub_customer_name");
    if (savedName) {
      setCustomerName(savedName);
      setNameSet(true);
    }

    fetch(`${apiUrl}/chat/web/${savedId}`)
      .then((r) => r.json())
      .then((data: { conversation: Conversation | null; messages: Message[] }) => {
        if (data.conversation) setConversation(data.conversation);
        if (data.messages) setMessages(data.messages);
      })
      .catch(() => {});
  }, [apiUrl]);

  useEffect(() => {
    if (!conversation?.id) return;
    if (socketRef.current) socketRef.current.disconnect();

    const socket = io(apiUrl);
    socketRef.current = socket;

    socket.on("connect", () => {
      socket.emit("join:conversation", { conversationId: conversation.id });
    });

    socket.on("message:new", (msg: Message) => {
      if (msg.conversation_id !== conversation.id) return;
      setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
    });

    socket.on("mode:changed", (payload: { conversationId: string; mode: "AI_ACTIVE" | "HUMAN_HANDOFF" }) => {
      if (payload.conversationId === conversation.id) {
        setConversation((prev) => (prev ? { ...prev, mode: payload.mode } : prev));
      }
    });

    return () => {
      socket.disconnect();
    };
  }, [apiUrl, conversation?.id]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sending]);

  function startNewChat() {
    const freshId = "web-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6);
    localStorage.setItem("hub_customer_id", freshId);
    setExternalId(freshId);
    setConversation(null);
    setMessages([]);
  }

  async function sendMessage(e: React.FormEvent) {
    e.preventDefault();
    const text = input.trim();
    if (!text || !externalId || sending) return;

    setInput("");
    setSending(true);
    try {
      const res = await fetch(`${apiUrl}/chat/web/message`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          externalId,
          customerName: customerName.trim() || "زائر الموقع",
          body: text,
        }),
      });
      const data = await res.json();
      if (data.conversation && !conversation) {
        setConversation(data.conversation);
      }
      if (data.customerMessage) {
        setMessages((prev) =>
          prev.some((m) => m.id === data.customerMessage.id)
            ? prev
            : [...prev, data.customerMessage]
        );
      }
      if (data.aiMessage) {
        setMessages((prev) =>
          prev.some((m) => m.id === data.aiMessage.id) ? prev : [...prev, data.aiMessage]
        );
      }
    } finally {
      setSending(false);
    }
  }

  return (
    <main className="min-h-screen flex items-center justify-center p-4">
      <div className="w-full max-w-2xl h-[86vh] min-h-[540px] flex flex-col rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl overflow-hidden">
        <header className="px-5 py-3.5 border-b border-slate-800 bg-slate-950/70 flex items-center justify-between">
          <div>
            <h1 className="font-bold text-white text-base">خدمة العملاء المباشرة</h1>
            <p className="text-xs text-slate-400">
              {conversation?.mode === "HUMAN_HANDOFF"
                ? "🟢 موظف خدمة العملاء معاك الآن"
                : "🤖 المساعد الذكي متصل (اكتب 'عاوز أكلم موظف' للتحويل البشري)"}
            </p>
          </div>
          <button
            onClick={startNewChat}
            className="text-xs rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-slate-200 hover:border-sky-400"
          >
            محادثة جديدة
          </button>
        </header>

        {!nameSet ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!customerName.trim()) return;
              localStorage.setItem("hub_customer_name", customerName.trim());
              setNameSet(true);
            }}
            className="flex-1 flex flex-col items-center justify-center p-6 gap-4"
          >
            <p className="text-white font-semibold">أهلاً بيك! اكتب اسمك عشان نبدأ المحادثة</p>
            <input
              type="text"
              required
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="مثال: أحمد علي"
              className="w-full max-w-xs rounded-xl border border-slate-700 bg-slate-950 px-4 py-2.5 text-sm text-white outline-none focus:border-sky-500"
            />
            <button
              type="submit"
              className="rounded-xl bg-sky-600 hover:bg-sky-500 px-6 py-2.5 text-sm font-semibold text-white"
            >
              ابدأ المحادثة
            </button>
          </form>
        ) : (
          <>
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {messages.length === 0 && (
                <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-3 text-sm text-slate-300">
                  أهلاً يا <strong>{customerName}</strong>! اسألني أي سؤال، ولو حابب تكلم
                  موظف اكتبلي <em>&quot;عاوز أكلم موظف&quot;</em>.
                </div>
              )}

              {messages.map((m) => {
                if (m.sender === "system") {
                  return (
                    <div key={m.id} className="text-center">
                      <span className="inline-block rounded-full bg-amber-500/15 border border-amber-500/30 px-3 py-1 text-[11px] text-amber-200">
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
                      className={`max-w-[80%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap ${
                        isCustomer
                          ? "bg-sky-600 text-white rounded-br-sm"
                          : m.sender === "agent"
                          ? "bg-emerald-700/90 text-white rounded-bl-sm"
                          : "bg-slate-800 border border-slate-700 text-slate-100 rounded-bl-sm"
                      }`}
                    >
                      {!isCustomer && (
                        <div className="text-[10px] opacity-80 mb-1">
                          {m.sender === "agent" ? "👤 موظف خدمة العملاء" : "🤖 المساعد الذكي"}
                        </div>
                      )}
                      {m.body}
                    </div>
                  </div>
                );
              })}

              {sending && conversation?.mode !== "HUMAN_HANDOFF" && (
                <div className="flex justify-end">
                  <div className="rounded-2xl bg-slate-800 border border-slate-700 px-4 py-2 text-xs text-slate-300">
                    جاري الكتابة...
                  </div>
                </div>
              )}
              <div ref={endRef} />
            </div>

            <form onSubmit={sendMessage} className="p-3 border-t border-slate-800 flex gap-2 bg-slate-950/60">
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="اكتب رسالتك هنا..."
                className="flex-1 rounded-xl border border-slate-700 bg-slate-900 px-4 py-2.5 text-sm text-white outline-none focus:border-sky-500"
              />
              <button
                type="submit"
                disabled={sending}
                className="rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-60 px-5 py-2.5 text-sm font-semibold text-white"
              >
                إرسال
              </button>
            </form>
          </>
        )}
      </div>
    </main>
  );
}
