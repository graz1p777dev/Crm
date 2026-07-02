"use client";

import { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/app-shell";
import { apiGet, apiJson } from "@/lib/api";
import {
  Column, DataTable, Field, fmtDate, fmtMoney, fmtQty, Modal, Pagination, StatusBadge,
} from "@/components/inventory-ui";
import { Plus, RefreshCw, Search } from "lucide-react";

type Product = {
  id: number; sku: string; barcode: string | null; name: string; description: string | null;
  category_id: number | null; category: string | null; brand_id: number | null; brand: string | null;
  supplier_id: number | null; supplier: string | null; unit: string;
  purchase_price: string; cost_price: string; retail_price: string; min_stock: string;
  track_expiry: boolean; image_url: string | null; is_active: boolean;
  total_quantity: string; reserved: string; created_at: string | null;
  stocks?: { warehouse: string; quantity: string; reserved: string; available: string }[];
  batches?: { id: number; batch_number: string | null; quantity: string; unit_cost: string; expiry_date: string | null }[];
  movements?: { id: number; movement_type: string; quantity: string; balance_after: string; note: string | null; created_at: string }[];
};
type Category = { id: number; name: string; parent_id: number | null; description: string | null; is_active: boolean; products_count: number };
type Brand = { id: number; name: string; description: string | null; is_active: boolean; products_count: number };
type ListResponse = { items: Product[]; total: number; page: number; per_page: number };

const PER_PAGE = 50;

const emptyForm = {
  sku: "", name: "", barcode: "", description: "", unit: "шт",
  category_id: "", brand_id: "", supplier_id: "",
  purchase_price: "0", retail_price: "0", min_stock: "0", track_expiry: false,
};

export default function ProductsPage() {
  const [tab, setTab] = useState<"products" | "categories" | "brands">("products");
  const [data, setData] = useState<ListResponse | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [brands, setBrands] = useState<Brand[]>([]);
  const [suppliers, setSuppliers] = useState<{ id: number; name: string }[]>([]);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [lowStock, setLowStock] = useState(false);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [form, setForm] = useState<Record<string, string | boolean>>(emptyForm);
  const [editing, setEditing] = useState<Product | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [detail, setDetail] = useState<Product | null>(null);
  const [saving, setSaving] = useState(false);

  const [catForm, setCatForm] = useState<{ id?: number; name: string; description: string }>({ name: "", description: "" });
  const [showCatForm, setShowCatForm] = useState(false);
  const [brandForm, setBrandForm] = useState<{ id?: number; name: string; description: string }>({ name: "", description: "" });
  const [showBrandForm, setShowBrandForm] = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    const params = new URLSearchParams({ page: String(page), per_page: String(PER_PAGE) });
    if (search) params.set("search", search);
    if (categoryFilter) params.set("category_id", categoryFilter);
    if (lowStock) params.set("low_stock", "true");
    apiGet<ListResponse>(`/admin/inventory/products?${params}`)
      .then(setData)
      .catch(() => setError("Не удалось загрузить товары"))
      .finally(() => setLoading(false));
  }, [page, search, categoryFilter, lowStock]);

  const loadRefs = useCallback(() => {
    apiGet<Category[]>("/admin/inventory/categories").then(setCategories).catch(() => {});
    apiGet<Brand[]>("/admin/inventory/brands").then(setBrands).catch(() => {});
    apiGet<{ id: number; name: string }[]>("/admin/suppliers").then(setSuppliers).catch(() => {});
  }, []);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { loadRefs(); }, [loadRefs]);

  const openCreate = () => { setEditing(null); setForm(emptyForm); setShowForm(true); };
  const openEdit = (p: Product) => {
    setEditing(p);
    setForm({
      sku: p.sku, name: p.name, barcode: p.barcode ?? "", description: p.description ?? "", unit: p.unit,
      category_id: p.category_id ? String(p.category_id) : "",
      brand_id: p.brand_id ? String(p.brand_id) : "",
      supplier_id: p.supplier_id ? String(p.supplier_id) : "",
      purchase_price: String(p.purchase_price), retail_price: String(p.retail_price),
      min_stock: String(p.min_stock), track_expiry: p.track_expiry,
    });
    setShowForm(true);
  };

  const openDetail = async (p: Product) => {
    try { setDetail(await apiGet<Product>(`/admin/inventory/products/${p.id}`)); }
    catch { setError("Не удалось загрузить карточку товара"); }
  };

  const save = async () => {
    setSaving(true);
    setError("");
    const body = {
      sku: form.sku, name: form.name, barcode: form.barcode || null, description: form.description || null,
      unit: form.unit || "шт",
      category_id: form.category_id ? Number(form.category_id) : null,
      brand_id: form.brand_id ? Number(form.brand_id) : null,
      supplier_id: form.supplier_id ? Number(form.supplier_id) : null,
      purchase_price: Number(form.purchase_price || 0), retail_price: Number(form.retail_price || 0),
      min_stock: Number(form.min_stock || 0), track_expiry: Boolean(form.track_expiry),
    };
    try {
      if (editing) await apiJson(`/admin/inventory/products/${editing.id}`, "PATCH", body);
      else await apiJson("/admin/inventory/products", "POST", body);
      setShowForm(false);
      load();
    } catch { setError("Ошибка сохранения. Проверьте, что артикул уникален."); }
    finally { setSaving(false); }
  };

  const saveCat = async () => {
    try {
      const body = { name: catForm.name, description: catForm.description || null };
      if (catForm.id) await apiJson(`/admin/inventory/categories/${catForm.id}`, "PATCH", body);
      else await apiJson("/admin/inventory/categories", "POST", body);
      setShowCatForm(false);
      loadRefs();
    } catch { setError("Ошибка сохранения категории"); }
  };

  const saveBrand = async () => {
    try {
      const body = { name: brandForm.name, description: brandForm.description || null };
      if (brandForm.id) await apiJson(`/admin/inventory/brands/${brandForm.id}`, "PATCH", body);
      else await apiJson("/admin/inventory/brands", "POST", body);
      setShowBrandForm(false);
      loadRefs();
    } catch { setError("Ошибка сохранения бренда"); }
  };

  const productColumns: Column<Product>[] = [
    { key: "sku", title: "Артикул", render: p => <span className="mono" style={{ fontSize: 12 }}>{p.sku}</span> },
    {
      key: "name", title: "Название",
      render: p => (
        <div>
          <div style={{ color: "var(--text)", fontWeight: 600 }}>{p.name}</div>
          <div style={{ fontSize: 11, color: "var(--text-3)" }}>
            {[p.category, p.brand].filter(Boolean).join(" · ") || "без категории"}
          </div>
        </div>
      ),
    },
    {
      key: "total_quantity", title: "Остаток", num: true,
      render: p => {
        const available = Number(p.total_quantity) - Number(p.reserved);
        const low = Number(p.min_stock) > 0 && available <= Number(p.min_stock);
        return <span style={{ color: low ? "#DC2626" : "var(--text)", fontWeight: low ? 700 : 500 }}>
          {fmtQty(p.total_quantity)} {p.unit}{Number(p.reserved) > 0 ? ` (рез. ${fmtQty(p.reserved)})` : ""}
        </span>;
      },
    },
    { key: "cost_price", title: "Себестоимость", num: true, render: p => fmtMoney(p.cost_price) },
    { key: "retail_price", title: "Цена", num: true, render: p => <strong>{fmtMoney(p.retail_price)}</strong> },
    {
      key: "is_active", title: "Статус",
      render: p => <StatusBadge status={p.is_active ? "completed" : "cancelled"} />,
    },
  ];

  return (
    <AppShell title="Товары" subtitle="Каталог, категории и бренды">
      <div className="inv-page">
        <div className="inv-tabs">
          <button className={`inv-tab${tab === "products" ? " active" : ""}`} onClick={() => setTab("products")}>
            Товары {data ? `(${data.total})` : ""}
          </button>
          <button className={`inv-tab${tab === "categories" ? " active" : ""}`} onClick={() => setTab("categories")}>
            Категории ({categories.length})
          </button>
          <button className={`inv-tab${tab === "brands" ? " active" : ""}`} onClick={() => setTab("brands")}>
            Бренды ({brands.length})
          </button>
        </div>

        {error && <div style={{ color: "#DC2626", fontSize: 12, marginBottom: 10 }}>{error}</div>}

        {tab === "products" && (
          <>
            <div className="inv-toolbar">
              <div style={{ position: "relative" }}>
                <Search size={14} style={{ position: "absolute", left: 10, top: 9, color: "var(--text-3)" }} />
                <input
                  className="inv-input" placeholder="Поиск: название, артикул, штрих-код"
                  style={{ paddingLeft: 30, width: 260 }}
                  value={search}
                  onChange={e => { setSearch(e.target.value); setPage(1); }}
                />
              </div>
              <select className="inv-select" value={categoryFilter} onChange={e => { setCategoryFilter(e.target.value); setPage(1); }}>
                <option value="">Все категории</option>
                {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: "var(--text-2)", cursor: "pointer" }}>
                <input type="checkbox" checked={lowStock} onChange={e => { setLowStock(e.target.checked); setPage(1); }} />
                Низкий остаток
              </label>
              <div className="spacer" />
              <button className="btn-ghost" onClick={load}><RefreshCw size={14} /></button>
              <button className="btn-primary" onClick={openCreate}><Plus size={14} /> Товар</button>
            </div>

            <div className="inv-card">
              {loading ? (
                <div style={{ padding: 32, color: "var(--text-3)", fontSize: 13 }}>Загрузка...</div>
              ) : (
                <>
                  <DataTable columns={productColumns} rows={data?.items ?? []} onRowClick={openDetail} empty="Товары не найдены" />
                  <Pagination page={page} total={data?.total ?? 0} perPage={PER_PAGE} onPage={setPage} />
                </>
              )}
            </div>
          </>
        )}

        {tab === "categories" && (
          <>
            <div className="inv-toolbar">
              <div className="spacer" />
              <button className="btn-primary" onClick={() => { setCatForm({ name: "", description: "" }); setShowCatForm(true); }}>
                <Plus size={14} /> Категория
              </button>
            </div>
            <div className="inv-card">
              <DataTable
                columns={[
                  { key: "name", title: "Название", render: (c: Category) => <strong style={{ color: "var(--text)" }}>{c.name}</strong> },
                  { key: "description", title: "Описание" },
                  { key: "products_count", title: "Товаров", num: true },
                ]}
                rows={categories}
                onRowClick={c => { setCatForm({ id: c.id, name: c.name, description: c.description ?? "" }); setShowCatForm(true); }}
                empty="Категорий пока нет"
              />
            </div>
          </>
        )}

        {tab === "brands" && (
          <>
            <div className="inv-toolbar">
              <div className="spacer" />
              <button className="btn-primary" onClick={() => { setBrandForm({ name: "", description: "" }); setShowBrandForm(true); }}>
                <Plus size={14} /> Бренд
              </button>
            </div>
            <div className="inv-card">
              <DataTable
                columns={[
                  { key: "name", title: "Название", render: (b: Brand) => <strong style={{ color: "var(--text)" }}>{b.name}</strong> },
                  { key: "description", title: "Описание" },
                  { key: "products_count", title: "Товаров", num: true },
                ]}
                rows={brands}
                onRowClick={b => { setBrandForm({ id: b.id, name: b.name, description: b.description ?? "" }); setShowBrandForm(true); }}
                empty="Брендов пока нет"
              />
            </div>
          </>
        )}

        {showForm && (
          <Modal
            title={editing ? `Товар: ${editing.name}` : "Новый товар"}
            onClose={() => setShowForm(false)}
            footer={
              <>
                <button className="btn-secondary" onClick={() => setShowForm(false)}>Отмена</button>
                <button className="btn-primary" onClick={save} disabled={saving || !form.sku || !form.name}>
                  {saving ? "Сохранение..." : "Сохранить"}
                </button>
              </>
            }
          >
            <div className="form-grid">
              <Field label="Артикул (SKU) *">
                <input className="inv-input" value={String(form.sku)} onChange={e => setForm(f => ({ ...f, sku: e.target.value }))} />
              </Field>
              <Field label="Штрих-код">
                <input className="inv-input" value={String(form.barcode)} onChange={e => setForm(f => ({ ...f, barcode: e.target.value }))} />
              </Field>
              <Field label="Название *" full>
                <input className="inv-input" value={String(form.name)} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} />
              </Field>
              <Field label="Категория">
                <select className="inv-select" value={String(form.category_id)} onChange={e => setForm(f => ({ ...f, category_id: e.target.value }))}>
                  <option value="">—</option>
                  {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </Field>
              <Field label="Бренд">
                <select className="inv-select" value={String(form.brand_id)} onChange={e => setForm(f => ({ ...f, brand_id: e.target.value }))}>
                  <option value="">—</option>
                  {brands.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
              </Field>
              <Field label="Поставщик">
                <select className="inv-select" value={String(form.supplier_id)} onChange={e => setForm(f => ({ ...f, supplier_id: e.target.value }))}>
                  <option value="">—</option>
                  {suppliers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </Field>
              <Field label="Ед. изм.">
                <input className="inv-input" value={String(form.unit)} onChange={e => setForm(f => ({ ...f, unit: e.target.value }))} />
              </Field>
              <Field label="Закупочная цена">
                <input className="inv-input" type="number" min="0" value={String(form.purchase_price)} onChange={e => setForm(f => ({ ...f, purchase_price: e.target.value }))} />
              </Field>
              <Field label="Розничная цена">
                <input className="inv-input" type="number" min="0" value={String(form.retail_price)} onChange={e => setForm(f => ({ ...f, retail_price: e.target.value }))} />
              </Field>
              <Field label="Минимальный остаток">
                <input className="inv-input" type="number" min="0" value={String(form.min_stock)} onChange={e => setForm(f => ({ ...f, min_stock: e.target.value }))} />
              </Field>
              <Field label="Срок годности">
                <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: "var(--text-2)", paddingTop: 6, cursor: "pointer" }}>
                  <input type="checkbox" checked={Boolean(form.track_expiry)} onChange={e => setForm(f => ({ ...f, track_expiry: e.target.checked }))} />
                  Отслеживать срок годности
                </label>
              </Field>
              <Field label="Описание" full>
                <textarea className="inv-textarea" value={String(form.description)} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} />
              </Field>
            </div>
          </Modal>
        )}

        {detail && (
          <Modal title={`${detail.name} · ${detail.sku}`} onClose={() => setDetail(null)} wide
            footer={
              <>
                <button className="btn-secondary" onClick={() => { setDetail(null); openEdit(detail); }}>Редактировать</button>
                <button className="btn-primary" onClick={() => setDetail(null)}>Закрыть</button>
              </>
            }
          >
            <div className="metrics-bar" style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 16 }}>
              {[
                ["Остаток", `${fmtQty(detail.total_quantity)} ${detail.unit}`],
                ["Резерв", fmtQty(detail.reserved)],
                ["Себестоимость", fmtMoney(detail.cost_price)],
                ["Розничная цена", fmtMoney(detail.retail_price)],
                ["Мин. остаток", fmtQty(detail.min_stock)],
              ].map(([label, value]) => (
                <div key={label} className="metric" style={{ background: "var(--bg-3)", borderRadius: 8, padding: "8px 14px" }}>
                  <div style={{ fontSize: 10, color: "var(--text-3)", textTransform: "uppercase" }}>{label}</div>
                  <div style={{ fontSize: 15, fontWeight: 700, color: "var(--text)" }}>{value}</div>
                </div>
              ))}
            </div>

            <h4 style={{ fontSize: 12, color: "var(--text-3)", textTransform: "uppercase", margin: "12px 0 6px" }}>Остатки по складам</h4>
            <table className="inv-table">
              <thead><tr><th>Склад</th><th className="num">Остаток</th><th className="num">Резерв</th><th className="num">Доступно</th></tr></thead>
              <tbody>
                {(detail.stocks ?? []).map((s, i) => (
                  <tr key={i}><td>{s.warehouse}</td><td className="num">{fmtQty(s.quantity)}</td><td className="num">{fmtQty(s.reserved)}</td><td className="num">{fmtQty(s.available)}</td></tr>
                ))}
                {!(detail.stocks ?? []).length && <tr><td colSpan={4} style={{ color: "var(--text-3)" }}>Нет остатков</td></tr>}
              </tbody>
            </table>

            {Boolean(detail.batches?.length) && (
              <>
                <h4 style={{ fontSize: 12, color: "var(--text-3)", textTransform: "uppercase", margin: "16px 0 6px" }}>Партии</h4>
                <table className="inv-table">
                  <thead><tr><th>Партия</th><th className="num">Остаток</th><th className="num">Закуп. цена</th><th>Срок годности</th></tr></thead>
                  <tbody>
                    {detail.batches!.map(b => (
                      <tr key={b.id}>
                        <td className="mono">{b.batch_number ?? `#${b.id}`}</td>
                        <td className="num">{fmtQty(b.quantity)}</td>
                        <td className="num">{fmtMoney(b.unit_cost)}</td>
                        <td>{b.expiry_date ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}

            <h4 style={{ fontSize: 12, color: "var(--text-3)", textTransform: "uppercase", margin: "16px 0 6px" }}>Последние движения</h4>
            <table className="inv-table">
              <thead><tr><th>Дата</th><th>Тип</th><th className="num">Кол-во</th><th className="num">Остаток</th><th>Комментарий</th></tr></thead>
              <tbody>
                {(detail.movements ?? []).map(m => (
                  <tr key={m.id}>
                    <td style={{ whiteSpace: "nowrap" }}>{fmtDate(m.created_at)}</td>
                    <td><StatusBadge status={m.movement_type} /></td>
                    <td className="num" style={{ color: Number(m.quantity) > 0 ? "#059669" : "#DC2626" }}>
                      {Number(m.quantity) > 0 ? "+" : ""}{fmtQty(m.quantity)}
                    </td>
                    <td className="num">{fmtQty(m.balance_after)}</td>
                    <td style={{ fontSize: 12 }}>{m.note ?? "—"}</td>
                  </tr>
                ))}
                {!(detail.movements ?? []).length && <tr><td colSpan={5} style={{ color: "var(--text-3)" }}>Движений нет</td></tr>}
              </tbody>
            </table>
          </Modal>
        )}

        {showCatForm && (
          <Modal title={catForm.id ? "Категория" : "Новая категория"} onClose={() => setShowCatForm(false)}
            footer={
              <>
                <button className="btn-secondary" onClick={() => setShowCatForm(false)}>Отмена</button>
                <button className="btn-primary" onClick={saveCat} disabled={!catForm.name}>Сохранить</button>
              </>
            }
          >
            <div className="form-grid">
              <Field label="Название *" full>
                <input className="inv-input" value={catForm.name} onChange={e => setCatForm(f => ({ ...f, name: e.target.value }))} />
              </Field>
              <Field label="Описание" full>
                <textarea className="inv-textarea" value={catForm.description} onChange={e => setCatForm(f => ({ ...f, description: e.target.value }))} />
              </Field>
            </div>
          </Modal>
        )}

        {showBrandForm && (
          <Modal title={brandForm.id ? "Бренд" : "Новый бренд"} onClose={() => setShowBrandForm(false)}
            footer={
              <>
                <button className="btn-secondary" onClick={() => setShowBrandForm(false)}>Отмена</button>
                <button className="btn-primary" onClick={saveBrand} disabled={!brandForm.name}>Сохранить</button>
              </>
            }
          >
            <div className="form-grid">
              <Field label="Название *" full>
                <input className="inv-input" value={brandForm.name} onChange={e => setBrandForm(f => ({ ...f, name: e.target.value }))} />
              </Field>
              <Field label="Описание" full>
                <textarea className="inv-textarea" value={brandForm.description} onChange={e => setBrandForm(f => ({ ...f, description: e.target.value }))} />
              </Field>
            </div>
          </Modal>
        )}
      </div>
    </AppShell>
  );
}
