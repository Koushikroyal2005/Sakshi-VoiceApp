import { emptyState, type EmploymentState, type Claim, type Shift } from './model'
import { istToday } from './engine'
export function demoState(): EmploymentState {
  const s = emptyState(),
    today = istToday(),
    d = (n: number) =>
      new Date(Date.parse(today + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10)
  s.people = [
    { id: 'lakshmi', name: 'Lakshmi' },
    { id: 'ramesh', name: 'Ramesh' },
    { id: 'suresh', name: 'Suresh' },
    { id: 'priya', name: 'Priya' },
    { id: 'sharma', name: 'Sharma ji' },
    { id: 'reddy', name: 'Mrs. Reddy' },
    { id: 'gupta', name: 'Gupta ji' },
    { id: 'verma', name: 'Verma ji' },
  ]
  const list = [
    ['lakshmi', 'sharma', 'Cleaning', 50000, '07:00', '08:00'],
    ['lakshmi', 'reddy', 'Cooking', 40000, '10:00', '11:00'],
    ['lakshmi', 'gupta', 'Cleaning', 45000, '15:00', '16:00'],
    ['ramesh', 'sharma', 'Driving', 80000, '09:00', '17:00'],
    ['suresh', 'sharma', 'Gardening', 35000, '12:00', '13:00'],
    ['priya', 'reddy', 'Cooking', 50000, '07:00', '08:00'],
    ['ramesh', 'verma', 'Driving', 80000, '18:00', '20:00'],
    ['suresh', 'gupta', 'Gardening', 35000, '10:00', '11:00'],
    ['priya', 'verma', 'Cooking', 50000, '12:00', '13:00'],
  ] as const
  list.forEach(([workerId, employerId, label, rate, start, end], i) => {
    const id = 'rel-' + i
    s.relationships.push({ id, workerId, employerId, label, location: '', openedOn: d(-30) })
    s.agreements.push({
      id: 'ag-' + i,
      relationshipId: id,
      rate,
      unit: 'visit',
      frequency: 'daily',
      overtimeRate: 10000,
      leave: 'by-agreement',
      effectiveFrom: d(-30),
      proposedBy: employerId,
      status: 'acknowledged',
      version: 1,
    })
    for (let k = 0; k < 2; k++) {
      const sh: Shift = {
        id: 'shift-' + i + '-' + k,
        seriesId: 'seed-series-' + i,
        relationshipId: id,
        date: d(k),
        endDate: d(k),
        start,
        end,
        task: label,
        proposedBy: employerId,
        status: 'accepted',
        version: 1,
        attendance: {},
      }
      s.shifts.push(sh)
    }
    if (i !== 0) {
      const c: Claim = {
        id: 'claim-' + i,
        relationshipId: id,
        amount: rate * 2,
        kind: 'work',
        date: d(-2),
        description: label,
        reference: '',
        method: 'cash',
        proposedBy: workerId,
        status: 'acknowledged',
        version: 1,
        agreementId: 'ag-' + i,
      }
      s.claims.push(c)
    }
  })
  return s
}
