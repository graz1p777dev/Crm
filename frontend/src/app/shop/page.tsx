"use client";

/**
 * Публичная витрина: клиент выбирает товары и оформляет заказ без входа.
 * Дизайн по мотивам ademi-portfolio (navy + gold), корзина в localStorage.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { Minus, Plus, Search, ShoppingBag, X } from "lucide-react";
import { apiGet, apiJson } from "@/lib/api";

type ShopProduct = {
  id: number; sku: string; name: string; description: string | null;
  category: string | null; category_id: number | null; brand: string | null;
  unit: string; price: string; image_url: string | null; in_stock: boolean; available: string;
};
type Catalog = {
  items: ShopProduct[]; total: number;
  categories: { id: number; name: string }[];
  brands: { id: number; name: string }[];
};
type CartItem = { product: ShopProduct; quantity: number };

const NAVY = "#001e3c";
const NAVY_2 = "#032a52";
const GOLD = "#c9a96e";
const MILK = "#f5efe6";

function money(v: unknown): string {
  return Number(v ?? 0).toLocaleString("ru-RU", { maximumFractionDigits: 2 });
}

export default function ShopPage() {
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [search, setSearch] = useState("");
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [checkout, setCheckout] = useState(false);
  const [form, setForm] = useState({ name: "", phone: "", address: "", note: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState<{ number: string; total: string } | null>(null);

  const load = useCallback(() => {
    const params = new URLSearchParams({ per_page: "100" });
    if (search) params.set("search", search);
    if (categoryId) params.set("category_id", String(categoryId));
    apiGet<Catalog>(`/shop/catalog?${params}`).then(setCatalog).catch(() => setError("Не удалось загрузить каталог"));
  }, [search, categoryId]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    try {
      const saved = localStorage.getItem("shop_cart");
      if (saved) setCart(JSON.parse(saved));
    } catch { /* пустая корзина */ }
  }, []);
  useEffect(() => {
    localStorage.setItem("shop_cart", JSON.stringify(cart));
  }, [cart]);

  const cartTotal = useMemo(() => cart.reduce((s, i) => s + Number(i.product.price) * i.quantity, 0), [cart]);
  const cartCount = useMemo(() => cart.reduce((s, i) => s + i.quantity, 0), [cart]);

  const addToCart = (p: ShopProduct) => {
    setCart(list => {
      const existing = list.find(i => i.product.id === p.id);
      if (existing) return list.map(i => i.product.id === p.id ? { ...i, quantity: i.quantity + 1 } : i);
      return [...list, { product: p, quantity: 1 }];
    });
  };

  const changeQty = (id: number, delta: number) => {
    setCart(list => list
      .map(i => i.product.id === id ? { ...i, quantity: i.quantity + delta } : i)
      .filter(i => i.quantity > 0));
  };

  const submitOrder = async () => {
    setBusy(true);
    setError("");
    try {
      const result = await apiJson<{ number: string; total_amount: string }>("/shop/orders", "POST", {
        customer: { name: form.name, phone: form.phone, address: form.address || null },
        note: form.note || null,
        items: cart.map(i => ({ product_id: i.product.id, quantity: i.quantity })),
      });
      setSuccess({ number: result.number, total: String(result.total_amount) });
      setCart([]);
      setCheckout(false);
      setCartOpen(false);
    } catch {
      setError("Не удалось оформить заказ. Проверьте наличие товаров и попробуйте снова.");
    } finally {
      setBusy(false);
    }
  };

  const input: React.CSSProperties = {
    width: "100%", background: "rgba(255,255,255,0.06)", border: "1px solid rgba(201,169,110,0.25)",
    borderRadius: 8, color: MILK, padding: "11px 14px", fontSize: 14, outline: "none", marginBottom: 10,
  };

  return (
    <div style={{ minHeight: "100vh", background: NAVY, color: MILK, fontFamily: "system-ui, -apple-system, sans-serif" }}>
      {/* Header */}
      <header style={{
        position: "sticky", top: 0, zIndex: 50, background: "rgba(0,30,60,0.92)", backdropFilter: "blur(10px)",
        borderBottom: "1px solid rgba(201,169,110,0.15)", padding: "14px 20px",
        display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12,
      }}>
        <div>
          <div style={{ fontSize: 18, fontWeight: 700, letterSpacing: ".04em" }}>Demi Results</div>
          <div style={{ fontSize: 10, color: GOLD, textTransform: "uppercase", letterSpacing: ".22em" }}>Официальный магазин</div>
        </div>
        <button onClick={() => setCartOpen(true)} style={{
          display: "flex", alignItems: "center", gap: 8, background: GOLD, color: NAVY, border: "none",
          borderRadius: 8, padding: "10px 16px", fontWeight: 700, fontSize: 13, cursor: "pointer",
        }}>
          <ShoppingBag size={16} /> Корзина{cartCount ? ` · ${cartCount}` : ""}
        </button>
      </header>

      <main style={{ maxWidth: 1100, margin: "0 auto", padding: "24px 20px 80px" }}>
        {/* Filters */}
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 22 }}>
          <div style={{ position: "relative", flex: "1 1 240px" }}>
            <Search size={15} style={{ position: "absolute", left: 12, top: 13, color: GOLD, opacity: .7 }} />
            <input placeholder="Поиск товаров..." value={search} onChange={e => setSearch(e.target.value)}
              style={{ ...input, paddingLeft: 36, marginBottom: 0 }} />
          </div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            <button onClick={() => setCategoryId(null)} style={{
              background: categoryId === null ? GOLD : "transparent", color: categoryId === null ? NAVY : MILK,
              border: `1px solid ${categoryId === null ? GOLD : "rgba(201,169,110,0.3)"}`,
              borderRadius: 999, padding: "8px 16px", fontSize: 12, cursor: "pointer", fontWeight: 600,
            }}>Все</button>
            {(catalog?.categories ?? []).map(c => (
              <button key={c.id} onClick={() => setCategoryId(c.id)} style={{
                background: categoryId === c.id ? GOLD : "transparent", color: categoryId === c.id ? NAVY : MILK,
                border: `1px solid ${categoryId === c.id ? GOLD : "rgba(201,169,110,0.3)"}`,
                borderRadius: 999, padding: "8px 16px", fontSize: 12, cursor: "pointer", fontWeight: 600,
              }}>{c.name}</button>
            ))}
          </div>
        </div>

        {error && !checkout && <div style={{ color: "#f87171", fontSize: 13, marginBottom: 14 }}>{error}</div>}

        {/* Catalog grid */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(230px, 1fr))", gap: 16 }}>
          {(catalog?.items ?? []).map(p => (
            <div key={p.id} style={{
              background: NAVY_2, border: "1px solid rgba(201,169,110,0.15)", borderRadius: 14,
              overflow: "hidden", display: "flex", flexDirection: "column",
            }}>
              <div style={{
                height: 150, background: "rgba(201,169,110,0.08)",
                display: "flex", alignItems: "center", justifyContent: "center",
              }}>
                {p.image_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={p.image_url} alt={p.name} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                ) : (
                  <ShoppingBag size={34} style={{ color: GOLD, opacity: .35 }} />
                )}
              </div>
              <div style={{ padding: 14, flex: 1, display: "flex", flexDirection: "column" }}>
                {p.brand && <div style={{ fontSize: 10, color: GOLD, textTransform: "uppercase", letterSpacing: ".15em", marginBottom: 4 }}>{p.brand}</div>}
                <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 6, lineHeight: 1.35 }}>{p.name}</div>
                {p.description && (
                  <div style={{ fontSize: 12, color: "rgba(245,239,230,0.55)", marginBottom: 10, lineHeight: 1.5, overflow: "hidden", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical" }}>
                    {p.description}
                  </div>
                )}
                <div style={{ marginTop: "auto", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                  <div style={{ fontSize: 17, fontWeight: 700, color: GOLD }}>{money(p.price)} сом</div>
                  {p.in_stock ? (
                    <button onClick={() => addToCart(p)} style={{
                      background: GOLD, color: NAVY, border: "none", borderRadius: 8,
                      padding: "8px 14px", fontWeight: 700, fontSize: 12, cursor: "pointer",
                    }}>В корзину</button>
                  ) : (
                    <span style={{ fontSize: 11, color: "rgba(245,239,230,0.4)" }}>Нет в наличии</span>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
        {catalog && catalog.items.length === 0 && (
          <div style={{ textAlign: "center", padding: 60, color: "rgba(245,239,230,0.5)", fontSize: 14 }}>
            Товары не найдены
          </div>
        )}
      </main>

      {/* Cart drawer */}
      {cartOpen && (
        <div onClick={() => setCartOpen(false)} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 100, display: "flex", justifyContent: "flex-end" }}>
          <div onClick={e => e.stopPropagation()} style={{
            width: "100%", maxWidth: 420, height: "100%", background: NAVY_2,
            borderLeft: "1px solid rgba(201,169,110,0.2)", display: "flex", flexDirection: "column",
          }}>
            <div style={{ padding: "16px 20px", borderBottom: "1px solid rgba(201,169,110,0.15)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <strong style={{ fontSize: 16 }}>{checkout ? "Оформление заказа" : "Корзина"}</strong>
              <button onClick={() => { setCartOpen(false); setCheckout(false); }} style={{ background: "none", border: "none", color: MILK, cursor: "pointer" }}>
                <X size={18} />
              </button>
            </div>

            <div style={{ flex: 1, overflowY: "auto", padding: 20 }}>
              {checkout ? (
                <>
                  {error && <div style={{ color: "#f87171", fontSize: 13, marginBottom: 12 }}>{error}</div>}
                  <input style={input} placeholder="Ваше имя *" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} />
                  <input style={input} placeholder="Телефон (WhatsApp) *" value={form.phone} onChange={e => setForm(f => ({ ...f, phone: e.target.value }))} />
                  <input style={input} placeholder="Адрес доставки" value={form.address} onChange={e => setForm(f => ({ ...f, address: e.target.value }))} />
                  <textarea style={{ ...input, minHeight: 70, resize: "vertical" }} placeholder="Комментарий к заказу"
                    value={form.note} onChange={e => setForm(f => ({ ...f, note: e.target.value }))} />
                  <div style={{ fontSize: 12, color: "rgba(245,239,230,0.5)", lineHeight: 1.6 }}>
                    После оформления менеджер свяжется с вами для подтверждения заказа и способа оплаты.
                  </div>
                </>
              ) : cart.length === 0 ? (
                <div style={{ textAlign: "center", padding: 40, color: "rgba(245,239,230,0.5)" }}>Корзина пуста</div>
              ) : (
                cart.map(i => (
                  <div key={i.product.id} style={{ display: "flex", gap: 12, alignItems: "center", marginBottom: 16 }}>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: 13, fontWeight: 600 }}>{i.product.name}</div>
                      <div style={{ fontSize: 12, color: GOLD }}>{money(i.product.price)} сом</div>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <button onClick={() => changeQty(i.product.id, -1)} style={{ background: "rgba(201,169,110,0.15)", border: "none", borderRadius: 6, color: MILK, width: 26, height: 26, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}>
                        <Minus size={13} />
                      </button>
                      <span style={{ minWidth: 20, textAlign: "center", fontSize: 14, fontWeight: 600 }}>{i.quantity}</span>
                      <button onClick={() => changeQty(i.product.id, 1)}
                        disabled={i.quantity >= Number(i.product.available)}
                        style={{ background: "rgba(201,169,110,0.15)", border: "none", borderRadius: 6, color: MILK, width: 26, height: 26, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", opacity: i.quantity >= Number(i.product.available) ? .4 : 1 }}>
                        <Plus size={13} />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div style={{ padding: 20, borderTop: "1px solid rgba(201,169,110,0.15)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 12, fontSize: 15 }}>
                <span>Итого</span>
                <strong style={{ color: GOLD }}>{money(cartTotal)} сом</strong>
              </div>
              {checkout ? (
                <div style={{ display: "flex", gap: 8 }}>
                  <button onClick={() => setCheckout(false)} style={{
                    flex: 1, background: "transparent", border: "1px solid rgba(201,169,110,0.35)", color: MILK,
                    borderRadius: 8, padding: "12px 0", fontWeight: 600, cursor: "pointer", fontSize: 13,
                  }}>Назад</button>
                  <button onClick={submitOrder} disabled={busy || !form.name || !form.phone} style={{
                    flex: 2, background: GOLD, color: NAVY, border: "none", borderRadius: 8,
                    padding: "12px 0", fontWeight: 700, cursor: "pointer", fontSize: 13,
                    opacity: busy || !form.name || !form.phone ? .5 : 1,
                  }}>{busy ? "Отправка..." : "Подтвердить заказ"}</button>
                </div>
              ) : (
                <button onClick={() => setCheckout(true)} disabled={!cart.length} style={{
                  width: "100%", background: GOLD, color: NAVY, border: "none", borderRadius: 8,
                  padding: "13px 0", fontWeight: 700, cursor: "pointer", fontSize: 14, opacity: cart.length ? 1 : .5,
                }}>Оформить заказ</button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Success modal */}
      {success && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.7)", zIndex: 200, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
          <div style={{ background: NAVY_2, border: `1px solid ${GOLD}44`, borderRadius: 16, padding: 32, maxWidth: 400, textAlign: "center" }}>
            <div style={{ fontSize: 40, marginBottom: 12 }}>✨</div>
            <div style={{ fontSize: 18, fontWeight: 700, marginBottom: 8 }}>Заказ {success.number} принят!</div>
            <div style={{ fontSize: 13, color: "rgba(245,239,230,0.65)", lineHeight: 1.6, marginBottom: 20 }}>
              Сумма: <strong style={{ color: GOLD }}>{money(success.total)} сом</strong>.<br />
              Менеджер свяжется с вами для подтверждения.
            </div>
            <button onClick={() => setSuccess(null)} style={{
              background: GOLD, color: NAVY, border: "none", borderRadius: 8,
              padding: "11px 28px", fontWeight: 700, cursor: "pointer", fontSize: 13,
            }}>Продолжить покупки</button>
          </div>
        </div>
      )}
    </div>
  );
}
