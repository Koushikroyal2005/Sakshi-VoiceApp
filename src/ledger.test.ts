import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  parse,
  seed,
  balance,
  forEmployer,
  unpaidDays,
  receipt,
  today,
  type Entry,
  type Intent,
} from './ledger'
function entry(i: Intent, id: string): Entry {
  return {
    ...i,
    id,
    type: i.intent === 'log_work' ? 'WORK_LOGGED' : 'PAYMENT_RECEIVED',
    timestamp: new Date().toISOString(),
  }
}
test('full judge demo, append-only and exact pending', () => {
  const rows = seed()
  assert.equal(rows.length, 6)
  assert.equal(balance(forEmployer(rows, 'Sharma ji')), 0)
  const work = parse('Ivala Sharma gari intlo pani chesanu, 500 baaki undi.')!
  assert.equal(work.intent, 'log_work')
  assert.equal(work.employer, 'Sharma ji')
  assert.equal(work.work, 'Cleaning')
  assert.equal(work.agreed, 500)
  assert.equal(work.paid, 0)
  assert.equal(work.date, today())
  const w = entry(work, 'w')
  rows.push(w)
  assert.equal(balance(forEmployer(rows, 'Sharma ji')), 500)
  assert.match(receipt(w), /Agreed: ₹500 \| Paid: ₹0 \| Pending: ₹500/)
  const payment = parse('Sharma ji ne aaj 200 rupaye de diye.')!
  assert.equal(payment.intent, 'log_payment')
  rows.push(entry(payment, 'p'))
  assert.equal(rows.length, 8)
  assert.equal(w.agreed, 500)
  assert.equal(w.paid, 0)
  assert.equal(balance(forEmployer(rows, 'Sharma ji')), 300)
  assert.equal(unpaidDays(forEmployer(rows, 'Sharma ji')), 1)
  assert.equal(parse('Sharma ji ka kitna baaki hai?')?.intent, 'query_balance')
  assert.equal(parse('Statement banao', undefined, 'Sharma ji')?.intent, 'generate_statement')
})
test('native-script input and English', () => {
  assert.equal(parse('ఈ రోజు శర్మ గారి ఇంట్లో పని చేశాను, ౫౦౦ బాకీ ఉంది')?.agreed, 500)
  assert.equal(parse('शर्मा जी ने आज २०० रुपये दिए')?.paid, 200)
  assert.equal(parse('How much is pending for Reddy?')?.intent, 'query_balance')
  assert.equal(parse('I worked for Gupta ji, 800 rupees unpaid')?.agreed, 800)
  assert.equal(parse('Sharma ji ne दो सौ रुपये दिए')?.paid, 200)
  assert.equal(parse('Sharma ji work'), null)
})
test('paise calculations avoid floating point drift', () => {
  const a = entry({ ...parse('Sharma ji work 500')!, agreed: 0.3 }, 'a')
  const b = entry({ ...parse('Sharma ji paid 200')!, paid: 0.1 }, 'b')
  assert.equal(balance([a, b]), 0.2)
})

test('new employer and ambiguous work do not default to last', () => {
  assert.equal(parse('I worked for Mehta ji, 500 unpaid')?.employer, 'Mehta ji')
  assert.equal(parse('work 500', undefined, 'Sharma ji'), null)
})
