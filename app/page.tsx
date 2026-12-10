"use client";

import { type FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { BarChart3, Bell, CalendarDays, ChefHat, ChevronDown, CircleDollarSign, Coffee, Grid2X2, LayoutDashboard, LogOut, Moon, Package, Plus, Search, Settings, ShoppingBag, Sun, Trash2, Utensils, Users, X, Receipt, Store } from "lucide-react";

type Workspace = { id: string; name: string; slug: string; business_kind: "restaurant" | "cafe"; role: string; phone?:string|null;email?:string|null;timezone?:string;currency_code?:string };
type MenuItem = { id: string; name: string; description: string | null; price: number; is_vegetarian?: boolean; is_available: boolean; category_id: string | null; menu_categories?: { name: string } | null };
type Order = { id: string; customer_id?: string | null; order_number: number; status: string; channel: string; customer_name: string | null; customer_phone?: string | null; subtotal?: number; discount_amount?: number; tax_amount?: number; total_amount: number; notes?: string | null; created_at: string; table_id?: string | null; order_items?: { item_name: string; quantity: number; unit_price?: number; line_total?: number }[] };
type InventoryItem = { id: string; name: string; quantity: number; unit: string; reorder_level: number };
type DiningTable = { id: string; label: string; capacity: number; area: string | null; is_active: boolean };
type Reservation = { id: string; customer_id?: string | null; table_id: string | null; customer_name: string; customer_phone: string; party_size: number; reservation_at: string; duration_minutes: number; status: string; notes: string | null };
type Recipe={id:string;menu_item_id:string;inventory_item_id:string;quantity_per_item:number;menu_items?:{name:string}|null;inventory_items?:{name:string;unit:string}|null};
type Payment={id:string;order_id:string;method:string;amount:number;reference:string|null;status:string;created_at:string};
type Expense={id:string;category:string;description:string;amount:number;payment_method:string;expense_date:string;reference:string|null;created_at:string};
type TeamMember={id:string;user_id:string;role:string;is_active:boolean;created_at:string};
type Branch={id:string;name:string;slug:string;city:string|null;phone:string|null;is_active:boolean};
type ReservationHour={id?:string;tenant_id:string;branch_id:string;day_of_week:number;opens_at:string;closes_at:string;slot_interval_minutes:number;is_closed:boolean};
type Customer = { id: string; full_name: string; phone: string; email: string | null; notes: string | null; created_at: string; order_count: number; total_spent: number; last_order_at: string | null; reservation_count: number; last_reservation_at: string | null };

const supabase: any = createClient();
const money = (n: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(Number(n || 0));
const labelStatus = (s: string) => s.replaceAll("_", " ").replace(/\b\w/g, c => c.toUpperCase());

export default function Home() {
  const [session, setSession] = useState<any>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authMode, setAuthMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [featureAccess, setFeatureAccess] = useState<Record<string, boolean>>({});
  const [reportData,setReportData]=useState<any>(null);
  const [reportLoading,setReportLoading]=useState(false);
  const [branchId, setBranchId] = useState("");
  const [branchName, setBranchName] = useState("Main Branch");
  const [orders, setOrders] = useState<Order[]>([]);
  const [menu, setMenu] = useState<MenuItem[]>([]);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [recipes,setRecipes]=useState<Recipe[]>([]);const [recipeMenuItemId,setRecipeMenuItemId]=useState("");const [recipeInventoryId,setRecipeInventoryId]=useState("");const [recipeQuantity,setRecipeQuantity]=useState("1");
  const [diningTables, setDiningTables] = useState<DiningTable[]>([]);
  const [tableLabel, setTableLabel] = useState("");
  const [tableCapacity, setTableCapacity] = useState("4");
  const [tableArea, setTableArea] = useState("Main Hall");
  const [editingTableId, setEditingTableId] = useState<string | null>(null);
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [payments,setPayments]=useState<Payment[]>([]); const [expenses,setExpenses]=useState<Expense[]>([]);
  const [team,setTeam]=useState<TeamMember[]>([]); const [branches,setBranches]=useState<Branch[]>([]); const [reservationHours,setReservationHours]=useState<ReservationHour[]>([]);
  const [expenseCategory,setExpenseCategory]=useState("Food supplies"),[expenseDescription,setExpenseDescription]=useState(""),[expenseAmount,setExpenseAmount]=useState(""),[expenseMethod,setExpenseMethod]=useState("cash"),[expenseDate,setExpenseDate]=useState(new Date().toLocaleDateString("en-CA"));
  const [paymentOrderId,setPaymentOrderId]=useState(""),[paymentAmount,setPaymentAmount]=useState(""),[paymentMethod,setPaymentMethod]=useState("cash"),[paymentReference,setPaymentReference]=useState("");
  const [branchNewName,setBranchNewName]=useState(""),[branchNewCity,setBranchNewCity]=useState(""),[teamRoleFilter,setTeamRoleFilter]=useState("all"),[teamNewUserId,setTeamNewUserId]=useState(""),[teamNewRole,setTeamNewRole]=useState("cashier");
  const [settingsName,setSettingsName]=useState(""),[settingsPhone,setSettingsPhone]=useState(""),[settingsEmail,setSettingsEmail]=useState("");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [customerNotes, setCustomerNotes] = useState("");
  const [customerSearch, setCustomerSearch] = useState("");
  const [customerSegment, setCustomerSegment] = useState<"all" | "repeat" | "new">("all");
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [editingCustomerId, setEditingCustomerId] = useState<string | null>(null);
  const [reservationName, setReservationName] = useState("");
  const [reservationPhone, setReservationPhone] = useState("");
  const [reservationParty, setReservationParty] = useState("2");
  const [reservationDate, setReservationDate] = useState(new Date().toLocaleDateString("en-CA"));
  const [reservationTime, setReservationTime] = useState("19:00");
  const [reservationDuration, setReservationDuration] = useState("90");
  const [reservationTable, setReservationTable] = useState("");
  const [reservationNotes, setReservationNotes] = useState("");
  const [reservationFilterDate, setReservationFilterDate] = useState(new Date().toLocaleDateString("en-CA"));
  const [active, setActive] = useState("Dashboard");
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [authError, setAuthError] = useState("");
  const [showWorkspaceForm, setShowWorkspaceForm] = useState(false);
  const [businessName, setBusinessName] = useState("");
  const [businessKind, setBusinessKind] = useState<"restaurant" | "cafe">("restaurant");
  const [newItemName, setNewItemName] = useState("");
  const [newItemPrice, setNewItemPrice] = useState("150");
  const [newItemCategory, setNewItemCategory] = useState("");
  const [newItemDescription,setNewItemDescription]=useState("");const [newItemVegetarian,setNewItemVegetarian]=useState(false);const [editingMenuId,setEditingMenuId]=useState<string|null>(null);
  const [newStockName, setNewStockName] = useState("");
  const [newStockQty, setNewStockQty] = useState("1");
  const [newStockUnit, setNewStockUnit] = useState("kg");
  const [newStockReorder,setNewStockReorder]=useState("2");
  const [search, setSearch] = useState("");
  const [showOrderForm, setShowOrderForm] = useState(false);
  const [orderChannel, setOrderChannel] = useState<"dine_in" | "takeaway" | "delivery">("dine_in");
  const [orderCustomer, setOrderCustomer] = useState("");
  const [orderPhone, setOrderPhone] = useState("");
  const [orderTable, setOrderTable] = useState("");
  const [orderNotes, setOrderNotes] = useState("");
  const [orderCart, setOrderCart] = useState<Record<string, number>>({});
  const [orderDiscount,setOrderDiscount]=useState("0");const [orderTaxRate,setOrderTaxRate]=useState("0");

  const loadWorkspaceData = useCallback(async (tenant: Workspace, preferredBranch?: string) => {
    setBusy(true); setError("");
    try {
      const { data: branches, error: branchError } = await supabase.from("branches").select("id,name,slug,city,phone,is_active").eq("tenant_id", tenant.id).order("created_at");
      if (branchError) throw branchError;
      const { data: entitlementData, error: entitlementError } = await supabase.rpc("get_tenant_usage_snapshot", { p_tenant_id: tenant.id });
      if (entitlementError) throw entitlementError;
      const nextFeatureAccess = entitlementData?.feature_access || {};
      setFeatureAccess(nextFeatureAccess);
      const branch = branches?.find((b: any) => b.id === preferredBranch) || branches?.[0];
      if (!branch) throw new Error("No branch found for this workspace.");
      setBranchId(branch.id); setBranchName(branch.name);
      const canManage = ["owner","manager"].includes(tenant.role);
      const canTakePayments = ["owner","manager","cashier"].includes(tenant.role);
      const [menuRes, orderRes, stockRes, tablesRes, reservationsRes, hoursRes, customersRes, paymentsRes, expensesRes, teamRes, recipesRes] = await Promise.all([
        supabase.from("menu_items").select("id,name,description,price,is_vegetarian,is_available,category_id,menu_categories(name)").eq("tenant_id", tenant.id).eq("branch_id", branch.id).order("name"),
        supabase.from("orders").select("id,customer_id,order_number,status,channel,customer_name,customer_phone,subtotal,discount_amount,tax_amount,total_amount,notes,created_at,table_id,order_items(item_name,quantity,unit_price,line_total)").eq("tenant_id", tenant.id).eq("branch_id", branch.id).order("created_at", { ascending: false }).limit(100),
        canManage ? supabase.from("inventory_items").select("id,name,quantity,unit,reorder_level").eq("tenant_id", tenant.id).eq("branch_id", branch.id).order("name") : Promise.resolve({data:[],error:null}),
        supabase.from("dining_tables").select("id,label,capacity,area,is_active").eq("tenant_id", tenant.id).eq("branch_id", branch.id).order("label"),
        supabase.from("reservations").select("id,customer_id,table_id,customer_name,customer_phone,party_size,reservation_at,duration_minutes,status,notes").eq("tenant_id", tenant.id).eq("branch_id", branch.id).order("reservation_at"),
        supabase.from("branch_reservation_hours").select("id,tenant_id,branch_id,day_of_week,opens_at,closes_at,slot_interval_minutes,is_closed").eq("tenant_id",tenant.id).eq("branch_id",branch.id).order("day_of_week"),
        supabase.from("customer_activity").select("id,full_name,phone,email,notes,created_at,order_count,total_spent,last_order_at,reservation_count,last_reservation_at").eq("tenant_id", tenant.id).order("full_name"),
        canTakePayments ? supabase.from("payments").select("id,order_id,method,amount,reference,status,created_at,orders!inner(branch_id,order_number)").eq("tenant_id",tenant.id).eq("orders.branch_id",branch.id).order("created_at",{ascending:false}).limit(300) : Promise.resolve({data:[],error:null}),
        canManage ? supabase.from("expenses").select("id,category,description,amount,payment_method,expense_date,reference,created_at").eq("tenant_id",tenant.id).eq("branch_id",branch.id).order("expense_date",{ascending:false}).limit(300) : Promise.resolve({data:[],error:null}),
        supabase.from("tenant_memberships").select("id,user_id,role,is_active,created_at").eq("tenant_id",tenant.id).order("created_at"),
        canManage ? supabase.from("menu_item_recipes").select("id,menu_item_id,inventory_item_id,quantity_per_item,menu_items(name),inventory_items(name,unit)").eq("tenant_id",tenant.id).eq("branch_id",branch.id).order("created_at") : Promise.resolve({data:[],error:null})
      ]);
      if (menuRes.error) throw menuRes.error;
      if (orderRes.error) throw orderRes.error;
      if (stockRes.error) throw stockRes.error;
      if (tablesRes.error) throw tablesRes.error;
      if (reservationsRes.error) throw reservationsRes.error;
      if (hoursRes.error) throw hoursRes.error;
      if (customersRes.error) throw customersRes.error;
      if(paymentsRes.error)throw paymentsRes.error;if(expensesRes.error)throw expensesRes.error;if(teamRes.error)throw teamRes.error;if(recipesRes.error)throw recipesRes.error;
      setReservations((reservationsRes.data || []) as Reservation[]); setReservationHours((hoursRes.data||[]) as ReservationHour[]);
      setCustomers((customersRes.data || []) as Customer[]);setPayments((paymentsRes.data||[]) as Payment[]);setExpenses((expensesRes.data||[]) as Expense[]);setTeam((teamRes.data||[]) as TeamMember[]);setBranches((branches||[]) as Branch[]);setRecipes((recipesRes.data||[]) as Recipe[]);
      setDiningTables((tablesRes.data || []) as DiningTable[]);
      setMenu((menuRes.data || []) as unknown as MenuItem[]);
      setOrders((orderRes.data || []) as unknown as Order[]);
      setInventory((stockRes.data || []) as InventoryItem[]);
    } catch (e: any) { setError(e.message || "Could not load workspace data."); }
    finally { setBusy(false); }
  }, []);

  const loadMemberships = useCallback(async (userId: string) => {
    setBusy(true); setError("");
    const { data, error: membershipError } = await supabase.from("tenant_memberships").select("tenant_id,role,tenants(id,name,slug,business_kind,phone,email,timezone,currency_code)").eq("user_id", userId).eq("is_active", true);
    if (membershipError) { setError(membershipError.message); setBusy(false); return; }
    const list = (data || []).map((row: any) => ({ ...row.tenants, role: row.role })).filter((w: any) => w.id) as Workspace[];
    setWorkspaces(list);
    if (list.length) {
      const current = list[0]; setWorkspace(current); await loadWorkspaceData(current);
    } else { setWorkspace(null); setShowWorkspaceForm(true); setBusy(false); }
  }, [loadWorkspaceData]);

  useEffect(() => {
    let mounted = true;
    supabase.auth.getSession().then(({ data }: { data: any }) => {
      if (!mounted) return;
      setSession(data.session); setAuthReady(true);
      if (data.session?.user) void loadMemberships(data.session.user.id);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event: string, nextSession: any) => {
      setSession(nextSession);
      if (nextSession?.user) void loadMemberships(nextSession.user.id);
      else { setWorkspace(null); setWorkspaces([]); setOrders([]); setMenu([]); setInventory([]); setCustomers([]); }
    });
    return () => { mounted = false; listener.subscription.unsubscribe(); };
  }, [loadMemberships]);

  const submitAuth = async (e: FormEvent) => {
    e.preventDefault(); setAuthError(""); setBusy(true);
    try {
      if (authMode === "signup") {
        if (password.length < 12) throw new Error("Use a password with at least 12 characters.");
        const { data, error: signError } = await supabase.auth.signUp({ email, password, options: { data: { full_name: fullName }, emailRedirectTo: "https://restaurantos-demo-kunal-s-project.vercel.app" } });
        if (signError) throw signError;
        if (!data.session) setAuthError("Account created. Check your email to confirm, then sign in.");
        else setMessage("Account created. Set up your first workspace.");
      } else {
        const { error: signError } = await supabase.auth.signInWithPassword({ email, password });
        if (signError) throw signError;
      }
    } catch (e: any) { setAuthError(e.message || "Authentication failed."); }
    finally { setBusy(false); }
  };

  const seedWorkspace = async (tenantId: string, kind: "restaurant" | "cafe", bId: string) => {
    const categoryNames = kind === "cafe" ? ["Coffee", "Tea & Coolers", "Quick Bites", "Desserts"] : ["Starters", "Main Course", "Beverages", "Desserts"];
    const { data: cats, error: catError } = await supabase.from("menu_categories").insert(categoryNames.map((name, i) => ({ tenant_id: tenantId, branch_id: bId, name, sort_order: i + 1 }))).select("id,name");
    if (catError) throw catError;
    const examples = kind === "cafe"
      ? [["Cappuccino","Coffee",160,"Espresso with steamed milk"],["Cold Coffee","Coffee",170,"Chilled creamy coffee"],["Iced Peach Tea","Tea & Coolers",130,"Fresh brewed iced tea"],["Veg Sandwich","Quick Bites",140,"Grilled sandwich"],["Chocolate Brownie","Desserts",120,"Warm chocolate brownie"]]
      : [["Paneer Tikka","Starters",230,"Chargrilled paneer with house spices"],["Crispy Corn","Starters",150,"Crispy corn tossed with herbs"],["Paneer Butter Masala","Main Course",280,"Paneer in creamy tomato gravy"],["Dal Tadka","Main Course",190,"Yellow lentils tempered with spices"],["Masala Soda","Beverages",80,"Fresh lime and masala soda"],["Gulab Jamun","Desserts",100,"Warm milk dumplings in syrup"]];
    const rows = examples.map(([name, category, price, description]) => ({ tenant_id: tenantId, branch_id: bId, category_id: cats?.find((c: any) => c.name === category)?.id, name, price, description, is_vegetarian: true }));
    const { error: itemError } = await supabase.from("menu_items").insert(rows);
    if (itemError) throw itemError;
  };

  const createWorkspace = async (e: FormEvent) => {
    e.preventDefault(); setError(""); setBusy(true);
    try {
      const slug = businessName.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") + "-" + Math.random().toString(36).slice(2, 6);
      const { data: tenant, error: tenantError } = await supabase.from("tenants").insert({ name: businessName, slug, business_kind: businessKind, created_by: session.user.id }).select("id").single();
      if (tenantError) throw tenantError;
      const tenantId = tenant.id;
      const { error: memberError } = await supabase.from("tenant_memberships").insert({ tenant_id: tenantId, user_id: session.user.id, role: "owner" });
      if (memberError) throw memberError;
      const { data: branch, error: bError } = await supabase.from("branches").insert({ tenant_id: tenantId, name: "Main Branch", slug: "main" }).select("id").single();
      if (bError) throw bError;
      await seedWorkspace(tenantId, businessKind, branch.id);
      const next: Workspace = { id: tenantId, name: businessName, slug, business_kind: businessKind, role: "owner" };
      setWorkspace(next); setWorkspaces(old => [...old, next]); setShowWorkspaceForm(false); setBusinessName("");
      await loadWorkspaceData(next, branch.id);
      setMessage("Workspace created and starter menu loaded.");
    } catch (e: any) { setError(e.message || "Could not create workspace."); }
    finally { setBusy(false); }
  };

  const switchWorkspace = async (id: string) => {
    const next = workspaces.find(w => w.id === id);
    if (!next) return;
    setWorkspace(next); await loadWorkspaceData(next);
  };

  const addOrder = async () => {
    if (!workspace || !branchId) return;
    const cartItems = Object.entries(orderCart).filter(([, quantity]) => quantity > 0);
    if (!cartItems.length) { setError("Add at least one menu item before placing the order."); return; }
    if (orderChannel === "dine_in" && !orderTable) { setError("Select a dining table for dine-in orders."); return; }
    setError(""); setBusy(true);
    try {
      const selectedItems = cartItems.map(([id, quantity]) => {
        const item = menu.find(m => m.id === id);
        if (!item || !item.is_available) throw new Error("One selected menu item is unavailable. Refresh and try again.");
        return { item, quantity, lineTotal: Number(item.price) * quantity };
      });
      const subtotal = selectedItems.reduce((sum, row) => sum + row.lineTotal, 0);
      const discountAmount=Math.min(subtotal,Math.max(0,Number(orderDiscount)||0));
      const taxRate=Math.min(28,Math.max(0,Number(orderTaxRate)||0));
      const taxAmount=Math.round((subtotal-discountAmount)*taxRate)/100;
      const totalAmount=subtotal-discountAmount+taxAmount;
      const customerName = orderCustomer.trim() || (orderChannel === "dine_in" ? "Walk-in customer" : "Guest customer");
      const { data: order, error: orderError } = await supabase.from("orders").insert({
        tenant_id: workspace.id, branch_id: branchId, channel: orderChannel, status: "pending",
        table_id: orderChannel === "dine_in" ? orderTable : null,
        customer_name: customerName, customer_phone: orderPhone.trim() || null, subtotal, discount_amount:discountAmount, tax_amount:taxAmount, total_amount:totalAmount,
        notes: orderNotes.trim() || null, created_by: session.user.id
      }).select("id,order_number,status,channel,customer_name,total_amount,created_at").single();
      if (orderError) throw orderError;
      const { error: itemError } = await supabase.from("order_items").insert(selectedItems.map(({ item, quantity, lineTotal }) => ({
        tenant_id: workspace.id, order_id: order.id, menu_item_id: item.id, item_name: item.name,
        quantity, unit_price: Number(item.price), line_total: lineTotal
      })));
      if (itemError) {
        await supabase.rpc("delete_empty_order", { p_order_id: order.id });
        throw itemError;
      }
      setShowOrderForm(false); setOrderCart({}); setOrderCustomer(""); setOrderPhone(""); setOrderTable(""); setOrderNotes(""); setOrderChannel("dine_in");setOrderDiscount("0");setOrderTaxRate("0");
      await loadWorkspaceData(workspace, branchId);
      setMessage("Order #" + order.order_number + " placed and sent to Kitchen Display.");
    } catch (e: any) { setError(e.message || "Could not create order."); }
    finally { setBusy(false); }
  };

  const printOrderDocument = (order: Order, kind: "bill" | "kitchen") => {
    if (!workspace) return;
    const popup = window.open("", "_blank", "width=420,height=720");
    if (!popup) { setError("Allow pop-ups to print this document."); return; }
    const esc = (value: unknown) => String(value ?? "").replace(/[&<>"']/g, char => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char] || char));
    const items = order.order_items || [];
    const subtotal = Number(order.subtotal ?? items.reduce((sum,item)=>sum+Number(item.line_total ?? Number(item.unit_price||0)*item.quantity),0));
    const discount = Number(order.discount_amount || 0);
    const tax = Number(order.tax_amount || 0);
    const total = Number(order.total_amount || 0);
    const paid = payments.filter(p=>p.order_id===order.id&&p.status==="recorded").reduce((sum,p)=>sum+Number(p.amount),0);
    const table = diningTables.find(t=>t.id===order.table_id)?.label;
    const title = kind === "bill" ? "Customer Bill" : "Kitchen Ticket";
    const rows = items.map(item => `<tr><td>${esc(item.item_name)}</td><td class="qty">${Number(item.quantity)}</td>${kind==="bill"?`<td class="money">₹${(Number(item.line_total ?? Number(item.unit_price||0)*item.quantity)).toFixed(2)}</td>`:""}</tr>`).join("");
    popup.document.write(`<!doctype html><html><head><title>${title} · #${order.order_number}</title><meta name="viewport" content="width=device-width,initial-scale=1"><style>
      *{box-sizing:border-box}body{font-family:Arial,sans-serif;color:#111;margin:0;padding:22px;font-size:12px}main{max-width:360px;margin:auto}.center{text-align:center}.muted{color:#555}.rule{border:0;border-top:1px dashed #777;margin:12px 0}h1{font-size:20px;margin:0 0 4px}h2{font-size:15px;margin:14px 0 8px}.meta{display:flex;justify-content:space-between;gap:10px;margin:5px 0}table{width:100%;border-collapse:collapse;margin-top:12px}td{padding:7px 2px;border-bottom:1px dotted #bbb;vertical-align:top}.qty{text-align:center;width:42px}.money{text-align:right;white-space:nowrap}.totals{margin-top:10px}.grand{font-size:17px;font-weight:700}.notes{white-space:pre-wrap}.actions{text-align:center;margin-top:20px}button{padding:9px 16px}@media print{body{padding:0}.actions{display:none}}@page{margin:8mm}
    </style></head><body><main>
      <header class="center"><h1>${esc(workspace.name)}</h1><div>${esc(branchName)}</div>${workspace.phone?`<div>${esc(workspace.phone)}</div>`:""}<div class="muted">${title}</div></header>
      <hr class="rule"><div class="meta"><b>Order #${order.order_number}</b><span>${new Date(order.created_at).toLocaleString()}</span></div>
      <div class="meta"><span>Customer</span><b>${esc(order.customer_name||"Walk-in")}</b></div>${order.customer_phone?`<div class="meta"><span>Phone</span><b>${esc(order.customer_phone)}</b></div>`:""}
      <div class="meta"><span>Type</span><b>${esc(order.channel.replace("_"," "))}</b></div>${table?`<div class="meta"><span>Table</span><b>${esc(table)}</b></div>`:""}
      <table><thead><tr><td><b>Item</b></td><td class="qty"><b>Qty</b></td>${kind==="bill"?'<td class="money"><b>Amount</b></td>':""}</tr></thead><tbody>${rows}</tbody></table>
      ${kind==="bill"?`<section class="totals"><div class="meta"><span>Subtotal</span><span>₹${subtotal.toFixed(2)}</span></div><div class="meta"><span>Discount</span><span>−₹${discount.toFixed(2)}</span></div><div class="meta"><span>Tax</span><span>₹${tax.toFixed(2)}</span></div><hr class="rule"><div class="meta grand"><span>Total</span><span>₹${total.toFixed(2)}</span></div><div class="meta"><span>Paid</span><span>₹${paid.toFixed(2)}</span></div><div class="meta"><b>Balance due</b><b>₹${Math.max(0,total-paid).toFixed(2)}</b></div></section>`:""}
      ${order.notes?`<hr class="rule"><div><b>Notes:</b><div class="notes">${esc(order.notes)}</div></div>`:""}
      <hr class="rule"><div class="center muted">${kind==="bill"?"Thank you. Please visit again.":"Kitchen copy · Prepare carefully"}</div>
      <div class="actions"><button onclick="window.print()">Print</button></div>
    </main><script>window.onload=()=>setTimeout(()=>window.print(),250)</script></body></html>`);
    popup.document.close();
  };

  const updateOrder = async (order: Order) => {
    if (!workspace) return;
    const { error: updateError } = await supabase.rpc("advance_order_status", { p_order_id: order.id });
    if (updateError) setError(updateError.message); else await loadWorkspaceData(workspace, branchId);
  };

  const toggleMenuItem=async(item:MenuItem)=>{if(!workspace)return;const {error:e}=await supabase.from("menu_items").update({is_available:!item.is_available}).eq("id",item.id).eq("tenant_id",workspace.id);if(e)setError(e.message);else{await loadWorkspaceData(workspace,branchId);setMessage(item.is_available?"Menu item marked unavailable.":"Menu item made available.");}};

  const addMenuItem = async (e: FormEvent) => {
    e.preventDefault(); if (!workspace || !branchId) return;
    setBusy(true); setError("");
    try {
      let categoryId = menu.find(m => m.menu_categories?.name === newItemCategory)?.category_id;
      if (!categoryId) {
        const { data: cat, error: catError } = await supabase.from("menu_categories").insert({ tenant_id: workspace.id, branch_id: branchId, name: newItemCategory || "General" }).select("id").single();
        if (catError) throw catError; categoryId = cat.id;
      }
      const payload={category_id:categoryId,name:newItemName.trim(),price:Number(newItemPrice),description:newItemDescription.trim()||null,is_vegetarian:newItemVegetarian};
      const result=editingMenuId
        ? await supabase.from("menu_items").update(payload).eq("id",editingMenuId).eq("tenant_id",workspace.id)
        : await supabase.from("menu_items").insert({tenant_id:workspace.id,branch_id:branchId,...payload,is_available:true});
      if(result.error)throw result.error;
      setNewItemName("");setNewItemDescription("");setNewItemPrice("150");setNewItemCategory("");setNewItemVegetarian(false);setEditingMenuId(null);
      await loadWorkspaceData(workspace, branchId); setMessage(editingMenuId?"Menu item updated.":"Menu item saved.");
    } catch (e: any) { setError(e.message || "Could not add menu item."); }
    finally { setBusy(false); }
  };

  const deleteMenuItem = async (id: string) => {
    if (!workspace) return;
    const { error: deleteError } = await supabase.from("menu_items").delete().eq("id", id).eq("tenant_id", workspace.id);
    if (deleteError) setError(deleteError.message); else await loadWorkspaceData(workspace, branchId);
  };

  const saveDiningTable = async (e: FormEvent) => {
    e.preventDefault(); if (!workspace || !branchId) return;
    const label = tableLabel.trim();
    if (!label || Number(tableCapacity) < 1) { setError("Enter a table name and valid seating capacity."); return; }
    const wasEditing = Boolean(editingTableId); setBusy(true); setError("");
    try {
      const payload = { tenant_id: workspace.id, branch_id: branchId, label, capacity: Number(tableCapacity), area: tableArea.trim() || null, is_active: true };
      const result = editingTableId
        ? await supabase.from("dining_tables").update({ label, capacity: Number(tableCapacity), area: tableArea.trim() || null }).eq("id", editingTableId).eq("tenant_id", workspace.id)
        : await supabase.from("dining_tables").insert(payload);
      if (result.error) throw result.error;
      setTableLabel(""); setTableCapacity("4"); setTableArea("Main Hall"); setEditingTableId(null);
      await loadWorkspaceData(workspace, branchId); setMessage(wasEditing ? "Table updated." : "Table added.");
    } catch (e: any) { setError(e.message || "Could not save table."); }
    finally { setBusy(false); }
  };

  const editDiningTable = (table: DiningTable) => {
    setEditingTableId(table.id); setTableLabel(table.label); setTableCapacity(String(table.capacity)); setTableArea(table.area || "");
  };

  const toggleDiningTable = async (table: DiningTable) => {
    if (!workspace) return;
    const { error: updateError } = await supabase.from("dining_tables").update({ is_active: !table.is_active }).eq("id", table.id).eq("tenant_id", workspace.id);
    if (updateError) setError(updateError.message); else await loadWorkspaceData(workspace, branchId);
  };

  const updateReservationHour = (day:number, patch:Partial<ReservationHour>) => setReservationHours(current=>current.map(h=>h.day_of_week===day?{...h,...patch}:h));

  const saveReservationHours = async (e:FormEvent) => {
    e.preventDefault(); if(!workspace||!branchId)return;
    if(!["owner","manager"].includes(workspace.role)){setError("Only owners and managers can change reservation hours.");return;}
    for(const h of reservationHours){if(!h.is_closed&&(!h.opens_at||!h.closes_at||h.closes_at<=h.opens_at)){setError("Closing time must be later than opening time for every open day.");return;}}
    setBusy(true);setError("");
    try{
      const rows=reservationHours.map(h=>({tenant_id:workspace.id,branch_id:branchId,day_of_week:h.day_of_week,opens_at:h.opens_at,closes_at:h.closes_at,slot_interval_minutes:h.slot_interval_minutes,is_closed:h.is_closed}));
      const {error:e}=await supabase.from("branch_reservation_hours").upsert(rows,{onConflict:"branch_id,day_of_week"});
      if(e)throw e;
      await loadWorkspaceData(workspace,branchId);setMessage("Weekly reservation hours saved.");
    }catch(e:any){setError(e.message||"Could not save reservation hours.");}
    finally{setBusy(false);}
  };

  const createReservation = async (e: FormEvent) => {
    e.preventDefault(); if (!workspace || !branchId) return;
    const party = Number(reservationParty); const duration = Number(reservationDuration);
    if (!reservationName.trim() || !reservationPhone.trim() || party < 1 || duration < 15) { setError("Enter valid guest details, party size and duration."); return; }
    const selectedTable = reservationTable ? diningTables.find(t => t.id === reservationTable) : null;
    if (selectedTable && selectedTable.capacity < party) { setError("Selected table does not have enough seats."); return; }
    const reservationAt = new Date(reservationDate + "T" + reservationTime).toISOString();
    if (new Date(reservationAt).getTime() < Date.now() - 60000) { setError("Reservation time must be in the future."); return; }
    setBusy(true); setError("");
    try {
      const { error: insertError } = await supabase.from("reservations").insert({ tenant_id: workspace.id, branch_id: branchId, table_id: reservationTable || null, customer_name: reservationName.trim(), customer_phone: reservationPhone.trim(), party_size: party, reservation_at: reservationAt, duration_minutes: duration, notes: reservationNotes.trim() || null, status: "pending" });
      if (insertError) throw insertError;
      setReservationName(""); setReservationPhone(""); setReservationParty("2"); setReservationTable(""); setReservationNotes("");
      await loadWorkspaceData(workspace, branchId); setMessage("Reservation created.");
    } catch (e: any) { setError(e.message || "Could not create reservation."); }
    finally { setBusy(false); }
  };

  const updateReservationStatus = async (reservation: Reservation, status: string) => {
    if (!workspace) return;
    setBusy(true); setError("");
    try {
      const { error: updateError } = await supabase.rpc("update_reservation_status", { p_reservation_id: reservation.id, p_status: status });
      if (updateError) throw updateError;
      await loadWorkspaceData(workspace, branchId);
      setMessage("Reservation marked " + status + ". A notification event has been queued for configured delivery channels.");
    } catch (e: any) { setError(e.message || "Could not update reservation status."); }
    finally { setBusy(false); }
  };

  const createCustomer = async (e: FormEvent) => {
    e.preventDefault(); if (!workspace) return;
    const name = customerName.trim();
    const phone = customerPhone.trim();
    const normalized = phone.replace(/\\D/g, "");
    if (!name || normalized.length < 7) { setError("Enter a customer name and a valid phone number."); return; }
    setBusy(true); setError("");
    try {
      const payload = {
        tenant_id: workspace.id, full_name: name, phone, phone_normalized: normalized,
        email: customerEmail.trim() || null, notes: customerNotes.trim() || null
      };
      const result = editingCustomerId
        ? await supabase.from("customers").update({ full_name: name, phone, phone_normalized: normalized, email: payload.email, notes: payload.notes }).eq("id", editingCustomerId).eq("tenant_id", workspace.id)
        : await supabase.from("customers").upsert(payload, { onConflict: "tenant_id,phone_normalized" });
      if (result.error) throw result.error;
      setCustomerName(""); setCustomerPhone(""); setCustomerEmail(""); setCustomerNotes(""); setEditingCustomerId(null);
      await loadWorkspaceData(workspace, branchId);
      setMessage(editingCustomerId ? "Customer profile updated." : "Customer profile saved. Existing phone numbers are matched to the same profile.");
    } catch (e: any) { setError(e.message || "Could not save customer profile."); }
    finally { setBusy(false); }
  };

  useEffect(()=>{if(workspace){setSettingsName(workspace.name);setSettingsPhone(workspace.phone||"");setSettingsEmail(workspace.email||"");}},[workspace]);
  const saveWorkspaceSettings=async(e:FormEvent)=>{e.preventDefault();if(!workspace)return;setBusy(true);setError("");try{const payload={name:settingsName.trim(),phone:settingsPhone.trim()||null,email:settingsEmail.trim()||null};const {error:e}=await supabase.from("tenants").update(payload).eq("id",workspace.id);if(e)throw e;const updated={...workspace,...payload};setWorkspace(updated);setWorkspaces(old=>old.map(w=>w.id===workspace.id?updated:w));setMessage("Workspace settings saved.");}catch(e:any){setError(e.message||"Could not save workspace settings.");}finally{setBusy(false);}};
  const recordPayment=async(e:FormEvent)=>{e.preventDefault();if(!workspace||!paymentOrderId)return;const amount=Number(paymentAmount);const due=Math.max(0,Number(orders.find(o=>o.id===paymentOrderId)?.total_amount||0)-(payments.filter(p=>p.order_id===paymentOrderId&&p.status==="recorded").reduce((sum,p)=>sum+Number(p.amount),0)));if(!Number.isFinite(amount)||amount<=0||amount>due+0.001){setError("Payment must be greater than zero and cannot exceed the outstanding balance.");return;}setBusy(true);setError("");try{const {error:e}=await supabase.from("payments").insert({tenant_id:workspace.id,order_id:paymentOrderId,method:paymentMethod,amount,reference:paymentReference.trim()||null,status:"recorded"});if(e)throw e;setPaymentOrderId("");setPaymentAmount("");setPaymentReference("");await loadWorkspaceData(workspace,branchId);setMessage("Payment recorded.");}catch(e:any){setError(e.message||"Could not record payment.");}finally{setBusy(false);}};
  const addExpense=async(e:FormEvent)=>{e.preventDefault();if(!workspace||!branchId)return;const amount=Number(expenseAmount);if(!expenseDescription.trim()||!Number.isFinite(amount)||amount<=0){setError("Enter valid expense details.");return;}setBusy(true);setError("");try{const {error:e}=await supabase.from("expenses").insert({tenant_id:workspace.id,branch_id:branchId,category:expenseCategory,description:expenseDescription.trim(),amount,payment_method:expenseMethod,expense_date:expenseDate,created_by:session.user.id});if(e)throw e;setExpenseDescription("");setExpenseAmount("");await loadWorkspaceData(workspace,branchId);setMessage("Expense saved.");}catch(e:any){setError(e.message||"Could not save expense.");}finally{setBusy(false);}};
  const addBranch=async(e:FormEvent)=>{e.preventDefault();if(!workspace||!branchNewName.trim())return;const slug=branchNewName.toLowerCase().trim().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"")+"-"+Math.random().toString(36).slice(2,5);setBusy(true);setError("");try{const {data,error:e}=await supabase.from("branches").insert({tenant_id:workspace.id,name:branchNewName.trim(),slug,city:branchNewCity.trim()||null}).select("id").single();if(e)throw e;const {data:sourceCategories,error:categoryError}=await supabase.from("menu_categories").select("id,name,sort_order,is_active").eq("tenant_id",workspace.id).eq("branch_id",branchId);if(categoryError)throw categoryError;const {data:sourceItems,error:itemReadError}=await supabase.from("menu_items").select("name,description,image_url,price,is_vegetarian,is_available,sort_order,category_id").eq("tenant_id",workspace.id).eq("branch_id",branchId);if(itemReadError)throw itemReadError;let categoryMap:Record<string,string>={};if(sourceCategories?.length){const {data:newCategories,error:newCategoryError}=await supabase.from("menu_categories").insert(sourceCategories.map((c:any)=>({tenant_id:workspace.id,branch_id:data.id,name:c.name,sort_order:c.sort_order,is_active:c.is_active}))).select("id,name");if(newCategoryError)throw newCategoryError;for(const oldCategory of sourceCategories){const match=newCategories?.find((c:any)=>c.name===oldCategory.name);if(match)categoryMap[oldCategory.id]=match.id;}}if(sourceItems?.length){const {error:copyError}=await supabase.from("menu_items").insert(sourceItems.map((item:any)=>({tenant_id:workspace.id,branch_id:data.id,category_id:item.category_id?categoryMap[item.category_id]||null:null,name:item.name,description:item.description,image_url:item.image_url,price:item.price,is_vegetarian:item.is_vegetarian,is_available:item.is_available,sort_order:item.sort_order})));if(copyError)throw copyError;}setBranchNewName("");setBranchNewCity("");await loadWorkspaceData(workspace,data.id);setMessage("Branch created with a copy of the current menu. Set up its tables and inventory separately.");}catch(e:any){setError(e.message||"Could not create branch.");}finally{setBusy(false);}};
  const addTeamMember=async(e:FormEvent)=>{e.preventDefault();if(!workspace||!teamNewUserId.trim())return;setBusy(true);setError("");try{const {error:e}=await supabase.from("tenant_memberships").insert({tenant_id:workspace.id,user_id:teamNewUserId.trim(),role:teamNewRole,is_active:true});if(e)throw e;setTeamNewUserId("");await loadWorkspaceData(workspace,branchId);setMessage("Team member added.");}catch(e:any){setError(e.message||"Could not add member. Confirm the user has registered and the UUID is correct.");}finally{setBusy(false);}};
  const updateTeamMember=async(m:TeamMember,patch:Partial<TeamMember>)=>{if(!workspace)return;const {error:e}=await supabase.from("tenant_memberships").update(patch).eq("id",m.id).eq("tenant_id",workspace.id);if(e)setError(e.message);else{await loadWorkspaceData(workspace,branchId);setMessage("Team access updated.");}};
  const addRecipe=async(e:FormEvent)=>{e.preventDefault();if(!workspace||!branchId||!recipeMenuItemId||!recipeInventoryId)return;const qty=Number(recipeQuantity);if(!Number.isFinite(qty)||qty<=0){setError("Recipe quantity must be greater than zero.");return;}setBusy(true);setError("");try{const {error:e}=await supabase.from("menu_item_recipes").insert({tenant_id:workspace.id,branch_id:branchId,menu_item_id:recipeMenuItemId,inventory_item_id:recipeInventoryId,quantity_per_item:qty});if(e)throw e;setRecipeQuantity("1");await loadWorkspaceData(workspace,branchId);setMessage("Ingredient recipe saved. Future orders will deduct this stock automatically.");}catch(e:any){setError(e.message||"Could not save recipe.");}finally{setBusy(false);}};
  const deleteRecipe=async(id:string)=>{if(!workspace)return;const {error:e}=await supabase.from("menu_item_recipes").delete().eq("id",id).eq("tenant_id",workspace.id);if(e)setError(e.message);else await loadWorkspaceData(workspace,branchId);};

  const addStock = async (e: FormEvent) => {
    e.preventDefault(); if (!workspace || !branchId) return;
    const quantity=Number(newStockQty),reorder=Number(newStockReorder);
    if(!newStockName.trim()||!Number.isFinite(quantity)||quantity<0||!Number.isFinite(reorder)||reorder<0){setError("Enter valid stock and reorder quantities.");return;}
    setBusy(true);setError("");
    try{
      const {data,error:stockError}=await supabase.from("inventory_items").insert({tenant_id:workspace.id,branch_id:branchId,name:newStockName.trim(),quantity,unit:newStockUnit,reorder_level:reorder}).select("id").single();
      if(stockError)throw stockError;
      if(quantity>0){const {error:movementError}=await supabase.from("stock_movements").insert({tenant_id:workspace.id,inventory_item_id:data.id,movement_type:"purchase",quantity,note:"Opening stock"});if(movementError)throw movementError;}
      setNewStockName("");setNewStockQty("0");setNewStockReorder("2");await loadWorkspaceData(workspace,branchId);setMessage("Inventory item added.");
    }catch(e:any){setError(e.message||"Could not add inventory item.");}finally{setBusy(false);}
  };

  const adjustStock=async(item:InventoryItem,delta:number)=>{if(!workspace)return;const next=Number(item.quantity)+delta;if(next<0){setError("Stock quantity cannot go below zero.");return;}const {error:e}=await supabase.from("inventory_items").update({quantity:next,updated_at:new Date().toISOString()}).eq("id",item.id).eq("tenant_id",workspace.id);if(e){setError(e.message);return;}const {error:movementError}=await supabase.from("stock_movements").insert({tenant_id:workspace.id,inventory_item_id:item.id,movement_type:delta>0?"purchase":"consumption",quantity:Math.abs(delta),note:delta>0?"Manual stock addition":"Manual stock usage"});if(movementError){setError(movementError.message);return;}await loadWorkspaceData(workspace,branchId);};
  const filteredOrders = useMemo(() => orders.filter(o => (String(o.order_number).includes(search) || (o.customer_name || "").toLowerCase().includes(search.toLowerCase()))), [orders, search]);
  const filteredCustomers = useMemo(() => customers.filter(c => {
    const matchesSearch = [c.full_name, c.phone, c.email || ""].some(v => v.toLowerCase().includes(customerSearch.toLowerCase()));
    const matchesSegment = customerSegment === "all" || (customerSegment === "repeat" ? Number(c.order_count) > 1 : Number(c.order_count) <= 1);
    return matchesSearch && matchesSegment;
  }), [customers, customerSearch, customerSegment]);
  const selectedCustomer = customers.find(c => c.id === selectedCustomerId) || null;
  const selectedCustomerOrders = selectedCustomer ? orders.filter(o => o.customer_id === selectedCustomer.id).sort((a,b) => b.created_at.localeCompare(a.created_at)) : [];
  const selectedCustomerReservations = selectedCustomer ? reservations.filter(r => r.customer_id === selectedCustomer.id).sort((a,b) => b.reservation_at.localeCompare(a.reservation_at)) : [];
  const todayOrders = orders.filter(o => new Date(o.created_at).toDateString() === new Date().toDateString());
  const paidByOrder=useMemo(()=>payments.filter(p=>p.status==="recorded").reduce((m,p)=>{m[p.order_id]=(m[p.order_id]||0)+Number(p.amount);return m;},{} as Record<string,number>),[payments]);const totalPayments=payments.filter(p=>p.status==="recorded").reduce((a,p)=>a+Number(p.amount),0);const totalExpenses=expenses.reduce((a,x)=>a+Number(x.amount),0);const outstanding=orders.filter(o=>o.status!=="cancelled").reduce((a,o)=>a+Math.max(0,Number(o.total_amount)-(paidByOrder[o.id]||0)),0);const filteredTeam=team.filter(m=>teamRoleFilter==="all"||m.role===teamRoleFilter);
  useEffect(()=>{
    if(active!=="Reports" || !workspace || !branchId || featureAccess.reports===false)return;
    let live=true;setReportLoading(true);
    const end=new Date();const start=new Date(end);start.setDate(1);
    const toDate=(d:Date)=>d.toLocaleDateString("en-CA");
    supabase.rpc("get_tenant_branch_report",{p_tenant_id:workspace.id,p_branch_id:branchId,p_start_date:toDate(start),p_end_date:toDate(end)})
      .then(({data,error}:any)=>{if(!live)return;if(error){setError(error.message);setReportData(null);}else setReportData(data);})
      .finally(()=>{if(live)setReportLoading(false);});
    return()=>{live=false;};
  },[active,workspace?.id,branchId,featureAccess.reports]);
  const reportRevenue=Number(reportData?.sales?.revenue||0);
  const reportOrderCount=Number(reportData?.sales?.orders||0);
  const reportAverage=Number(reportData?.sales?.average_order||0);
  const paymentMethodTotals=(reportData?.payment_methods||{}) as Record<string,number>;
  const expenseCategoryTotals=(reportData?.expenses?.categories||{}) as Record<string,number>;
  const reportExpenses=Number(reportData?.expenses?.total||0);
  const topSellingItems=((reportData?.top_items||[]) as any[]).map(x=>[x.name,Number(x.quantity)] as [string,number]);

  const revenue = todayOrders.filter(o => !["cancelled"].includes(o.status)).reduce((sum, o) => sum + Number(o.total_amount), 0);
  const preparing = orders.filter(o => ["pending","preparing"].includes(o.status)).length;
  const ready = orders.filter(o => o.status === "ready").length;

  if (!authReady) return <div className="auth-shell"><div className="auth-card">Loading RestaurantOS…</div></div>;
  if (!session) return <div className="auth-shell"><form className="auth-card" onSubmit={submitAuth}><div className="brandmark auth-mark">R</div><div className="auth-kicker">CURAKART PRODUCT</div><h1>Restaurant<span>OS</span></h1><p>One workspace for every part of your restaurant or café.</p><div className="auth-tabs"><button type="button" className={authMode === "signin" ? "chosen" : ""} onClick={() => setAuthMode("signin")}>Sign in</button><button type="button" className={authMode === "signup" ? "chosen" : ""} onClick={() => setAuthMode("signup")}>Create account</button></div>{authMode === "signup" && <label>Your name<input required value={fullName} onChange={e => setFullName(e.target.value)} placeholder="Full name" /></label>}<label>Email address<input type="email" required value={email} onChange={e => setEmail(e.target.value)} placeholder="you@business.com" /></label><label>Password<input type="password" required minLength={authMode === "signup" ? 12 : 1} value={password} onChange={e => setPassword(e.target.value)} placeholder={authMode === "signup" ? "At least 12 characters" : "Your password"} /></label>{authError && <div className="error-msg">{authError}</div>}<button className="btn primary auth-submit" disabled={busy}>{busy ? "Please wait…" : authMode === "signin" ? "Sign in to workspace" : "Create account"}</button><small>Secure sign-in powered by Supabase Auth.</small></form></div>;

  return <div className={"app " + theme}>
    <aside className="sidebar"><div className="brand"><div className="brandmark">R</div><span>Restaurant<span className="brandgreen">OS</span><small>BY CURAKART</small></span></div>
      {workspaces.length > 0 && <div className="workspace-picker"><label>WORKSPACE</label><select value={workspace?.id || ""} onChange={e => void switchWorkspace(e.target.value)}>{workspaces.map(w => <option key={w.id} value={w.id}>{w.name} · {w.business_kind}</option>)}</select><button className="add-workspace" onClick={() => setShowWorkspaceForm(true)}><Plus size={13}/> Add workspace</button></div>}
      <div className="navlabel">OPERATIONS</div>{[[ "Dashboard", LayoutDashboard ],["Orders",ShoppingBag],["Billing",CircleDollarSign],["Expenses",Receipt],["Staff",Users],["Branches",Store],["Kitchen display",ChefHat],["Tables",Grid2X2],["Reservations",CalendarDays],["Menu",Utensils],["Inventory",Package],["Customers",Users],["Reports",BarChart3],["Settings",Settings]].filter((entry:any)=>{const name=entry[0];const role=workspace?.role||"";if(["Expenses","Staff","Branches","Inventory","Settings","Tables"].includes(name))return ["owner","manager"].includes(role);if(name==="Billing")return ["owner","manager","cashier"].includes(role);if(name==="Reports")return ["owner","manager"].includes(role) && featureAccess.reports!==false;if(name==="Inventory")return ["owner","manager"].includes(role) && featureAccess.inventory!==false;if(name==="Reservations")return role!=="kitchen" && featureAccess.reservations!==false;if(name==="Customers")return role!=="kitchen";if(name==="Orders")return role!=="kitchen";return true;}).map(([name, Icon]: any) => <button key={name} className={"navitem " + (active === name ? "active" : "")} onClick={() => setActive(name)}><Icon size={17}/>{name}</button>)}
      <a className="navitem" href="/subscription"><Receipt size={17}/>Subscription</a>
      <div className="sidebarfoot"><div className="planline"><span className="live-dot"/>Connected workspace</div><div className="muted">Live database · Tenant-scoped access</div><button className="add-workspace" onClick={() => void supabase.auth.signOut()}><LogOut size={13}/> Sign out</button></div>
    </aside>
    <main className="main"><header className="topbar"><div className="crumb">Workspace <span>/</span> <b>{active}</b></div><div className="topright"><span className="date">{session.user.email}</span><button className="iconbtn" onClick={() => setTheme(theme === "light" ? "dark" : "light")} aria-label="Toggle theme">{theme === "light" ? <Moon size={17}/> : <Sun size={17}/>}</button><div className="avatar">{(session.user.email || "U").slice(0,2).toUpperCase()}</div></div></header>
      <div className="content"><div className="pagehead"><div><div className="eyebrow">{workspace ? workspace.business_kind.toUpperCase() + " · " + branchName.toUpperCase() : "WORKSPACE SETUP"}</div><h1>{active === "Dashboard" ? "Business overview" : active}</h1><p>{workspace ? "Live operational data from your RestaurantOS workspace." : "Create a workspace to start managing operations."}</p></div>{workspace && ["owner","manager","cashier","waiter"].includes(workspace.role) && <div className="headactions"><button className="btn primary" onClick={() => { setError(""); setShowOrderForm(true); }} disabled={busy}><Plus size={15}/> New order</button></div>}</div>
      {message && <div className="toast"><span>{message}</span><button onClick={() => setMessage("")}><X size={14}/></button></div>}{error && <div className="error-msg page-error">{error}<button onClick={() => setError("")}><X size={14}/></button></div>}
      {showOrderForm && <div className="modal-backdrop"><section className="panel order-modal"><div className="panel-heading"><div><h2>Create customer order</h2><p>Select items and quantities, then place the order.</p></div><button className="iconbtn" onClick={() => setShowOrderForm(false)}><X size={17}/></button></div><div className="inline-form"><label>Order type<select value={orderChannel} onChange={e => setOrderChannel(e.target.value as "dine_in" | "takeaway" | "delivery")}><option value="dine_in">Dine-in</option><option value="takeaway">Takeaway</option><option value="delivery">Delivery</option></select></label><label>Customer name<input value={orderCustomer} onChange={e => setOrderCustomer(e.target.value)} placeholder="Customer name (optional for walk-in)"/></label><label>Phone number<input type="tel" value={orderPhone} onChange={e => setOrderPhone(e.target.value)} placeholder="+91 98765 43210"/></label>{orderChannel === "dine_in" && <label>Dining table<select value={orderTable} onChange={e => setOrderTable(e.target.value)} required><option value="">Select available table</option>{diningTables.filter(t => t.is_active && !orders.some(o => o.table_id === t.id && !["completed","cancelled"].includes(o.status))).map(t => <option key={t.id} value={t.id}>{t.label} · {t.capacity} seats · {t.area || "General"}</option>)}</select></label>}</div><div className="inline-form order-adjustments"><label>Discount (₹)<input type="number" min="0" step="0.01" value={orderDiscount} onChange={e=>setOrderDiscount(e.target.value)}/></label><label>Tax rate (%)<input type="number" min="0" max="28" step="0.1" value={orderTaxRate} onChange={e=>setOrderTaxRate(e.target.value)}/></label></div><label className="order-notes-label">Special instructions<input value={orderNotes} onChange={e => setOrderNotes(e.target.value)} placeholder="Less spicy, no onion, etc."/></label><h3 className="order-menu-title">Menu items</h3><div className="order-menu-list">{menu.filter(m => m.is_available).map(m => <div className="order-menu-row" key={m.id}><div><b>{m.name}</b><small>{money(m.price)} · {m.menu_categories?.name || "Menu"}</small></div><div className="quantity-control"><button type="button" onClick={() => setOrderCart(old => ({...old, [m.id]: Math.max(0, (old[m.id] || 0) - 1)}))}>−</button><b>{orderCart[m.id] || 0}</b><button type="button" onClick={() => setOrderCart(old => ({...old, [m.id]: (old[m.id] || 0) + 1}))}>+</button></div></div>)}</div>{menu.filter(m => m.is_available).length === 0 && <div className="empty">No available menu items. Add items in Menu first.</div>}<div className="order-modal-footer"><div><small>Subtotal {money(menu.reduce((sum,m) => sum + Number(m.price) * (orderCart[m.id] || 0),0))} · Discount {money(Math.min(menu.reduce((sum,m) => sum + Number(m.price) * (orderCart[m.id] || 0),0),Math.max(0,Number(orderDiscount)||0)))} · Tax {money((menu.reduce((sum,m) => sum + Number(m.price) * (orderCart[m.id] || 0),0)-Math.min(menu.reduce((sum,m) => sum + Number(m.price) * (orderCart[m.id] || 0),0),Math.max(0,Number(orderDiscount)||0)))*Math.min(28,Math.max(0,Number(orderTaxRate)||0))/100)}</small><h2>{money(menu.reduce((sum,m) => sum + Number(m.price) * (orderCart[m.id] || 0),0)-Math.min(menu.reduce((sum,m) => sum + Number(m.price) * (orderCart[m.id] || 0),0),Math.max(0,Number(orderDiscount)||0))+(menu.reduce((sum,m) => sum + Number(m.price) * (orderCart[m.id] || 0),0)-Math.min(menu.reduce((sum,m) => sum + Number(m.price) * (orderCart[m.id] || 0),0),Math.max(0,Number(orderDiscount)||0)))*Math.min(28,Math.max(0,Number(orderTaxRate)||0))/100)}</h2></div><div><button className="btn" onClick={() => setShowOrderForm(false)}>Cancel</button><button className="btn primary" disabled={busy || !Object.values(orderCart).some(q => q > 0)} onClick={() => void addOrder()}>{busy ? "Placing…" : "Place order"}</button></div></div></section></div>}
      {showWorkspaceForm && <section className="panel section-panel"><div className="panel-heading"><div><h2>Create a business workspace</h2><p>Each workspace is isolated from other businesses.</p></div>{workspaces.length > 0 && <button className="iconbtn" onClick={() => setShowWorkspaceForm(false)}><X size={17}/></button>}</div><form className="inline-form" onSubmit={createWorkspace}><label>Business name<input required minLength={2} value={businessName} onChange={e => setBusinessName(e.target.value)} placeholder="e.g. Spice Route Kitchen"/></label><label>Business type<select value={businessKind} onChange={e => setBusinessKind(e.target.value as "restaurant" | "cafe")}><option value="restaurant">Restaurant</option><option value="cafe">Café</option></select></label><button className="btn primary" disabled={busy}>{busy ? "Creating…" : "Create workspace"}</button></form></section>}
      {workspace && !showWorkspaceForm && <>
        {active === "Dashboard" && <><div className="stats">{["owner","manager","cashier"].includes(workspace.role) && <div className="stat"><div className="stathead">Today's revenue <CircleDollarSign size={17}/></div><div className="statvalue">{money(revenue)}</div><div className="trend">Calculated from today's orders</div></div>}<div className="stat"><div className="stathead">Today's orders <ShoppingBag size={17}/></div><div className="statvalue">{todayOrders.length}</div><div className="trend">Live database count</div></div><div className="stat"><div className="stathead">Preparing <ChefHat size={17}/></div><div className="statvalue">{preparing}</div><div className="trend">Kitchen queue</div></div><div className="stat"><div className="stathead">Ready to serve <Bell size={17}/></div><div className="statvalue">{ready}</div><div className="trend">Awaiting service</div></div></div><div className="lower-grid"><section className="panel"><div className="panel-heading"><div><h2>Recent orders</h2><p>Latest orders stored in the database</p></div><button className="text-btn" onClick={() => setActive("Orders")}>View all</button></div>{orders.slice(0,6).map(o => <div className="order-row" key={o.id}><div className="order-icon"><ShoppingBag size={16}/></div><div className="order-info"><b>#{o.order_number} · {o.customer_name || "Walk-in"}</b><small>{(o.order_items || []).map(i => i.item_name + " × " + i.quantity).join(", ") || o.channel}</small></div>{workspace.role!=="kitchen" && <b className="order-price">{money(o.total_amount)}</b>}<span className={"status " + o.status}>{labelStatus(o.status)}</span></div>)}{orders.length === 0 && <div className="empty">No orders yet. Create your first order.</div>}</section><section className="panel"><div className="panel-heading"><div><h2>Workspace snapshot</h2><p>Live records</p></div></div>{[["Menu items",menu.length],["Inventory items",inventory.length],["Total orders",orders.length],["Access role",workspace.role]].map(([k,v]) => <div className="summary-row" key={k as string}><span>{k}</span><b>{v}</b></div>)}</section></div></>}
        {active === "Orders" && <section className="panel section-panel"><div className="panel-heading wrap"><div><h2>Orders</h2><p>Create orders and move them through the service workflow.</p></div><div className="order-tools"><div className="searchbox"><Search size={14}/><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search order number"/></div>{["owner","manager","cashier","waiter"].includes(workspace.role) && <button className="btn primary" onClick={() => { setError(""); setShowOrderForm(true); }}><Plus size={14}/> New order</button>}</div></div><div className="table-scroll"><table><thead><tr><th>ORDER</th><th>CUSTOMER</th><th>CHANNEL</th><th>ITEMS</th><th>TOTAL</th><th>STATUS / ACTION</th></tr></thead><tbody>{filteredOrders.map(o => <tr key={o.id}><td><b>#{o.order_number}</b></td><td>{o.customer_name || "Walk-in"}</td><td>{labelStatus(o.channel)}</td><td>{(o.order_items || []).map(i => i.item_name + " × " + i.quantity).join(", ") || "—"}</td><td><b>{money(o.total_amount)}</b></td><td><div className="stock-adjust-buttons"><button className="btn small" onClick={() => printOrderDocument(o,"bill")}><Receipt size={13}/> Bill</button><button className="btn small" onClick={() => printOrderDocument(o,"kitchen")}><ChefHat size={13}/> KOT</button><button className="btn small" onClick={() => void updateOrder(o)}>{o.status === "completed" ? "Completed ✓" : "Advance · " + labelStatus(o.status)}</button></div></td></tr>)}</tbody></table>{filteredOrders.length === 0 && <div className="empty">No orders found.</div>}</div></section>}
        {active === "Kitchen display" && <><div className="section-intro"><div><h2>Kitchen display</h2><p>Advance each ticket as preparation progresses.</p></div></div><div className="kitchen-grid">{orders.filter(o => !["served","completed","cancelled"].includes(o.status)).map(o => <div className="ticket" key={o.id}><div className="ticket-head"><b>#{o.order_number}</b><span className={"status " + o.status}>{labelStatus(o.status)}</span></div><small>{o.customer_name || "Walk-in"} · {new Date(o.created_at).toLocaleTimeString()}</small><div className="ticket-items">{(o.order_items || []).map((i,idx) => <div key={idx}><span>{i.quantity} ×</span>{i.item_name}</div>)}</div><div className="stock-adjust-buttons"><button className="btn full" onClick={() => printOrderDocument(o,"kitchen")}><Receipt size={13}/> Print KOT</button><button className="btn primary full" onClick={() => void updateOrder(o)}>Advance order</button></div></div>)}</div>{orders.filter(o => !["served","completed","cancelled"].includes(o.status)).length === 0 && <div className="empty">Kitchen queue is clear.</div>}</>}
        {active === "Menu" && <><div className="section-intro"><div><h2>Digital menu</h2><p>Changes are saved to your Supabase database.</p></div></div>{["owner","manager"].includes(workspace.role) && <section className="panel"><form className="inline-form" onSubmit={addMenuItem}><label>Item name<input required value={newItemName} onChange={e => setNewItemName(e.target.value)} placeholder="e.g. Paneer Tikka"/></label><label>Category<input required value={newItemCategory} onChange={e => setNewItemCategory(e.target.value)} placeholder="Starters"/></label><label>Price (₹)<input type="number" min="0" step="0.01" required value={newItemPrice} onChange={e => setNewItemPrice(e.target.value)}/></label><label>Description<input value={newItemDescription} onChange={e=>setNewItemDescription(e.target.value)} placeholder="Item description"/></label><label className="check-label"><input type="checkbox" checked={newItemVegetarian} onChange={e=>setNewItemVegetarian(e.target.checked)}/> Vegetarian</label><button className="btn primary" disabled={busy}><Plus size={14}/>{editingMenuId?"Save changes":"Add item"}</button>{editingMenuId&&<button type="button" className="btn" onClick={()=>{setEditingMenuId(null);setNewItemName("");setNewItemDescription("");setNewItemPrice("150");setNewItemCategory("");setNewItemVegetarian(false);}}>Cancel edit</button>}</form></section>}<div className="menu-grid">{menu.map(m => <article className="menu-card" key={m.id}><div className="food-content"><span className="food-category">{m.menu_categories?.name || "Menu"}</span><h3>{m.name}</h3><p>{m.description || "—"}</p><div className="food-bottom"><b>{money(m.price)}</b>{["owner","manager"].includes(workspace.role) && <><button className="btn small" onClick={()=>{setEditingMenuId(m.id);setNewItemName(m.name);setNewItemPrice(String(m.price));setNewItemCategory(m.menu_categories?.name||"General");setNewItemDescription(m.description||"");setNewItemVegetarian(Boolean(m.is_vegetarian));}}>Edit</button><button className="btn small" onClick={()=>void toggleMenuItem(m)}>{m.is_available?"Available · hide":"Unavailable · publish"}</button><button className="iconbtn" aria-label="Delete menu item" onClick={() => void deleteMenuItem(m.id)}><Trash2 size={15}/></button></>}</div></div></article>)}</div>{menu.length === 0 && <div className="empty">No menu items yet. Add your first item above.</div>}</>}
        {active === "Inventory" && <><div className="section-intro"><div><h2>Inventory</h2><p>Track stock and identify items below reorder level.</p></div></div><section className="panel"><form className="inline-form" onSubmit={addStock}><label>Ingredient<input required value={newStockName} onChange={e => setNewStockName(e.target.value)} placeholder="e.g. Coffee beans"/></label><label>Quantity<input type="number" min="0" step="0.1" required value={newStockQty} onChange={e => setNewStockQty(e.target.value)}/></label><label>Unit<input required value={newStockUnit} onChange={e => setNewStockUnit(e.target.value)}/></label><label>Reorder alert at<input required type="number" min="0" step="0.1" value={newStockReorder} onChange={e=>setNewStockReorder(e.target.value)}/></label><button className="btn primary" disabled={busy}><Plus size={14}/> Add stock</button></form></section><section className="panel section-panel"><div className="panel-heading"><div><h2>Recipe & automatic stock usage</h2><p>Set the ingredient quantity used for each menu item. New orders deduct these amounts automatically; cancelled orders restore them.</p></div></div><form className="inline-form" onSubmit={addRecipe}><label>Menu item<select required value={recipeMenuItemId} onChange={e=>setRecipeMenuItemId(e.target.value)}><option value="">Choose menu item</option>{menu.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select></label><label>Ingredient<select required value={recipeInventoryId} onChange={e=>setRecipeInventoryId(e.target.value)}><option value="">Choose stock item</option>{inventory.map(i=><option key={i.id} value={i.id}>{i.name} ({i.unit})</option>)}</select></label><label>Quantity per menu item<input required type="number" min="0.001" step="0.001" value={recipeQuantity} onChange={e=>setRecipeQuantity(e.target.value)}/></label><button className="btn primary" disabled={busy||!menu.length||!inventory.length}>Add ingredient</button></form><div className="table-scroll"><table><thead><tr><th>MENU ITEM</th><th>INGREDIENT</th><th>QUANTITY / SERVING</th><th></th></tr></thead><tbody>{recipes.map(r=><tr key={r.id}><td>{r.menu_items?.name||"Menu item"}</td><td>{r.inventory_items?.name||"Ingredient"}</td><td>{r.quantity_per_item} {r.inventory_items?.unit||""}</td><td><button className="iconbtn" onClick={()=>void deleteRecipe(r.id)}><Trash2 size={14}/></button></td></tr>)}</tbody></table>{!recipes.length&&<div className="empty">No recipes configured. Stock will not auto-deduct until ingredients are linked to menu items.</div>}</div></section><section className="panel section-panel table-scroll"><table><thead><tr><th>ITEM</th><th>QUANTITY</th><th>UNIT</th><th>REORDER AT</th><th>STATUS</th><th>ADJUST</th></tr></thead><tbody>{inventory.map(i => <tr key={i.id}><td>{i.name}</td><td>{i.quantity}</td><td>{i.unit}</td><td>{i.reorder_level}</td><td><span className={"status " + (i.quantity <= i.reorder_level ? "preparing" : "served")}>{i.quantity <= i.reorder_level ? "Low stock" : "Healthy"}</span></td><td><div className="stock-adjust-buttons"><button className="btn small" onClick={()=>void adjustStock(i,1)}>+1</button><button className="btn small" disabled={Number(i.quantity)<1} onClick={()=>void adjustStock(i,-1)}>−1</button></div></td></tr>)}</tbody></table>{inventory.length === 0 && <div className="empty">No inventory records yet.</div>}</section></>}
        {active === "Tables" && <><div className="section-intro"><div><h2>Table management</h2><p>Manage seating by area and see live occupancy from active dine-in orders.</p></div><span className="live-pill">{diningTables.filter(t => t.is_active).length} active tables</span></div><section className="panel"><form className="inline-form" onSubmit={saveDiningTable}><label>Table name / number<input required value={tableLabel} onChange={e => setTableLabel(e.target.value)} placeholder="e.g. Table 01"/></label><label>Seating capacity<input type="number" min="1" max="30" required value={tableCapacity} onChange={e => setTableCapacity(e.target.value)}/></label><label>Area / section<input value={tableArea} onChange={e => setTableArea(e.target.value)} placeholder="Main Hall / Outdoor"/></label><button className="btn primary" disabled={busy}><Plus size={14}/>{editingTableId ? "Save changes" : "Add table"}</button>{editingTableId && <button type="button" className="btn" onClick={() => {setEditingTableId(null);setTableLabel("");setTableCapacity("4");setTableArea("Main Hall");}}>Cancel edit</button>}</form></section><div className="floor-grid">{diningTables.map(t => {const occupiedOrder = orders.find(o => o.table_id === t.id && !["served","completed","cancelled"].includes(o.status)); return <article className={"table-card " + (occupiedOrder ? "occupied" : "") + (!t.is_active ? " inactive" : "")} key={t.id}><div className="table-card-top"><b>{t.label}</b><span className={"status " + (occupiedOrder ? "preparing" : t.is_active ? "served" : "")}>{!t.is_active ? "Inactive" : occupiedOrder ? "Occupied" : "Available"}</span></div><small>{t.capacity} seats · {t.area || "General"}</small>{occupiedOrder && <small>Order #{occupiedOrder.order_number} · {money(occupiedOrder.total_amount)}</small>}<div className="table-card-actions"><button className="btn small" onClick={() => editDiningTable(t)}>Edit</button><button className="btn small" onClick={() => void toggleDiningTable(t)}>{t.is_active ? "Disable" : "Enable"}</button></div>{t.is_active && <div className="table-qr-wrap"><a className="text-btn" href={"/menu/"+workspace!.slug+"?branch="+(branches.find(b=>b.id===branchId)?.slug||"")+"&table="+t.id} target="_blank" rel="noreferrer">Open table QR menu</a><img className="table-qr" alt={"QR ordering for "+t.label} src={"https://api.qrserver.com/v1/create-qr-code/?size=100x100&data="+encodeURIComponent(typeof window!=="undefined"?window.location.origin+"/menu/"+workspace!.slug+"?branch="+(branches.find(b=>b.id===branchId)?.slug||"")+"&table="+t.id:"")}/></div>}</article>;})}</div>{diningTables.length === 0 && <div className="empty">No tables configured. Add your first dining table above.</div>}<div className="legend"><span><i/> Available</span><span><i className="occupied-dot"/> Occupied</span></div></>}
        {active === "Reservations" && <><div className="section-intro"><div><h2>Reservations</h2><p>Review booking requests, confirm guests and track arrival through completion.</p></div><span className="live-pill">{reservations.filter(r => r.status === "pending" || r.status === "confirmed").length} upcoming / awaiting</span></div><section className="panel"><form className="inline-form reservation-form" onSubmit={createReservation}><label>Guest name<input required value={reservationName} onChange={e => setReservationName(e.target.value)} placeholder="Customer name"/></label><label>Phone number<input required type="tel" value={reservationPhone} onChange={e => setReservationPhone(e.target.value)} placeholder="+91 98765 43210"/></label><label>Guests<input required type="number" min="1" max="50" value={reservationParty} onChange={e => setReservationParty(e.target.value)}/></label><label>Date<input required type="date" min={new Date().toLocaleDateString("en-CA")} value={reservationDate} onChange={e => setReservationDate(e.target.value)}/></label><label>Time<input required type="time" value={reservationTime} onChange={e => setReservationTime(e.target.value)}/></label><label>Duration<select value={reservationDuration} onChange={e => setReservationDuration(e.target.value)}><option value="60">1 hour</option><option value="90">1.5 hours</option><option value="120">2 hours</option><option value="180">3 hours</option></select></label><label>Assign table (optional)<select value={reservationTable} onChange={e => setReservationTable(e.target.value)}><option value="">Assign later</option>{diningTables.filter(t => t.is_active && t.capacity >= Number(reservationParty)).map(t => <option key={t.id} value={t.id}>{t.label} · {t.capacity} seats · {t.area || "General"}</option>)}</select></label><label>Notes<input value={reservationNotes} onChange={e => setReservationNotes(e.target.value)} placeholder="Occasion, preferences…"/></label><button className="btn primary" disabled={busy}><Plus size={14}/> Create reservation</button></form></section><section className="panel section-panel"><div className="panel-heading"><div><h2>Customer notifications</h2><p>Reservation requests and status changes are safely queued. Email and WhatsApp delivery will activate after provider credentials are configured in Integrations.</p></div><a className="btn small" href="/integrations">Configure channels</a></div><div className="settings-list"><div><small>EVENTS CAPTURED</small><b>Booking requested · Confirmed · Cancelled · Seated · Completed</b></div><div><small>DELIVERY STATUS</small><b>Queued · No messages sent yet</b></div></div></section><section className="panel section-panel reservation-schedule"><div className="panel-heading wrap"><div><h2>Booking schedule</h2><p>Filter reservations by service date.</p></div><input type="date" value={reservationFilterDate} onChange={e => setReservationFilterDate(e.target.value)}/></div><div className="table-scroll"><table><thead><tr><th>TIME</th><th>GUEST</th><th>PHONE</th><th>PARTY</th><th>TABLE</th><th>STATUS</th><th>ACTION</th></tr></thead><tbody>{reservations.filter(r => new Date(r.reservation_at).toLocaleDateString("en-CA") === reservationFilterDate).map(r => <tr key={r.id}><td><b>{new Date(r.reservation_at).toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"})}</b><br/><small>{r.duration_minutes} min</small></td><td>{r.customer_name}</td><td>{r.customer_phone}</td><td>{r.party_size}</td><td>{diningTables.find(t => t.id === r.table_id)?.label || "Unassigned"}</td><td><span className={"status " + (r.status === "pending" ? "preparing" : r.status === "cancelled" ? "" : "served")}>{labelStatus(r.status)}</span></td><td><select aria-label={"Update reservation for " + r.customer_name} value={r.status} disabled={busy || ["completed","cancelled"].includes(r.status)} onChange={e => void updateReservationStatus(r,e.target.value)}><option value={r.status}>{labelStatus(r.status)}</option>{(r.status==="pending"?["confirmed","cancelled"]:r.status==="confirmed"?["seated","cancelled"]:r.status==="seated"?["completed"]:[]).map(next=><option key={next} value={next}>{labelStatus(next)}</option>)}</select></td></tr>)}</tbody></table>{reservations.filter(r => new Date(r.reservation_at).toLocaleDateString("en-CA") === reservationFilterDate).length === 0 && <div className="empty">No reservations for this date.</div>}</div></section></>}
        {active === "Customers" && <>
          <div className="section-intro"><div><h2>Customer management</h2><p>Customer profiles are shared across orders and reservations for this workspace.</p></div><span className="live-pill">{customers.length} customer profiles</span></div>
          <div className="stats compact customer-stats">
            <div className="stat"><div className="stathead">Total customers</div><div className="statvalue">{customers.length}</div><div className="trend">Unique phone numbers</div></div>
            <div className="stat"><div className="stathead">Repeat customers</div><div className="statvalue">{customers.filter(c => Number(c.order_count) > 1).length}</div><div className="trend">More than one order</div></div>
            <div className="stat"><div className="stathead">Customer revenue</div><div className="statvalue">{money(customers.reduce((sum,c) => sum + Number(c.total_spent || 0),0))}</div><div className="trend">Excludes cancelled orders</div></div>
            <div className="stat"><div className="stathead">Reservations</div><div className="statvalue">{customers.reduce((sum,c) => sum + Number(c.reservation_count || 0),0)}</div><div className="trend">Linked guest bookings</div></div>
          </div>
          <section className="panel section-panel">
            <div className="panel-heading"><div><h2>Add customer</h2><p>Use a unique phone number to avoid duplicate profiles.</p></div></div>
            <form className="inline-form customer-form" onSubmit={createCustomer}>
              <label>Customer name<input required value={customerName} onChange={e => setCustomerName(e.target.value)} placeholder="Full name"/></label>
              <label>Phone number<input required type="tel" value={customerPhone} onChange={e => setCustomerPhone(e.target.value)} placeholder="+91 98765 43210"/></label>
              <label>Email (optional)<input type="email" value={customerEmail} onChange={e => setCustomerEmail(e.target.value)} placeholder="name@example.com"/></label>
              <label>Notes (optional)<input value={customerNotes} onChange={e => setCustomerNotes(e.target.value)} placeholder="Preferences, allergies…"/></label>
              <button className="btn primary" disabled={busy}><Plus size={14}/>{editingCustomerId ? "Save changes" : "Add / update customer"}</button>
              {editingCustomerId && <button type="button" className="btn" onClick={() => { setEditingCustomerId(null); setCustomerName(""); setCustomerPhone(""); setCustomerEmail(""); setCustomerNotes(""); }}>Cancel edit</button>}
            </form>
          </section>
          <section className="panel section-panel customer-list">
            <div className="panel-heading wrap"><div><h2>Customer directory</h2><p>Orders and bookings automatically attach using the guest phone number.</p></div><div className="customer-filters"><select value={customerSegment} onChange={e => setCustomerSegment(e.target.value as "all" | "repeat" | "new")}><option value="all">All customers</option><option value="repeat">Repeat customers</option><option value="new">New customers</option></select><div className="searchbox"><Search size={14}/><input value={customerSearch} onChange={e => setCustomerSearch(e.target.value)} placeholder="Search name, phone or email"/></div></div></div>
            <div className="table-scroll"><table><thead><tr><th>CUSTOMER</th><th>PHONE</th><th>EMAIL</th><th>ORDERS</th><th>TOTAL SPENT</th><th>RESERVATIONS</th><th>LAST ACTIVITY</th><th>PROFILE</th></tr></thead><tbody>
              {filteredCustomers.map(c => <tr key={c.id}><td><button className="customer-name-btn" onClick={() => setSelectedCustomerId(c.id)}>{c.full_name}</button>{c.notes && <small className="customer-note">{c.notes}</small>}</td><td>{c.phone}</td><td>{c.email || "—"}</td><td>{c.order_count}</td><td><b>{money(Number(c.total_spent || 0))}</b></td><td>{c.reservation_count}</td><td>{[c.last_order_at,c.last_reservation_at].filter(Boolean).sort().reverse()[0] ? new Date([c.last_order_at,c.last_reservation_at].filter(Boolean).sort().reverse()[0] as string).toLocaleDateString() : "—"}</td><td><button className="btn small" onClick={() => setSelectedCustomerId(c.id)}>View profile</button></td></tr>)}
            </tbody></table>{filteredCustomers.length === 0 && <div className="empty">{customers.length ? "No customers match your filters." : "No customer profiles yet. Add a customer or capture a phone number on an order or reservation."}</div>}</div>
          </section>
          {selectedCustomer && <section className="panel section-panel customer-profile">
            <div className="panel-heading wrap"><div><div className="eyebrow">CUSTOMER PROFILE</div><h2>{selectedCustomer.full_name}</h2><p>{selectedCustomer.phone} · {selectedCustomer.email || "No email saved"}</p></div><div className="customer-profile-actions"><button className="btn" onClick={() => { setEditingCustomerId(selectedCustomer.id); setCustomerName(selectedCustomer.full_name); setCustomerPhone(selectedCustomer.phone); setCustomerEmail(selectedCustomer.email || ""); setCustomerNotes(selectedCustomer.notes || ""); }}>Edit profile</button><button className="iconbtn" onClick={() => setSelectedCustomerId(null)} aria-label="Close customer profile"><X size={16}/></button></div></div>
            <div className="stats compact customer-detail-stats">
              <div className="stat"><div className="stathead">Orders</div><div className="statvalue">{selectedCustomer.order_count}</div></div>
              <div className="stat"><div className="stathead">Total spent</div><div className="statvalue">{money(Number(selectedCustomer.total_spent || 0))}</div></div>
              <div className="stat"><div className="stathead">Reservations</div><div className="statvalue">{selectedCustomer.reservation_count}</div></div>
              <div className="stat"><div className="stathead">Customer since</div><div className="statvalue customer-since">{new Date(selectedCustomer.created_at).toLocaleDateString()}</div></div>
            </div>
            {selectedCustomer.notes && <p className="customer-profile-notes"><b>Notes:</b> {selectedCustomer.notes}</p>}
            <div className="customer-history-grid">
              <div><h3>Order history</h3>{selectedCustomerOrders.map(o => <div className="customer-history-row" key={o.id}><div><b>Order #{o.order_number}</b><small>{new Date(o.created_at).toLocaleString()} · {labelStatus(o.status)}</small></div><b>{money(o.total_amount)}</b></div>)}{selectedCustomerOrders.length === 0 && <div className="empty">No linked orders in the latest 100 loaded orders.</div>}</div>
              <div><h3>Reservation history</h3>{selectedCustomerReservations.map(r => <div className="customer-history-row" key={r.id}><div><b>{new Date(r.reservation_at).toLocaleString()}</b><small>{r.party_size} guests · {labelStatus(r.status)}</small></div><span>{r.duration_minutes} min</span></div>)}{selectedCustomerReservations.length === 0 && <div className="empty">No reservations found.</div>}</div>
            </div>
          </section>}
        </>}
        {active === "Reports" && (featureAccess.reports === false ? <div className="empty">Reports are not included in this workspace plan. Contact CURAKART to change your plan.</div> : reportLoading ? <div className="empty">Loading secure report aggregates…</div> : reportData ? <>
          <section className="panel section-panel"><div className="panel-heading"><div><h2>Business performance</h2><p>Current branch · current calendar month · aggregated securely by the database.</p></div></div><div className="stats compact"><div className="stat"><div className="stathead">Sales · non-cancelled orders</div><div className="statvalue">{money(reportRevenue)}</div></div><div className="stat"><div className="stathead">Orders in report</div><div className="statvalue">{reportOrderCount}</div></div><div className="stat"><div className="stathead">Average order value</div><div className="statvalue">{money(reportAverage)}</div></div><div className="stat"><div className="stathead">Net sales less expenses</div><div className="statvalue">{money(reportRevenue-reportExpenses)}</div></div></div></section>
          <div className="lower-grid"><section className="panel"><h2>Payment method breakdown</h2>{Object.entries(paymentMethodTotals).sort((a,b)=>b[1]-a[1]).map(([method,amount])=><div className="customer-history-row" key={method}><b>{labelStatus(method)}</b><strong>{money(amount)}</strong></div>)}{!Object.keys(paymentMethodTotals).length&&<div className="empty">No payments recorded in the loaded records.</div>}</section>
          <section className="panel"><h2>Expense categories</h2>{Object.entries(expenseCategoryTotals).sort((a,b)=>b[1]-a[1]).map(([category,amount])=><div className="customer-history-row" key={category}><b>{category}</b><strong>{money(amount)}</strong></div>)}{!Object.keys(expenseCategoryTotals).length&&<div className="empty">No expenses recorded for this branch.</div>}</section></div>
          <section className="panel section-panel"><h2>Top-selling items · current month</h2><div className="table-scroll"><table><thead><tr><th>MENU ITEM</th><th>QUANTITY SOLD</th></tr></thead><tbody>{topSellingItems.map(([name,quantity])=><tr key={name}><td>{name}</td><td><b>{quantity}</b></td></tr>)}</tbody></table>{!topSellingItems.length&&<div className="empty">No order items available.</div>}</div></section>
        </> : <div className="empty">No report data is available for this branch and period.</div>)}
        {active === "Billing" && <>
          <section className="stats compact"><div className="stat"><div className="stathead">Payments recorded</div><div className="statvalue">{money(totalPayments)}</div></div><div className="stat"><div className="stathead">Outstanding · loaded orders</div><div className="statvalue">{money(outstanding)}</div></div><div className="stat"><div className="stathead">Payment entries</div><div className="statvalue">{payments.length}</div></div></section>
          <section className="panel section-panel"><h2>Record payment</h2><p>Record full or partial cash, UPI, card or other collections.</p><form className="inline-form" onSubmit={recordPayment}><label>Order<select required value={paymentOrderId} onChange={e=>{setPaymentOrderId(e.target.value);const o=orders.find(x=>x.id===e.target.value);setPaymentAmount(o?String(Math.max(0,Number(o.total_amount)-(paidByOrder[o.id]||0))):"");}}><option value="">Select an order</option>{orders.filter(o=>o.status!=="cancelled"&&Number(o.total_amount)>(paidByOrder[o.id]||0)).map(o=><option key={o.id} value={o.id}>#{o.order_number} · Due {money(Number(o.total_amount)-(paidByOrder[o.id]||0))}</option>)}</select></label><label>Amount<input type="number" min="0.01" step="0.01" required value={paymentAmount} onChange={e=>setPaymentAmount(e.target.value)}/></label><label>Method<select value={paymentMethod} onChange={e=>setPaymentMethod(e.target.value)}><option value="cash">Cash</option><option value="upi">UPI</option><option value="card">Card</option><option value="other">Other</option></select></label><label>Reference<input value={paymentReference} onChange={e=>setPaymentReference(e.target.value)} placeholder="Transaction ID"/></label><button className="btn primary" disabled={busy}>Save payment</button></form></section>
          <section className="panel section-panel table-scroll"><h2>Payment ledger</h2><table><thead><tr><th>DATE</th><th>ORDER</th><th>METHOD</th><th>REFERENCE</th><th>AMOUNT</th><th>STATUS</th></tr></thead><tbody>{payments.map(p=><tr key={p.id}><td>{new Date(p.created_at).toLocaleString()}</td><td>#{orders.find(o=>o.id===p.order_id)?.order_number||"—"}</td><td>{labelStatus(p.method)}</td><td>{p.reference||"—"}</td><td>{money(p.amount)}</td><td>{labelStatus(p.status)}</td></tr>)}</tbody></table>{!payments.length&&<div className="empty">No payments recorded.</div>}</section>
        </>}
        {active === "Expenses" && <><section className="stats compact"><div className="stat"><div className="stathead">Branch expenses</div><div className="statvalue">{money(totalExpenses)}</div></div><div className="stat"><div className="stathead">Expense entries</div><div className="statvalue">{expenses.length}</div></div></section><section className="panel section-panel"><h2>Record expense</h2><form className="inline-form" onSubmit={addExpense}><label>Category<select value={expenseCategory} onChange={e=>setExpenseCategory(e.target.value)}>{["Food supplies","Staff salary","Rent","Utilities","Maintenance","Marketing","Packaging","Transport","Other"].map(x=><option key={x}>{x}</option>)}</select></label><label>Description<input required value={expenseDescription} onChange={e=>setExpenseDescription(e.target.value)}/></label><label>Amount<input required type="number" min="0.01" step="0.01" value={expenseAmount} onChange={e=>setExpenseAmount(e.target.value)}/></label><label>Method<select value={expenseMethod} onChange={e=>setExpenseMethod(e.target.value)}><option value="cash">Cash</option><option value="upi">UPI</option><option value="card">Card</option><option value="bank_transfer">Bank transfer</option><option value="other">Other</option></select></label><label>Date<input type="date" value={expenseDate} onChange={e=>setExpenseDate(e.target.value)}/></label><button className="btn primary" disabled={busy}>Add expense</button></form></section><section className="panel section-panel table-scroll"><h2>Expense ledger</h2><table><thead><tr><th>DATE</th><th>CATEGORY</th><th>DESCRIPTION</th><th>METHOD</th><th>AMOUNT</th><th></th></tr></thead><tbody>{expenses.map(x=><tr key={x.id}><td>{new Date(x.expense_date+"T00:00:00").toLocaleDateString()}</td><td>{x.category}</td><td>{x.description}</td><td>{labelStatus(x.payment_method)}</td><td>{money(x.amount)}</td><td><button className="iconbtn" onClick={async()=>{if(!workspace)return;const {error:e}=await supabase.from("expenses").delete().eq("id",x.id).eq("tenant_id",workspace.id);if(e)setError(e.message);else await loadWorkspaceData(workspace,branchId);}}><Trash2 size={14}/></button></td></tr>)}</tbody></table>{!expenses.length&&<div className="empty">No expenses recorded.</div>}</section></>}
        {active === "Staff" && <section className="panel section-panel"><div className="panel-heading wrap"><div><h2>Team access</h2><p>Members must register first. Add their Supabase account UUID, then assign a workspace role.</p></div><select value={teamRoleFilter} onChange={e=>setTeamRoleFilter(e.target.value)}><option value="all">All roles</option>{["manager","cashier","waiter","kitchen"].map(x=><option key={x}>{x}</option>)}</select></div><form className="inline-form" onSubmit={addTeamMember}><label>Registered user UUID<input required value={teamNewUserId} onChange={e=>setTeamNewUserId(e.target.value)} placeholder="Supabase Auth user ID"/></label><label>Role<select value={teamNewRole} onChange={e=>setTeamNewRole(e.target.value)}>{["manager","cashier","waiter","kitchen"].map(x=><option key={x}>{x}</option>)}</select></label><button className="btn primary" disabled={busy||workspace.role!=="owner"}>Add team member</button></form><div className="table-scroll"><table><thead><tr><th>USER ID</th><th>ROLE</th><th>ACCESS</th><th>JOINED</th></tr></thead><tbody>{filteredTeam.map(m=><tr key={m.id}><td><code>{m.user_id.slice(0,8)}…{m.user_id.slice(-4)}</code>{m.user_id===session.user.id&&<small> You</small>}</td><td><select value={m.role} disabled={workspace.role!=="owner"||m.user_id===session.user.id} onChange={e=>void updateTeamMember(m,{role:e.target.value})}>{["manager","cashier","waiter","kitchen"].map(x=><option key={x}>{x}</option>)}</select></td><td><button className="btn small" disabled={workspace.role!=="owner"||m.user_id===session.user.id} onClick={()=>void updateTeamMember(m,{is_active:!m.is_active})}>{m.is_active?"Active · deactivate":"Inactive · activate"}</button></td><td>{new Date(m.created_at).toLocaleDateString()}</td></tr>)}</tbody></table></div></section>}
        {active === "Branches" && <><section className="panel section-panel"><h2>Add branch</h2><form className="inline-form" onSubmit={addBranch}><label>Branch name<input required value={branchNewName} onChange={e=>setBranchNewName(e.target.value)}/></label><label>City<input value={branchNewCity} onChange={e=>setBranchNewCity(e.target.value)}/></label><button className="btn primary" disabled={busy||!["owner","manager"].includes(workspace.role)}>Create branch</button></form></section><section className="panel section-panel"><h2>Branch directory</h2><div className="branch-grid">{branches.map(b=><article className="branch-card" key={b.id}><b>{b.name}</b><small>{b.city||"City not set"} · {b.slug}</small><span className={"status "+(b.is_active?"served":"preparing")}>{b.is_active?"Active":"Inactive"}</span><button className="btn small" onClick={()=>void loadWorkspaceData(workspace!,b.id)}>Open branch</button><a className="btn small" href={"/menu/"+workspace!.slug+"?branch="+b.slug} target="_blank" rel="noreferrer">Public QR menu</a><a className="btn small" href={"/book/"+workspace!.slug+"?branch="+b.slug} target="_blank" rel="noreferrer">Public booking page</a><img className="branch-qr" alt={"QR menu for "+b.name} src={"https://api.qrserver.com/v1/create-qr-code/?size=128x128&data="+encodeURIComponent(typeof window!=="undefined"?window.location.origin+"/menu/"+workspace!.slug+"?branch="+b.slug:"")} /></article>)}</div></section><section className="panel section-panel"><div className="panel-heading"><div><h2>Reservation opening hours</h2><p>Set weekly booking hours for {branchName}. Closed days will not show customer time slots.</p></div></div><form onSubmit={saveReservationHours}><div className="table-scroll"><table><thead><tr><th>DAY</th><th>STATUS</th><th>OPENS</th><th>CLOSES</th><th>SLOT INTERVAL</th></tr></thead><tbody>{["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"].map((day,i)=>{const h=reservationHours.find(x=>x.day_of_week===i);return <tr key={day}><td><b>{day}</b></td><td><select value={h?.is_closed?"closed":"open"} disabled={!["owner","manager"].includes(workspace.role)} onChange={e=>updateReservationHour(i,{is_closed:e.target.value==="closed"})}><option value="open">Open</option><option value="closed">Closed</option></select></td><td><input type="time" value={h?.opens_at?.slice(0,5)||"10:00"} disabled={!h||h.is_closed||!["owner","manager"].includes(workspace.role)} onChange={e=>updateReservationHour(i,{opens_at:e.target.value})}/></td><td><input type="time" value={h?.closes_at?.slice(0,5)||"22:00"} disabled={!h||h.is_closed||!["owner","manager"].includes(workspace.role)} onChange={e=>updateReservationHour(i,{closes_at:e.target.value})}/></td><td><select value={h?.slot_interval_minutes||30} disabled={!h||h.is_closed||!["owner","manager"].includes(workspace.role)} onChange={e=>updateReservationHour(i,{slot_interval_minutes:Number(e.target.value)})}><option value="15">15 minutes</option><option value="30">30 minutes</option><option value="60">60 minutes</option></select></td></tr>})}</tbody></table></div><button className="btn primary" style={{marginTop:14}} disabled={busy||!["owner","manager"].includes(workspace.role)}>Save weekly hours</button></form></section></>}
        {active === "Settings" && <section className="panel section-panel"><h2>Workspace settings</h2><form className="inline-form" onSubmit={saveWorkspaceSettings}><label>Business name<input required minLength={2} value={settingsName} onChange={e=>setSettingsName(e.target.value)} disabled={!["owner","manager"].includes(workspace.role)}/></label><label>Business phone<input value={settingsPhone} onChange={e=>setSettingsPhone(e.target.value)} placeholder="Contact number" disabled={!["owner","manager"].includes(workspace.role)}/></label><label>Business email<input type="email" value={settingsEmail} onChange={e=>setSettingsEmail(e.target.value)} placeholder="contact@restaurant.com" disabled={!["owner","manager"].includes(workspace.role)}/></label><button className="btn primary" disabled={busy||!["owner","manager"].includes(workspace.role)}>Save settings</button></form><div className="settings-list"><div><small>INTEGRATIONS</small><b><a href="/integrations" style={{color:"var(--green)"}}>Payment · Email · WhatsApp setup →</a></b></div><div><small>BUSINESS TYPE</small><b>{workspace.business_kind}</b></div><div><small>ACTIVE BRANCH</small><b>{branchName}</b></div><div><small>YOUR ROLE</small><b>{workspace.role}</b></div><div><small>DATABASE</small><b className="green">Connected · Supabase</b></div></div></section>}
      </>}
      <footer>RestaurantOS · A CURAKART product · Live tenant-scoped workspace</footer></div></main>
  </div>;
}
