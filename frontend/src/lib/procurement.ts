// src/lib/procurement.ts
// Self-contained API client for Bruce's Phase-2 tasks (2.1–2.10).
// Deliberately isolated from lib/api.ts (Simeon's auth client) to avoid
// merge conflicts. Only shared contract: the JWT lives in localStorage
// under the key Simeon's login page stores it as ("token").

const BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";
const TOKEN_KEY = "token"; // keep in sync with lib/api.ts TOKEN_KEY

export function getToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(TOKEN_KEY);
}
export function setToken(t: string) {
  if (typeof window !== "undefined") localStorage.setItem(TOKEN_KEY, t);
}
export function clearToken() {
  if (typeof window !== "undefined") localStorage.removeItem(TOKEN_KEY);
}
function authHeaders(extra?: HeadersInit): Record<string, string> {
  const token = typeof window !== "undefined" ? localStorage.getItem(TOKEN_KEY) : null;
  return {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(extra as Record<string, string> | undefined),
  };
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = typeof window !== "undefined" ? localStorage.getItem(TOKEN_KEY) : null;
  const res = await fetch(`${BASE_URL}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers as Record<string, string>),
    },
  });
  if (res.status === 401 && typeof window !== "undefined") {
    localStorage.removeItem(TOKEN_KEY);
    window.location.href = "/login"; // expired session → clean re-login, no red banner
    throw new Error("Session expired — redirecting to sign in…");
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body?.error ?? body?.message ?? `Request failed (${res.status})`);
  return body as T;
}

/* ---------- Types (mirror backend responses) ---------- */
export type Supplier = {
  id: string; name: string; contactEmail?: string | null;
  contactPhone?: string | null; address?: string | null; isActive: boolean;
};
export type Product = {
  id: string; name: string; sku: string; quantity: number;
    trackingType: "NONE" | "LOT" | "SERIAL";
  costPrice: string; // the API sends money as text, e.g. "1.5"  
  sellingPrice: string;
  description?: string | null;
  barcode?: string | null;
  isActive: boolean;
  categoryId?: string | null;
  unitId?: string | null;
  category?: Category | null;
  unit?: Unit | null;
};
export type Category = { id: string; name: string; description?: string | null };
export type Unit = { id: string; name: string; abbreviation: string };
export type ProductInput = {
  name: string; sku: string; barcode: string; costPrice: string; sellingPrice: string;
  trackingType: string; categoryId: string; unitId: string; description: string;
};
export type POLine = {
  id: string; productId: string; quantity: number; unitPrice: number;
  lineTotal: number; receivedQty: number;
  qcStatus: "PENDING" | "PASSED" | "FAILED";
  product?: Product;
};
export type LandedCost = { id: string; description: string; amount: number };
export type PurchaseOrder = {
  id: string; orderNumber: string; status: string; totalAmount: number;
  notes?: string | null; isDropship: boolean;
  supplier?: { id: string; name: string };
  lines: POLine[];
  landedCosts?: LandedCost[];
};

/* ---------- Suppliers (Task 2.1) ---------- */
export const suppliers = {
  list: (status?: "active" | "inactive") =>
    request<Supplier[]>(status ? `/suppliers?status=${status}` : "/suppliers"),
  create: (d: Omit<Supplier, "id" | "isActive">) =>
    request<Supplier>("/suppliers", { method: "POST", body: JSON.stringify(d) }),
  update: (id: string, d: Partial<Supplier>) =>
    request<Supplier>(`/suppliers/${id}`, { method: "PUT", body: JSON.stringify(d) }),
  deactivate: (id: string) => request(`/suppliers/${id}`, { method: "DELETE" }),
  reactivate: (id: string) =>
    request<Supplier>(`/suppliers/${id}`, { method: "PUT", body: JSON.stringify({ isActive: true }) }),
};

/* ---------- Products (read-only stub until Elissa's Task 1.2) ---------- */
export const products = {
  list: () => request<Product[]>("/products"),
  create: (d: ProductInput) =>
    request<Product>("/products", { method: "POST", body: JSON.stringify(d) }),
  update: (id: string, d: ProductInput) =>
    request<Product>(`/products/${id}`, { method: "PUT", body: JSON.stringify(d) }),
  archive: (id: string) => request(`/products/${id}`, { method: "DELETE" }),
  restore: (id: string) =>
    request<Product>(`/products/${id}`, { method: "PUT", body: JSON.stringify({ isActive: true }) }),
};

/* ---------- Categories and units (Task 1.1) ---------- */
export const categories = {
  list: () => request<Category[]>("/categories"),
  create: (d: { name: string; description: string }) =>
    request<Category>("/categories", { method: "POST", body: JSON.stringify(d) }),
  update: (id: string, d: { name: string; description: string }) =>
    request<Category>(`/categories/${id}`, { method: "PUT", body: JSON.stringify(d) }),
  remove: (id: string) => request(`/categories/${id}`, { method: "DELETE" }),
};
export const units = {
  list: () => request<Unit[]>("/units"),
  create: (d: { name: string; abbreviation: string }) =>
    request<Unit>("/units", { method: "POST", body: JSON.stringify(d) }),
  update: (id: string, d: { name: string; abbreviation: string }) =>
    request<Unit>(`/units/${id}`, { method: "PUT", body: JSON.stringify(d) }),
  remove: (id: string) => request(`/units/${id}`, { method: "DELETE" }),
};
/* ---------- Purchase Orders (Tasks 2.2–2.7, 2.10) ---------- */
export const purchaseOrders = {
  list: (status?: string) =>
    request<PurchaseOrder[]>(status ? `/purchase-orders?status=${status}` : "/purchase-orders"),
  get: (id: string) => request<PurchaseOrder>(`/purchase-orders/${id}`),
  create: (d: {
    supplierId: string; orderNumber: string; isDropship?: boolean; notes?: string;
    lines: { productId: string; quantity: number; unitPrice: number }[];
  }) => request<PurchaseOrder>("/purchase-orders", { method: "POST", body: JSON.stringify(d) }),
  submit: (id: string) => request(`/purchase-orders/${id}/submit`, { method: "POST" }),
  cancel: (id: string) => request(`/purchase-orders/${id}/cancel`, { method: "POST" }),
  close: (id: string) => request(`/purchase-orders/${id}/close`, { method: "POST" }),
  receive: (id: string, lines: any[], locationId: string) =>
    request<PurchaseOrder>(`/purchase-orders/${id}/receive`, { method: "POST", body: JSON.stringify({ lines, locationId }) }),
  qcPass: (lineId: string, notes?: string) =>
    request("/purchase-orders/qc/pass", { method: "POST", body: JSON.stringify({ lineId, notes }) }),
  qcFail: (d: { lineId: string; quantity: number; locationId: string; notes: string; lotNumber: string; serials: string[] }) =>
    request("/purchase-orders/qc/fail", { method: "POST", body: JSON.stringify(d) }),
  addLandedCost: (id: string, d: { description: string; amount: number }) =>
    request<LandedCost>(`/purchase-orders/${id}/landed-costs`, { method: "POST", body: JSON.stringify(d) }),
  
};

/* ---------- Account (who is logged in) ---------- */
export type Me = { email: string; role: string; companyName: string };
export const account = {
  me: () => request<Me>("/me"),
};
/* ---------- Stock and locations (Tasks 1.4 to 1.7) ---------- */
export type Location = { id: string; name: string; isActive: boolean };
export type StockRow = {
  id: string; name: string; sku: string; quantity: number;
  trackingType: "NONE" | "LOT" | "SERIAL";
  unit?: Unit | null;
  levels: { locationId: string; quantity: number }[]; // how many in each location
};
export type Movement = {
  id: string; type: string; quantity: number; note?: string | null; createdAt: string;
  product: { name: string; sku: string };
  location: { name: string };
  partner?: string | null; // the customer or the supplier
  orderId?: string | null;
};
export const stock = {
  list: () => request<StockRow[]>("/stock"),
  movements: () => request<Movement[]>("/stock/movements"),
  adjust: (d: { productId: string; locationId: string; quantity: number; note: string }) =>
    request("/stock/adjust", { method: "POST", body: JSON.stringify(d) }),
  transfer: (d: { productId: string; fromLocationId: string; toLocationId: string; quantity: number; note: string }) =>
    request("/stock/transfer", { method: "POST", body: JSON.stringify(d) }),
};
export const locations = {
  list: () => request<Location[]>("/locations"),
  create: (name: string) =>
    request<Location>("/locations", { method: "POST", body: JSON.stringify({ name }) }),
};
/* ---------- Customers and sales orders (Phase 3) ---------- */
export type Customer = {
  id: string; name: string; email?: string | null;
  phone?: string | null; address?: string | null; isActive: boolean;
};
export type CustomerInput = { name: string; email: string; phone: string; address: string };
export type SOLine = {
  id: string; productId: string; quantity: number;
  unitPrice: string; lineTotal: string; unitCost: string; // money comes as text
  product?: Product;
};
export type SalesOrder = {
  id: string; orderNumber: string; status: "DRAFT" | "CONFIRMED" | "SHIPPED" | "CANCELLED";
  totalAmount: string; notes?: string | null; createdAt: string; shippedAt?: string | null;
  customer?: { id: string; name: string; phone?: string | null; address?: string | null };
  lines: SOLine[];
};
export const customers = {
  list: () => request<Customer[]>("/customers"),
  create: (d: CustomerInput) =>
    request<Customer>("/customers", { method: "POST", body: JSON.stringify(d) }),
  update: (id: string, d: Partial<Customer>) =>
    request<Customer>(`/customers/${id}`, { method: "PUT", body: JSON.stringify(d) }),
};
export const salesOrders = {
  list: () => request<SalesOrder[]>("/sales-orders"),
  get: (id: string) => request<SalesOrder>(`/sales-orders/${id}`),
  create: (d: {
    customerId: string; orderNumber: string; notes?: string;
    lines: { productId: string; quantity: number; unitPrice: number }[];
  }) => request<SalesOrder>("/sales-orders", { method: "POST", body: JSON.stringify(d) }),
  confirm: (id: string) => request(`/sales-orders/${id}/confirm`, { method: "POST" }),
  cancel: (id: string) => request(`/sales-orders/${id}/cancel`, { method: "POST" }),
  ship: (id: string, d: { locationId: string; serials: Record<string, string[]> }) =>
    request(`/sales-orders/${id}/ship`, { method: "POST", body: JSON.stringify(d) }),
};

/* ---------- Search (top bar) ---------- */
export type SearchResult = { id: string; kind: string; title: string; detail: string; link: string };
export const search = (q: string) => request<SearchResult[]>(`/search?q=${encodeURIComponent(q)}`);