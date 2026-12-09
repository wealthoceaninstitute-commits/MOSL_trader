'use client'
import clsx from 'clsx'
import { CheckCircle2, CircleAlert, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Api, errorText, type LegResult } from '@/lib/api'
import { changePct, fmt, fmtCompact, fmtPct, isDerivative, tone } from '@/lib/format'
import { watch } from '@/lib/live'
import { toast, useStore } from '@/store/useStore'
import type { Scrip } from '@/types'
import { Check, Dot, Segmented } from '@/components/ui/bits'
import { Flash } from '@/components/ui/Price'
import SymbolSearch from './SymbolSearch'

type Side = 'BUY' | 'SELL'
type OType = 'LIMIT' | 'MARKET' | 'STOPLOSS'
type Target = 'accounts' | 'groups'
type QtyMode = 'same' | 'multiplier' | 'custom'

const STORE_KEY = 'woi-ticket-v2'

const CASH_PRODUCTS = [
  { value: 'VALUEPLUS', label: 'Intraday' }, { value: 'DELIVERY', label: 'Delivery' },
  { value: 'MTF', label: 'MTF' }, { value: 'BTST', label: 'BTST' }, { value: 'SELLFROMDP', label: 'Sell from DP' },
]
const FNO_PRODUCTS = [{ value: 'VALUEPLUS', label: 'Intraday' }, { value: 'NORMAL', label: 'Carry forward' }]

export interface TicketPreset { scrip: Scrip; side: Side; n: number }

interface Saved {
  side: Side; scrip: Scrip | null; product: string; otype: OType; duration: 'DAY' | 'IOC'; amo: boolean
  target: Target; accounts: number[]; groupIds: number[]; qty: string; qtyMode: QtyMode; custom: Record<number, string>
}

const DEFAULTS: Saved = {
  side: 'BUY', scrip: null, product: 'VALUEPLUS', otype: 'LIMIT', duration: 'DAY', amo: false,
  target: 'accounts', accounts: [], groupIds: [], qty: '1', qtyMode: 'same', custom: {},
}

export default function OrderTicket({ preset }: { preset?: TicketPreset }) {
  const clients = useStore(s => s.clients)
  const groups = useStore(s => s.groups)
  const streams = useStore(s => s.streams)

  const [t, setT] = useState<Saved>(DEFAULTS)
  const [price, setPrice] = useState('')
  const [trigger, setTrigger] = useState('')
  const [busy, setBusy] = useState(false)
  const [results, setResults] = useState<{ summary: string; rows: LegResult[] } | null>(null)
  const [loaded, setLoaded] = useState(false)
  const up = (p: Partial<Saved>) => setT(x => ({ ...x, ...p }))

  useEffect(() => {
    try { const raw = localStorage.getItem(STORE_KEY); if (raw) setT({ ...DEFAULTS, ...JSON.parse(raw) }) } catch { /* ignore */ }
    setLoaded(true)
  }, [])
  useEffect(() => { if (loaded) try { localStorage.setItem(STORE_KEY, JSON.stringify(t)) } catch { /* ignore */ } }, [t, loaded])
  useEffect(() => { if (preset) { pickScrip(preset.scrip); up({ side: preset.side }) } }, [preset?.n]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { watch(t.scrip ? [t.scrip.key] : []); return () => watch([]) }, [t.scrip?.key])

  const tick = useStore(s => (t.scrip ? s.ticks[t.scrip.key] : undefined))
  const deriv = t.scrip ? isDerivative(t.scrip.exchange) : false
  const lot = t.scrip?.lot_size || 1
  const products = deriv ? FNO_PRODUCTS : CASH_PRODUCTS.filter(p => p.value !== 'SELLFROMDP' || t.side === 'SELL')

  function pickScrip(s: Scrip) {
    const d = isDerivative(s.exchange)
    setT(x => ({ ...x, scrip: s, product: d ? (['VALUEPLUS', 'NORMAL'].includes(x.product) ? x.product : 'NORMAL')
      : (x.product === 'NORMAL' ? 'VALUEPLUS' : x.product) }))
    setPrice('')
    setTrigger('')
    setResults(null)
  }

  const isLive = (id: number) => !!streams[id] && streams[id] !== 'off'

  // Resolve who gets what
  const legs = useMemo(() => {
    const base = Math.max(parseInt(t.qty || '0', 10) || 0, 0)
    const rows: { id: number; name: string; code: string; lots: number; live: boolean; via?: string }[] = []
    const seen = new Set<number>()
    const add = (id: number, lots: number, via?: string) => {
      if (seen.has(id)) return
      const c = clients.find(x => x.id === id)
      if (!c) return
      seen.add(id)
      const custom = t.qtyMode === 'custom' ? parseInt(t.custom[id] ?? String(lots), 10) : lots
      rows.push({ id, name: c.name, code: c.client_id, lots: Number.isFinite(custom) ? Math.max(custom, 0) : 0, live: isLive(id), via })
    }
    if (t.target === 'accounts') {
      for (const id of t.accounts) {
        const c = clients.find(x => x.id === id)
        add(id, t.qtyMode === 'multiplier' && c ? Math.floor(base * (c.qty_multiplier || 1)) : base)
      }
    } else {
      for (const gid of t.groupIds) {
        const g = groups.find(x => x.id === gid)
        g?.members.forEach(m => add(m.id, t.qtyMode === 'same' ? base : Math.floor(base * (g.multiplier || 1)), g.name))
      }
    }
    return rows
  }, [t, clients, groups, streams]) // eslint-disable-line react-hooks/exhaustive-deps

  const sendable = legs.filter(l => l.live && l.lots > 0)
  const refPrice = t.otype === 'MARKET' ? tick?.l || 0 : parseFloat(price) || tick?.l || 0
  const totalLots = sendable.reduce((a, l) => a + l.lots, 0)
  const estValue = totalLots * lot * refPrice
  const chg = changePct(tick)

  const problems: string[] = []
  if (!t.scrip) problems.push('Pick a symbol')
  if (t.otype !== 'MARKET' && !(parseFloat(price) > 0)) problems.push('Enter a price')
  if (t.otype === 'STOPLOSS' && !(parseFloat(trigger) > 0)) problems.push('Enter a trigger price')
  if (!sendable.length) problems.push(legs.length ? 'No selected account is logged in with a quantity' : 'Choose accounts')

  async function submit() {
    if (problems.length || !t.scrip) return
    setBusy(true)
    setResults(null)
    try {
      const r = await Api.place({
        exchange: t.scrip.exchange, symboltoken: t.scrip.token, symbol: t.scrip.label, buyorsell: t.side,
        ordertype: t.otype, producttype: t.product, orderduration: t.duration,
        price: t.otype === 'MARKET' ? 0 : parseFloat(price), triggerprice: t.otype === 'STOPLOSS' ? parseFloat(trigger) : 0,
        amoorder: t.amo ? 'Y' : 'N', legs: sendable.map(l => ({ client_id: l.id, quantityinlot: l.lots })),
      })
      const names = Object.fromEntries(clients.map(c => [c.id, c.name]))
      setResults({
        summary: `${r.placed} placed${r.failed ? `, ${r.failed} failed` : ''}`,
        rows: r.results.map(x => ({ ...x, client_name: x.client_name || names[x.client_id] })),
      })
      toast({ tone: r.failed ? 'warn' : 'ok', title: `${t.side === 'BUY' ? 'Buy' : 'Sell'} ${t.scrip.label}: ${r.placed} of ${r.results.length} placed` })
    } catch (e) {
      toast({ tone: 'err', title: 'Order not placed', body: errorText(e) })
    } finally {
      setBusy(false)
    }
  }

  const sell = t.side === 'SELL'
  const toggleId = (list: number[], id: number) => (list.includes(id) ? list.filter(x => x !== id) : [...list, id])

  return (
    <section className={clsx('panel overflow-hidden border-t-2', sell ? 'border-t-loss' : 'border-t-gain')} aria-label="Order ticket">
      {/* Side + instrument */}
      <div className="space-y-3 border-b border-rule p-4">
        <div className="flex items-center justify-between gap-3">
          <Segmented value={t.side} onChange={v => up({ side: v })} tone={sell ? 'sell' : 'buy'}
            options={[{ value: 'BUY', label: 'Buy' }, { value: 'SELL', label: 'Sell' }]} />
          {t.scrip && <button className="btn-ghost px-2 py-1 text-xs" onClick={() => up({ scrip: null })}><X size={14} /> Clear</button>}
        </div>
        {t.scrip ? (
          <div className="flex items-end justify-between gap-3">
            <div className="min-w-0">
              <div className="truncate text-lg font-semibold tracking-tight">{t.scrip.label}</div>
              <div className="text-xs text-fg-muted">{t.scrip.exchange}{lot > 1 ? `, lot size ${lot}` : ''}, tick {t.scrip.tick_size}</div>
            </div>
            <div className="text-right">
              <div className="text-xl font-semibold"><Flash value={tick?.l} /></div>
              <div className={clsx('num text-xs', tone(chg))}>{fmtPct(chg)}</div>
            </div>
          </div>
        ) : (
          <SymbolSearch onPick={pickScrip} />
        )}
        {t.scrip && (tick?.b || tick?.a) ? (
          <div className="grid grid-cols-2 gap-2 text-xs">
            <button type="button" onClick={() => tick?.b && setPrice(String(tick.b))} className="rounded border border-rule px-2 py-1 text-left hover:border-gain/60">
              <span className="text-fg-muted">Bid </span><span className="num text-gain">{fmt(tick?.b)}</span>
            </button>
            <button type="button" onClick={() => tick?.a && setPrice(String(tick.a))} className="rounded border border-rule px-2 py-1 text-right hover:border-loss/60">
              <span className="text-fg-muted">Ask </span><span className="num text-loss">{fmt(tick?.a)}</span>
            </button>
          </div>
        ) : null}
      </div>

      {/* Order details */}
      <div className="space-y-4 border-b border-rule p-4">
        <div>
          <span className="label">Product</span>
          <Segmented size="sm" value={t.product} onChange={v => up({ product: v })} options={products} />
        </div>
        <div>
          <span className="label">Order type</span>
          <Segmented size="sm" value={t.otype} onChange={v => up({ otype: v })}
            options={[{ value: 'LIMIT', label: 'Limit' }, { value: 'MARKET', label: 'Market' }, { value: 'STOPLOSS', label: 'Stop-loss' }]} />
        </div>
        <div className="grid grid-cols-3 gap-3">
          <label>
            <span className="label">{deriv ? 'Lots' : 'Quantity'}</span>
            <input className="field num" inputMode="numeric" value={t.qty} onChange={e => up({ qty: e.target.value.replace(/\D/g, '') })} />
            {deriv && <span className="mt-1 block text-2xs text-fg-faint">{(parseInt(t.qty || '0', 10) || 0) * lot} units</span>}
          </label>
          <label>
            <span className="label">Price</span>
            <input className="field num" inputMode="decimal" disabled={t.otype === 'MARKET'} placeholder={t.otype === 'MARKET' ? 'Market' : fmt(tick?.l)}
              value={t.otype === 'MARKET' ? '' : price} onChange={e => setPrice(e.target.value.replace(/[^\d.]/g, ''))} />
          </label>
          <label>
            <span className="label">Trigger</span>
            <input className="field num" inputMode="decimal" disabled={t.otype !== 'STOPLOSS'}
              value={t.otype === 'STOPLOSS' ? trigger : ''} onChange={e => setTrigger(e.target.value.replace(/[^\d.]/g, ''))} />
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <Segmented size="sm" value={t.duration} onChange={v => up({ duration: v })} options={[{ value: 'DAY', label: 'Day' }, { value: 'IOC', label: 'IOC' }]} />
          <label className="flex items-center gap-2 text-sm text-fg-muted"><Check checked={t.amo} onChange={v => up({ amo: v })} /> After-market order</label>
        </div>
      </div>

      {/* Who */}
      <div className="space-y-3 border-b border-rule p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Segmented size="sm" value={t.target} onChange={v => up({ target: v })} options={[{ value: 'accounts', label: 'Accounts' }, { value: 'groups', label: 'Groups' }]} />
          <Segmented size="sm" value={t.qtyMode} onChange={v => up({ qtyMode: v })} options={[
            { value: 'same', label: 'Same qty' }, { value: 'multiplier', label: 'Multipliers' }, { value: 'custom', label: 'Custom' },
          ]} />
        </div>

        {t.target === 'accounts' ? (
          <div className="flex flex-wrap gap-1.5">
            {clients.length === 0 && (
              <div className="flex w-full items-center justify-between gap-3 rounded-md border border-dashed border-rule-strong px-3 py-2.5">
                <span className="text-sm text-fg-muted">No Motilal Oswal accounts on this login yet.</span>
                <a href="#accounts" className="btn-line px-2.5 py-1 text-xs">Add account</a>
              </div>
            )}
            {clients.map(c => {
              const on = t.accounts.includes(c.id)
              return (
                <button key={c.id} type="button" onClick={() => up({ accounts: toggleId(t.accounts, c.id) })} aria-pressed={on}
                  className={clsx('flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs transition-colors',
                    on ? 'border-tide bg-tide/15 text-fg' : 'border-rule text-fg-muted hover:text-fg')}>
                  <Dot status={isLive(c.id) ? 'live' : 'off'} className="h-1.5 w-1.5" />{c.name}
                </button>
              )
            })}
            {clients.length > 1 && (
              <button type="button" className="px-2 text-xs text-tide hover:underline"
                onClick={() => up({ accounts: t.accounts.length === clients.length ? [] : clients.map(c => c.id) })}>
                {t.accounts.length === clients.length ? 'Clear' : 'Select all'}
              </button>
            )}
          </div>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {groups.length === 0 && (
              <div className="flex w-full items-center justify-between gap-3 rounded-md border border-dashed border-rule-strong px-3 py-2.5">
                <span className="text-sm text-fg-muted">No groups yet.</span>
                <a href="#groups" className="btn-line px-2.5 py-1 text-xs">Create a group</a>
              </div>
            )}
            {groups.map(g => {
              const on = t.groupIds.includes(g.id)
              return (
                <button key={g.id} type="button" onClick={() => up({ groupIds: toggleId(t.groupIds, g.id) })} aria-pressed={on}
                  className={clsx('rounded-full border px-3 py-1 text-xs', on ? 'border-tide bg-tide/15 text-fg' : 'border-rule text-fg-muted hover:text-fg')}>
                  {g.name} <span className="text-fg-faint">{g.members.length} × {g.multiplier}</span>
                </button>
              )
            })}
          </div>
        )}

        {legs.length > 0 && (
          <table className="w-full text-sm">
            <tbody>
              {legs.map(l => (
                <tr key={l.id} className={clsx('border-t border-rule/60', !l.live && 'opacity-50')}>
                  <td className="py-1.5 pr-2">
                    <div className="flex items-center gap-2"><Dot status={l.live ? 'live' : 'off'} className="h-1.5 w-1.5" />{l.name}</div>
                    {!l.live && <div className="pl-3.5 text-2xs text-fg-faint">Logged out, will be skipped</div>}
                  </td>
                  <td className="w-24 py-1.5 text-right">
                    {t.qtyMode === 'custom' ? (
                      <input className="field num w-20 px-2 py-1 text-right" inputMode="numeric" aria-label={`${deriv ? 'Lots' : 'Quantity'} for ${l.name}`}
                        value={t.custom[l.id] ?? String(l.lots)} onChange={e => up({ custom: { ...t.custom, [l.id]: e.target.value.replace(/\D/g, '') } })} />
                    ) : <span className="num">{l.lots}</span>}
                  </td>
                  <td className="num w-24 py-1.5 text-right text-fg-muted">{refPrice ? fmtCompact(l.lots * lot * refPrice) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Submit */}
      <div className="space-y-2 p-4">
        <div className="flex justify-between text-xs text-fg-muted">
          <span>{sendable.length} account{sendable.length === 1 ? '' : 's'}, {totalLots} {deriv ? 'lots' : 'qty'}</span>
          <span>Approx. value <span className="num text-fg">₹{fmtCompact(estValue)}</span></span>
        </div>
        <button onClick={submit} disabled={busy || problems.length > 0}
          className={clsx('btn w-full py-3 text-base font-semibold', sell ? 'bg-loss text-white hover:brightness-110' : 'bg-gain text-ink hover:brightness-110')}>
          {busy ? 'Placing…' : problems.length ? problems[0] : `${sell ? 'Sell' : 'Buy'} on ${sendable.length} account${sendable.length === 1 ? '' : 's'}`}
        </button>
        {results && (
          <div className="mt-3 rounded-md border border-rule bg-ink p-3" aria-live="polite">
            <div className="mb-2 text-xs font-medium text-fg-muted">Last order: {results.summary}</div>
            <ul className="space-y-1 text-sm">
              {results.rows.map(r => (
                <li key={r.client_id} className="flex items-start gap-2">
                  {r.status === 'SUCCESS' ? <CheckCircle2 size={15} className="mt-0.5 shrink-0 text-gain" /> : <CircleAlert size={15} className="mt-0.5 shrink-0 text-loss" />}
                  <span className="min-w-0"><span className="font-medium">{r.client_name}</span>
                    <span className="text-fg-muted"> {r.status === 'SUCCESS' ? `order ${r.order_id}` : r.message}</span></span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  )
}
