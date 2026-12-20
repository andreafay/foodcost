import { costStatus } from '@shared/units'
import { pct } from '../format'
import { STATUS_LABEL } from '../i18n/it'

export function StatusBadge({ foodCostPct, target }: { foodCostPct: number | null; target: number }) {
  const s = costStatus(foodCostPct, target)
  return (
    <span className={`badge ${s}`} title={STATUS_LABEL[s]}>
      {foodCostPct == null ? '–' : pct(foodCostPct)}
    </span>
  )
}
