import { useNavigate } from 'react-router-dom';
import { useApp } from '../lib/app';
import { uuid } from '../lib/format';
import { allocate, flowErrorText, hintOf, rpcFlow, type Flow, type FlowPlan } from '../lib/flow';
import { notSent } from '../lib/flowTransfer';
import { clearPlanDraft, planKey } from '../lib/planDraft';
import { confirmDialog, useToast } from './ui';
import { dm } from './FlowBits';

/** Hoàn thành kế hoạch (Tùng 25/12 18:02): bấm sau khi giao hàng, hoặc trong màn kế hoạch. Không đụng kho; còn việc dở thì nói rõ rồi mới hỏi. */
export function useFinishPlan(f: Flow, reload: () => Promise<void>) {
  const { outlet, bump, session } = useApp();
  const nav = useNavigate();
  const toast = useToast();
  return async (p: FlowPlan) => {
    const w = allocate(f, [p])[p.id], no = f.kitchen ? notSent(f, p).map((o) => f.outlets.find((x) => x.id === o)?.name).filter(Boolean) : [], cook = w.items.filter((x) => x.cooking + x.soaked + x.more > 0.5).length;
    const left = [no.length ? `chưa giao đủ cho ${no.join(', ')}` : '', !f.kitchen && cook ? `còn ${cook} loại chưa chế biến xong` : '', f.cooking.length ? `còn ${f.cooking.length} nồi chưa cân` : ''].filter(Boolean).join('; ');
    const ok = await confirmDialog({ title: `Hoàn thành kế hoạch ${dm(p.for_date)}?`, text: `${left ? `Kế hoạch ${left}. ` : ''}Hoàn thành rồi thì không sửa kế hoạch này nữa và lập được kế hoạch mới. Hàng đang ngâm, đã chế biến, đã chia vẫn còn trong kho.`, ok: left ? 'Vẫn hoàn thành' : 'Hoàn thành', tone: 'info' });
    if (!ok) return;
    try { await rpcFlow('fn_finish_flow_plan', { plan_id: p.id, client_id: uuid() }); clearPlanDraft(planKey(session?.user.id || '', outlet?.id || '')); toast.show('Đã hoàn thành kế hoạch'); bump(); await reload(); nav('/', { replace: true }); }
    catch (e) { toast.show(flowErrorText('Chưa hoàn thành được', e, 'Hoàn thành')); if (hintOf(e) === 'RELOAD') await reload(); }
  };
}
