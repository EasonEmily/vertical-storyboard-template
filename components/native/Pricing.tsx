import { Section, Plans, Faq } from '@/components/Layout';
import { SiteHeader, SiteFooter } from '@/components/site/SiteChrome';
import { AccountArea } from '@/components/AccountArea';
import { PlanChoice } from '@/components/ShipsitePlanAction';
import { subscriptionPlans } from '@/lib/subscription-plans.mjs';
import type { NativeRouteProps } from './registry';
import { uiStringsFor } from '@/lib/ui-strings';
import { inline } from './Copy';

const limitKeys = ['framesPerBoard', 'usesPerMonth', 'savedProjects', 'copiesPerMonth'] as const;

export default function Pricing(props: NativeRouteProps) {
  const { content, config } = props, ui = uiStringsFor(config.language);
  const action = content.ctas?.[0];
  return <><SiteHeader {...props} /><main id="main" className="inner pricing">
    <Section level={1} band title={content.h1}>
      <p>{inline(content.heroText)}</p>
      <div id="account" className="pricing-account"><AccountArea layout="list" /></div>
    </Section>
    {content.sections.map(s => <Section key={s.id} title={s.title} id={s.id}>
      <p>{inline(s.body)}</p>
      {s.items && <Plans>{s.items.map(item => {
        const tier = item.title.toLowerCase();
        const plans = subscriptionPlans.filter(plan => plan.tier === tier);
        return <article className="tier" key={item.title}>
          <h3>{item.title}</h3>
          {tier === 'free' ? <>
            <p><strong>$0</strong></p><p>{inline(item.body)}</p>
            {action && <a className="return" href={action.href}>{action.label}</a>}
          </> : <>
            <p>{inline(item.body)}</p>
            {plans.map(plan => <PlanChoice key={plan.id} planId={plan.id} anchor />)}
          </>}
        </article>;
      })}</Plans>}
      {s.table && <div className="ss-scroll"><table>
        <thead><tr>{s.table.columns.map(c => <th key={c} scope="col">{c}</th>)}</tr></thead>
        <tbody>{s.table.rows.map((r, i) => <tr key={i}>{r.cells.map((c, j) => {
          if (!j) return <th key={j} scope="row">{c}</th>;
          const key = limitKeys[i];
          const plan = subscriptionPlans.find(p => p.tier === s.table?.columns[j]?.toLowerCase());
          return <td key={j}>{plan && key ? plan.limits[key] : c}</td>;
        })}</tr>)}</tbody>
      </table></div>}
    </Section>)}
    <Section title={ui.faq}><Faq items={(content.faq ?? []).map(q => ({ ...q, answer: inline(q.answer) }))} /></Section>
  </main><SiteFooter {...props} /></>;
}
