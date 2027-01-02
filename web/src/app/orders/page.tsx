"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

type OrderStatus = "new" | "confirmed" | "cancelled";

type Order = {
  id: string;
  conversation_id: string | null;
  product_name: string;
  quantity: number;
  customer_name: string;
  phone: string;
  address: string;
  status: OrderStatus;
  created_at: string;
};

const STATUS_META: Record<OrderStatus, { label: string; className: string }> = {
  new: {
    label: "جديد",
    className: "border-amber-400/40 bg-amber-500/15 text-amber-200",
  },
  confirmed: {
    label: "مؤكد",
    className: "border-emerald-400/40 bg-emerald-500/15 text-emerald-200",
  },
  cancelled: {
    label: "ملغي",
    className: "border-rose-400/40 bg-rose-500/15 text-rose-200",
  },
};

export default function OrdersPage() {
  const router = useRouter();
  const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

  const [token, setToken] = useState<string | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function loadOrders(authToken: string) {
    setError(null);
    try {
      const res = await fetch(`${apiUrl}/orders`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (res.status === 401) {
        localStorage.removeItem("hub_token");
        router.push("/login");
        return;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { orders: Order[] };
      setOrders(data.orders ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "فشل تحميل الطلبات");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const saved = localStorage.getItem("hub_token");
    if (!saved) {
      router.push("/login");
      return;
    }
    setToken(saved);
    void loadOrders(saved);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiUrl, router]);

  async function updateStatus(id: string, status: OrderStatus) {
    if (!token) return;
    setBusyId(id);
    setError(null);
    try {
      const res = await fetch(`${apiUrl}/orders/${id}/status`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ status }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { order: Order };
      setOrders((prev) => prev.map((o) => (o.id === id ? data.order : o)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "فشل تحديث حالة الطلب");
    } finally {
      setBusyId(null);
    }
  }

  const newCount = orders.filter((o) => o.status === "new").length;
  const confirmedCount = orders.filter((o) => o.status === "confirmed").length;
  const cancelledCount = orders.filter((o) => o.status === "cancelled").length;

  return (
    <div className="min-h-screen bg-[#0b0f19] text-slate-100 flex flex-col">
      <header className="px-5 py-3 border-b border-slate-800 bg-slate-950 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link href="/" className="text-sm font-bold text-white hover:text-sky-300">
            WhatsApp &amp; Web AI Hub
          </Link>
          <span className="rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-0.5 text-[11px] text-emerald-300">
            Orders · PostgreSQL
          </span>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/inbox"
            className="h-8 inline-flex items-center rounded-lg border border-slate-700 bg-slate-900 hover:border-sky-400 px-3 text-xs text-slate-200 transition"
          >
            ← Live Inbox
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
            📚 قاعدة المعرفة
          </Link>
        </div>
      </header>

      <main className="max-w-6xl w-full mx-auto px-5 py-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-white">📦 الطلبات المسجّلة</h1>
            <p className="text-xs text-slate-400 mt-1">
              أي أوردر يكتمل من الشات (Web / Telegram / WhatsApp) بيتحفظ تلقائي هنا في PostgreSQL.
            </p>
          </div>
          <button
            onClick={() => token && void loadOrders(token)}
            className="h-8 rounded-lg border border-slate-700 bg-slate-900 hover:border-emerald-400 px-3 text-xs text-slate-200 transition"
          >
            تحديث القائمة
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
            <div className="text-xs text-slate-400">إجمالي الطلبات</div>
            <div className="text-2xl font-bold text-white mt-1">{orders.length}</div>
          </div>
          <div className="rounded-xl border border-amber-500/25 bg-amber-500/10 p-4">
            <div className="text-xs text-amber-200/80">جديدة</div>
            <div className="text-2xl font-bold text-amber-200 mt-1">{newCount}</div>
          </div>
          <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-4">
            <div className="text-xs text-emerald-200/80">مؤكدة</div>
            <div className="text-2xl font-bold text-emerald-200 mt-1">{confirmedCount}</div>
          </div>
          <div className="rounded-xl border border-rose-500/25 bg-rose-500/10 p-4">
            <div className="text-xs text-rose-200/80">ملغية</div>
            <div className="text-2xl font-bold text-rose-200 mt-1">{cancelledCount}</div>
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
            {error}
          </div>
        )}

        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 overflow-hidden">
          {loading ? (
            <div className="p-8 text-center text-sm text-slate-400">جاري تحميل الطلبات...</div>
          ) : orders.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-400">
              لا توجد طلبات مسجّلة حتى الآن. جرّب تعمل أوردر جديد من Telegram أو /chat!
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead className="bg-slate-950/70 text-slate-400 border-b border-slate-800">
                  <tr>
                    <th className="px-4 py-3 font-medium">رقم الطلب</th>
                    <th className="px-4 py-3 font-medium">المنتج × الكمية</th>
                    <th className="px-4 py-3 font-medium">العميل</th>
                    <th className="px-4 py-3 font-medium">الموبايل</th>
                    <th className="px-4 py-3 font-medium">العنوان</th>
                    <th className="px-4 py-3 font-medium">الحالة</th>
                    <th className="px-4 py-3 font-medium">التاريخ</th>
                    <th className="px-4 py-3 font-medium">إجراء</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {orders.map((order) => {
                    const meta = STATUS_META[order.status] ?? STATUS_META.new;
                    const busy = busyId === order.id;
                    return (
                      <tr key={order.id} className="hover:bg-slate-800/30 transition">
                        <td className="px-4 py-3 font-mono text-sky-300 whitespace-nowrap">
                          {order.id}
                        </td>
                        <td className="px-4 py-3 text-white font-medium">
                          {order.product_name}{" "}
                          <span className="text-slate-400 font-normal">× {order.quantity}</span>
                        </td>
                        <td className="px-4 py-3 text-slate-200">{order.customer_name}</td>
                        <td className="px-4 py-3 font-mono text-slate-300 whitespace-nowrap">
                          {order.phone}
                        </td>
                        <td className="px-4 py-3 text-slate-300 max-w-[200px] truncate" title={order.address}>
                          {order.address}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] ${meta.className}`}
                          >
                            {meta.label}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-slate-400 whitespace-nowrap">
                          {new Date(order.created_at).toLocaleString("ar-EG", {
                            dateStyle: "short",
                            timeStyle: "short",
                          })}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            {order.status !== "confirmed" && (
                              <button
                                disabled={busy}
                                onClick={() => void updateStatus(order.id, "confirmed")}
                                className="h-7 rounded-lg border border-emerald-400/40 bg-emerald-500/15 hover:bg-emerald-500/25 disabled:opacity-50 px-2.5 text-[11px] text-emerald-200 transition"
                              >
                                تأكيد
                              </button>
                            )}
                            {order.status !== "cancelled" && (
                              <button
                                disabled={busy}
                                onClick={() => void updateStatus(order.id, "cancelled")}
                                className="h-7 rounded-lg border border-rose-400/35 bg-rose-500/10 hover:bg-rose-500/20 disabled:opacity-50 px-2.5 text-[11px] text-rose-200 transition"
                              >
                                إلغاء
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
