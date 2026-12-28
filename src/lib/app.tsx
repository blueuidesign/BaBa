import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { useSearchParams } from 'react-router-dom';
import { readViewAs, supabase, VIEW_AS_KEY } from './supabase';
import { NET_FAIL_EVENT, pingServer, readQueue, subscribeQueue, type QueuedCall } from './queue';
import { vnToday } from './format';
import { readAsk, startVisit, writeAsk } from './outletAsk';

/** Bếp của cơ sở đang chọn: chính nó nếu là bếp, không thì bếp cấp hàng cho nó. */
export const kitchenOf = (o?: { id: string; model: string; kitchen_id?: string | null } | null) => (!o ? null : o.model === 'KITCHEN' ? o.id : o.kitchen_id || null);
export type Outlet = { id: string; name: string; model: string; settings: any; price_list_id: string | null; org_id: string; /** bếp cấp hàng (0117) */ kitchen_id?: string | null };
export type OutletAccess = Outlet & { role: 'owner' | 'staff' | 'admin' };
export type Product = {
  id: string; code: string; name: string; short_name: string; line: string; color: string | null;
  /** Dòng nguyên liệu in dưới tên món, chép đúng menu chốt (0116). Null với món cũ */
  recipe_label?: string | null;
  image_url: string | null; has_caffeine: boolean; yield_per_jar: number; sort_order: number; kind: string;
  status: string; price: number; recipe: { ingredient_id: string; qty: number }[];
  /** Món tự chọn (Buffet): giá và nguyên liệu theo từng dòng đơn */
  is_custom?: boolean;
  /** 0185: báo cáo theo món cộng món này vào món được trỏ tới (vd Mầm Sáng Trí Tuệ → Mầm Lành Trí Tuệ); đơn cũ giữ mã gốc */
  merged_into?: string | null;
};
export type Ingredient = {
  id: string; code: string; name: string; grp: string; unit: string; purchase_unit: string;
  purchase_factor: number; kind: string; shelf_days: number | null; storage_note: string | null; sort_order: number;
  /** Gam của một quả (hoa quả nhập theo quả); null = không nhập theo quả */
  piece_g?: number | null;
  /** Nhóm hạt trong Buffet (0066): premium = cao cấp, regular = phổ thông; null = không có trong Buffet */
  buffet_tier?: 'premium' | 'regular' | null;
  /** Mặt hàng đã nấu của nguyên liệu gốc nào (0096); null = không phải đồ đã nấu */
  cooked_of?: string | null;
  /** 0136: mặt hàng đã ngâm của loại khô nào; cấp đông của mặt hàng đã nấu nào; loại khô cần ngâm */
  soaked_of?: string | null;
  frozen_of?: string | null; /** 0207: mặt hàng này là ly chia sẵn của món nào */ cup_of?: string | null; cup_state?: 'fresh' | 'frozen' | null;
  needs_soak?: boolean;
  /** Hàng bếp nấu (0102); tỷ lệ sẵn dùng/gốc (0122, 0174); các dạng có thể có và tên dạng sẵn dùng (0181, 0194) */
  cooked_at_kitchen?: boolean; cook_ratio?: number | null; weigh_states?: string[] | null; ready_label?: string | null;
};
export type BatchRecipe = { id: string; code: string; name: string; output_ingredient_id: string; output_qty: number; note: string | null; items: { ingredient_id: string; qty: number }[] };
export type PackagingRule = { ingredient_id: string; qty_per_unit: number; consume_at: string; product_kind: string };

type Catalog = {
  products: Product[]; // chỉ món cơ sở đang bật, đã sắp xếp
  allProducts: Product[];
  ingredients: Ingredient[];
  ingredientById: Record<string, Ingredient>;
  batchRecipes: BatchRecipe[];
  packaging: PackagingRule[];
};

type Ctx = {
  session: Session | null;
  loading: boolean;
  profile: { id: string; email: string; full_name: string | null } | null;
  isAdmin: boolean;
  /** 0139: đang xem như người khác (chỉ xem); realId là tài khoản thật đang đăng nhập */
  viewAs: { id: string; name: string } | null;
  canViewAs: boolean;
  outlets: OutletAccess[];
  outlet: OutletAccess | null;
  canManage: boolean;
  catalog: Catalog | null;
  reloadCatalog: () => void;
  selectOutlet: (id: string) => void;
  /** "Cả chuỗi" ở thanh chọn cơ sở (thiết kế BK19): Trang chủ và tab Báo cáo hiện mọi cơ sở người xem quản lý */
  chain: boolean;
  selectChain: () => void;
  /** Phạm vi xem của báo cáo (Tùng 09/12 16:26): mã chi nhánh, mã bếp (cả cụm), hoặc null là cả chuỗi */
  scopeId: string | null;
  /** Các cơ sở người xem quản lý nằm trong phạm vi đang chọn */
  scopeOutlets: OutletAccess[];
  /** Mã các cơ sở mà màn đang xem được hiện: scopeOutlets; nhân viên thì chỉ cơ sở đang chọn */
  viewIds: string[];
  /** Đang xem một cơ sở khác qua OutletOverride (cơ sở đang chọn vẫn giữ nguyên) */
  viewing?: boolean;
  reloadOutlets: () => Promise<void>;
  queue: QueuedCall[];
  online: boolean;
  /** Kiểm tra lại kết nối tới máy chủ (nút Thử lại trên màn Mất mạng). */
  recheckOnline: () => Promise<boolean>;
  dataVersion: number;
  bump: () => void; // báo cho các màn tải lại số liệu
};

const AppCtx = createContext<Ctx>(null as any);
export const useApp = () => useContext(AppCtx);

export const LINES: { id: string; name: string }[] = [
  { id: 'xanh', name: 'Mầm Xanh' },
  { id: 'sang', name: 'Mầm Sáng' },
  { id: 'lanh', name: 'Mầm Lành' },
  { id: 'tre', name: 'Mầm Trẻ' }
];

export const GROUPS: { id: string; name: string }[] = [
  { id: 'main', name: 'Nguyên liệu chính' },
  { id: 'additive', name: 'Phụ gia' },
  { id: 'made', name: 'Bán thành phẩm' },
  { id: 'packaging', name: 'Bao bì' }
];

export const MODELS: Record<string, string> = {
  M1_cart: 'Xe lưu động',
  M2_street: 'Takeaway vỉa hè',
  M2_shop: 'Có mặt bằng',
  M3_seat: 'Quán ngồi',
  M3_experience: 'Quán có không gian',
  GARDEN: "BaBa's Garden",
  KITCHEN: 'Bếp chính'
};

const OUTLET_KEY = 'kho-baba-outlet';
const CHAIN_KEY = 'kho-baba-chain';

const manages = (o: OutletAccess, isAdmin: boolean) => o.role === 'owner' || o.role === 'admin' || isAdmin;
/**
 * Cơ sở trong phạm vi xem (Tùng 09/12 16:26, 16:38): chọn chi nhánh thì chỉ chi nhánh đó; chọn bếp thì bếp và các chi nhánh của bếp
 * (outlets.kitchen_id); chọn Cả chuỗi thì mọi cơ sở mình quản lý. Cùng cách tính với _scope_ids ở database (0124).
 */
const viewIdsOf = (so: OutletAccess[], o: OutletAccess | null) => (so.length ? so.map((x) => x.id) : o ? [o.id] : []);

/** Tên phạm vi đang xem, để in ở tiêu đề màn báo cáo */
export const scopeName = (o: { name: string; model: string } | null, chain: boolean) => (chain ? 'Cả chuỗi' : !o ? '' : o.model === 'KITCHEN' ? `Cụm ${o.name}` : o.name);

export function outletsInScope(outlets: OutletAccess[], scope: OutletAccess | null, chain: boolean, isAdmin: boolean): OutletAccess[] {
  const mine = outlets.filter((o) => manages(o, isAdmin));
  if (chain) return mine;
  if (!scope) return [];
  if (scope.model === 'KITCHEN') return mine.filter((o) => o.id === scope.id || o.kitchen_id === scope.id);
  return mine.filter((o) => o.id === scope.id);
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<Ctx['profile']>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [viewAs, setViewAs] = useState<Ctx['viewAs']>(null);
  const [canViewAs, setCanViewAs] = useState(false);
  const [outlets, setOutlets] = useState<OutletAccess[]>([]);
  const [outletId, setOutletId] = useState<string | null>(() => localStorage.getItem(OUTLET_KEY));
  const [chain, setChain] = useState<boolean>(() => localStorage.getItem(CHAIN_KEY) === '1');
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [catVer, setCatVer] = useState(0);
  const [queue, setQueue] = useState<QueuedCall[]>(readQueue());
  const [online, setOnline] = useState(navigator.onLine);
  const [dataVersion, setDataVersion] = useState(0);

  useEffect(() => {
    const un = subscribeQueue(setQueue);
    return () => {
      un();
    };
  }, []);
  // App chỉ dùng khi có mạng (Tùng 18/11). navigator.onLine hay báo "có mạng" dù không ra được internet,
  // nên khi nghi mất mạng thì gọi thử máy chủ để chắc chắn.
  const recheckOnline = useCallback(async () => {
    const ok = await pingServer();
    setOnline(ok);
    return ok;
  }, []);
  useEffect(() => {
    const on = () => void recheckOnline();
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    window.addEventListener(NET_FAIL_EVENT, on);
    void recheckOnline();
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
      window.removeEventListener(NET_FAIL_EVENT, on);
    };
  }, [recheckOnline]);
  // Đang mất mạng: 5 giây thử lại một lần, có mạng là tự mở lại app
  useEffect(() => {
    if (online) return;
    const t = setInterval(() => void recheckOnline(), 5000);
    // Có mạng lại: màn đang mở tải lại số liệu, vì lần tải lúc rớt mạng có thể đã hỏng
    return () => { clearInterval(t); setDataVersion((v) => v + 1); };
  }, [online, recheckOnline]);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      if (!data.session) setLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((e, s) => {
      // Làm mới token (khi mở lại màn hình) với cùng người dùng: giữ nguyên session cũ để
      // không tải lại cơ sở và danh mục, tránh mất số đang nhập dở.
      if (e === 'TOKEN_REFRESHED' || (e === 'SIGNED_IN' && s)) {
        setSession((old) => (old && s && old.user.id === s.user.id ? old : s));
        return;
      }
      setSession(s);
      if (!s) {
        setProfile(null);
        setOutlets([]);
        setCatalog(null);
        setLoading(false);
      }
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  const reloadOutlets = useCallback(async () => {
    if (!session) return;
    const uid = session.user.id;
    let [{ data: prof }, { data: om }, { data: mem }] = await Promise.all([
      supabase.from('profiles').select('id,email,full_name').eq('id', uid).maybeSingle(),
      supabase.from('org_memberships').select('role,status').eq('user_id', uid).eq('status', 'active'),
      supabase.from('memberships').select('role,outlet_id').eq('user_id', uid).eq('status', 'active')
    ]) as any[];
    let admin = (om || []).some((r: any) => r.role === 'admin');
    const { data: can } = await supabase.rpc('fn_can_view_as');
    setCanViewAs(!!can);
    // 0139 (Tùng 10/12 11:05): xem như người khác. Dựng app theo hồ sơ, vai trò, cơ sở của người đó; dữ liệu vẫn đọc bằng quyền admin.
    const va = can ? readViewAs() : null;
    let onlyOutlets: Set<string> | null = null;
    if (va) {
      const { data: ctx, error } = await supabase.rpc('fn_view_as_context', { p_user: va.id });
      if (error || !ctx) { sessionStorage.removeItem(VIEW_AS_KEY); setViewAs(null); }
      else {
        prof = ctx.profile; mem = ctx.memberships; admin = !!ctx.admin;
        if (!admin) onlyOutlets = new Set((ctx.memberships || []).map((m: any) => m.outlet_id));
        setViewAs(va);
      }
    } else { if (readViewAs()) sessionStorage.removeItem(VIEW_AS_KEY); setViewAs(null); }
    setProfile(prof as any);
    setIsAdmin(admin);
    // RLS đã lọc: admin thấy mọi cơ sở, người khác chỉ thấy cơ sở mình thuộc về
    const { data: outs } = await supabase
      .from('outlets')
      .select('id,name,model,settings,price_list_id,org_id,kitchen_id')
      .neq('status', 'closed')
      .order('name');
    const roleOf = new Map((mem || []).map((m: any) => [m.outlet_id, m.role]));
    const list: OutletAccess[] = (outs || []).filter((o: any) => !onlyOutlets || onlyOutlets.has(o.id)).map((o: any) => ({ ...o, role: roleOf.get(o.id) || (admin ? 'admin' : 'staff') }));
    setOutlets(list);
    if (list.length === 1) setOutletId(list[0].id);
    else if (outletId && !list.some((o) => o.id === outletId)) setOutletId(null);
    setLoading(false);
  }, [session, outletId]);

  useEffect(() => {
    if (session) reloadOutlets();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session]);

  const outlet = useMemo(() => outlets.find((o) => o.id === outletId) || null, [outlets, outletId]);

  // Danh mục cho cơ sở đang chọn
  useEffect(() => {
    if (!outlet) {
      setCatalog(null);
      return;
    }
    let cancelled = false;
    (async () => {
      const today = vnToday();
      const [prods, menu, prices, recipes, ings, brs, pack] = await Promise.all([
        supabase.from('products').select('*').order('sort_order'),
        supabase.from('outlet_menu').select('product_id,enabled,sort_order').eq('outlet_id', outlet.id),
        supabase.from('product_prices').select('product_id,price_vnd,price_list_id,valid_from,valid_to'),
        supabase.from('recipes').select('id,product_id,version,valid_from,valid_to,status,recipe_items(ingredient_id,qty)').eq('status', 'approved'),
        supabase.from('ingredients').select('*').or('status.eq.active,cup_of.not.is.null').order('sort_order'), // 0207: kèm ly chia sẵn để đọc tên
        supabase.from('batch_recipes').select('*,batch_recipe_items(ingredient_id,qty)').eq('status', 'approved'),
        supabase.from('packaging_rules').select('ingredient_id,qty_per_unit,consume_at,product_kind')
      ]);
      if (cancelled) return;
      const plId = outlet.price_list_id;
      const priceOf = (pid: string) => {
        const rows = (prices.data || []).filter(
          (r: any) => r.product_id === pid && (!plId || r.price_list_id === plId) && r.valid_from <= today && (!r.valid_to || r.valid_to > today)
        );
        return rows[0]?.price_vnd ?? 0;
      };
      const recipeOf = (pid: string) => {
        const rs = (recipes.data || [])
          .filter((r: any) => r.product_id === pid && r.valid_from <= today && (!r.valid_to || r.valid_to > today))
          .sort((a: any, b: any) => b.version - a.version);
        return (rs[0]?.recipe_items || []).map((i: any) => ({ ingredient_id: i.ingredient_id, qty: Number(i.qty) }));
      };
      const allProducts: Product[] = (prods.data || []).map((p: any) => ({
        ...p,
        yield_per_jar: Number(p.yield_per_jar),
        price: priceOf(p.id),
        recipe: recipeOf(p.id)
      }));
      const menuMap = new Map((menu.data || []).map((m: any) => [m.product_id, m]));
      // Món đã ngừng bán vẫn nằm trong allProducts để đơn cũ hiện đúng tên
      const products = allProducts
        .filter((p) => p.status !== 'retired' && menuMap.get(p.id)?.enabled)
        .sort((a, b) => (menuMap.get(a.id)?.sort_order ?? a.sort_order) - (menuMap.get(b.id)?.sort_order ?? b.sort_order));
      const allIngs: Ingredient[] = (ings.data || []).map((i: any) => ({ ...i, purchase_factor: Number(i.purchase_factor) }));
      const ingredients = allIngs.filter((i) => !i.cup_of); // ly chia sẵn là mặt hàng ẩn, chỉ tra tên ở ingredientById
      setCatalog({
        products,
        allProducts,
        ingredients,
        ingredientById: Object.fromEntries(allIngs.map((i) => [i.id, i])),
        batchRecipes: (brs.data || []).map((b: any) => ({
          ...b,
          output_qty: Number(b.output_qty),
          items: (b.batch_recipe_items || []).map((i: any) => ({ ingredient_id: i.ingredient_id, qty: Number(i.qty) }))
        })),
        packaging: (pack.data || []).map((r: any) => ({ ...r, qty_per_unit: Number(r.qty_per_unit) }))
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [outlet, catVer]);

  const selectOutlet = useCallback(
    (id: string) => {
      localStorage.setItem(OUTLET_KEY, id);
      writeAsk(startVisit(readAsk(), id)); // đổi cơ sở thì lượt hỏi "đúng cơ sở" tính lại (0160)
      localStorage.removeItem(CHAIN_KEY);
      setChain(false);
      setOutletId(id);
      if (session) supabase.from('profiles').update({ last_outlet_id: id }).eq('id', session.user.id).then(() => {});
    },
    [session]
  );

  // Cả chuỗi chỉ có nghĩa khi quản lý từ 2 cơ sở trở lên
  const chainOn = chain && !!outlet && outlets.filter((o) => manages(o, isAdmin)).length > 1;
  const selectChain = useCallback(() => { localStorage.setItem(CHAIN_KEY, '1'); setChain(true); }, []);
  const value: Ctx = {
    session,
    loading,
    profile,
    isAdmin,
    viewAs,
    canViewAs,
    outlets,
    outlet,
    canManage: !!outlet && (outlet.role === 'owner' || outlet.role === 'admin' || isAdmin),
    catalog,
    reloadCatalog: () => setCatVer((v) => v + 1),
    selectOutlet,
    chain: chainOn,
    selectChain,
    scopeId: chainOn ? null : outlet?.id || null,
    scopeOutlets: outletsInScope(outlets, outlet, chainOn, isAdmin),
    viewIds: viewIdsOf(outletsInScope(outlets, outlet, chainOn, isAdmin), outlet),
    reloadOutlets,
    queue,
    online,
    recheckOnline,
    dataVersion,
    bump: () => setDataVersion((v) => v + 1)
  };
  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}

/**
 * Xem một cơ sở khác ngay trong màn đang mở mà không đổi cơ sở đang chọn: bếp xem báo cáo của chi nhánh trong cụm (Tùng 09/12 16:38),
 * Cả chuỗi xem từng cơ sở. Các màn bên trong dùng useApp() như bình thường và thấy cơ sở này.
 */
export function OutletOverride({ id, children }: { id: string; children: ReactNode }) {
  const ctx = useApp();
  const o = ctx.outlets.find((x) => x.id === id);
  if (!o) return <>{children}</>;
  const so = outletsInScope(ctx.outlets, o, false, ctx.isAdmin);
  const value: Ctx = { ...ctx, outlet: o, chain: false, canManage: manages(o, ctx.isAdmin), scopeId: o.id, scopeOutlets: so, viewIds: viewIdsOf(so, o), viewing: true };
  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}

/**
 * Chọn chi nhánh ngay trong màn báo cáo (Tùng 09/12 16:38, 17:31): đang chọn bếp (cả cụm) hoặc Cả chuỗi thì có hàng chip
 * "Cả cụm" + từng chi nhánh; chọn một chi nhánh thì màn bên trong chỉ thấy chi nhánh đó (qua OutletOverride), cơ sở đang chọn giữ nguyên.
 * Chi nhánh lưu ở ?cn= để quay lại, chia sẻ link vẫn đúng. Hàng chip hiện ở Header (BranchChips).
 */
const PickCtx = createContext<ReactNode>(null);
export function BranchPick({ children }: { children: ReactNode }) {
  const { outlet, chain, canManage, scopeOutlets, viewing } = useApp();
  const [sp, setSp] = useSearchParams();
  const shops = scopeOutlets.filter((o) => o.model !== 'KITCHEN');
  if (!outlet || viewing || !canManage || (!chain && outlet.model !== 'KITCHEN') || shops.length === 0) return <>{children}</>;
  const cn = shops.some((o) => o.id === sp.get('cn')) ? sp.get('cn') : null;
  const go = (id: string | null) => { const p = new URLSearchParams(sp); if (id) p.set('cn', id); else p.delete('cn'); setSp(p, { replace: true }); };
  const chips = (
    <div className="chips scope-pick" role="group" aria-label="Chọn chi nhánh">
      <button type="button" className={`chip ${!cn ? 'on' : ''}`} onClick={() => go(null)}>{chain ? 'Cả chuỗi' : 'Cả cụm'}</button>
      {shops.map((o) => <button key={o.id} type="button" className={`chip ${cn === o.id ? 'on' : ''}`} onClick={() => go(o.id)}>{o.name}</button>)}
    </div>
  );
  return <PickCtx.Provider value={chips}>{cn ? <OutletOverride id={cn}>{children}</OutletOverride> : children}</PickCtx.Provider>;
}
export const useBranchChips = () => useContext(PickCtx);
