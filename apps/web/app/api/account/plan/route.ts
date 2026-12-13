// The account page's question: which plan, open through when, and is there billing to manage.
import { DescribeAccountPlan } from '@arcadia/application';
import { currentUser } from '../../../../lib/auth';
import { accessStore, clock } from '../../../../lib/billing';

export const dynamic = 'force-dynamic';

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'cache-control': 'private, no-store' } });

export async function GET(request: Request): Promise<Response> {
  const user = await currentUser(request);
  if (!user) return json({ error: 'sign in first' }, 401);
  const plan = await new DescribeAccountPlan(accessStore(), clock).run(user.id);
  return json({ ...plan.entitlement, pro: plan.pro, billing: plan.billing });
}
