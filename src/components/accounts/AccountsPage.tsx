'use client'
import { Globe, LogIn, LogOut, Pencil, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Api, errorText } from '@/lib/api'
import { fmt } from '@/lib/format'
import { toast, useStore } from '@/store/useStore'
import type { Client } from '@/types'
import { Check, Dot, Empty, Modal, PageHead, STREAM_TEXT } from '@/components/ui/bits'
import ProxyDialog from './ProxyDialog'

type Form = { name: string; client_id: string; api_key: string; api_secret: string; password_hash: string; two_fa: string; totp_secret: string; capital: string; qty_multiplier: string; is_active: boolean }
const BLANK: Form = { name: '', client_id: '', api_key: '', api_secret: '', password_hash: '', two_fa: '', totp_secret: '', capital: '', qty_multiplier: '1', is_active: true }

export default function AccountsPage() {
  const clients = useStore(s => s.clients)
  const streams = useStore(s => s.streams)
  const upsert = useStore(s => s.upsertClient)
  const setClients = useStore(s => s.setClients)
  const [edit, setEdit] = useState<Client | 'new' | null>(null)
  const [proxyFor, setProxyFor] = useState<Client | null>(null)
  const [busy, setBusy] = useState<Set<number | 'all'>>(new Set())

  const mark = (id: number | 'all', on: boolean) => setBusy(s => { const n = new Set(s); on ? n.add(id) : n.delete(id); return n })
  const reload = async () => setClients(await Api.clients())

  async function login(c: Client) {
    mark(c.id, true)
    try { upsert(await Api.loginClient(c.id)); toast({ tone: 'ok', title: `${c.name} logged in` }) }
    catch (e) { toast({ tone: 'err', title: `${c.name}: login failed`, body: errorText(e) }) }
    finally { mark(c.id, false) }
  }
  async function logout(c: Client) {
    mark(c.id, true)
    try { upsert(await Api.logoutClient(c.id)) } catch (e) { toast({ tone: 'err', title: 'Logout failed', body: errorText(e) }) }
    finally { mark(c.id, false) }
  }
  async function loginAll() {
    mark('all', true)
    try {
      const r = await Api.loginAll()
      const bad = r.results.filter(x => x.status === 'failed')
      toast({ tone: bad.length ? 'warn' : 'ok', title: `${r.results.length - bad.length} of ${r.results.length} accounts logged in`, body: bad.map(b => `${b.name}: ${b.error}`).join('\n') || undefined })
      await reload()
    } catch (e) { toast({ tone: 'err', title: 'Log in all failed', body: errorText(e) }) }
    finally { mark('all', false) }
  }
  async function remove(c: Client) {
    if (!confirm(`Delete ${c.name} (${c.client_id})? This removes its saved credentials.`)) return
    try { await Api.deleteClient(c.id); await reload() } catch (e) { toast({ tone: 'err', title: 'Delete failed', body: errorText(e) }) }
  }

  return (
    <div>
      <PageHead title="Accounts">
        <button className="btn-line" disabled={busy.has('all') || !clients.length} onClick={loginAll}><LogIn size={15} />{busy.has('all') ? 'Logging in…' : 'Log in all'}</button>
        <button className="btn-primary" onClick={() => setEdit('new')}><Plus size={15} /> Add account</button>
      </PageHead>
      <div className="panel overflow-x-auto">
        {clients.length === 0 ? (
          <Empty title="No accounts yet">Add a Motilal Oswal account with its API key and TOTP secret. It logs in automatically every morning at 6:10.</Empty>
        ) : (
          <table className="tbl">
            <thead><tr><th>Account</th><th>Status</th><th>Static IP</th><th className="r">Capital</th><th className="r">Multiplier</th><th>Credentials</th><th className="r">Actions</th></tr></thead>
            <tbody>
              {clients.map(c => {
                const st = streams[c.id] || 'off'
                const live = st !== 'off'
                return (
                  <tr key={c.id} className={!c.is_active ? 'opacity-50' : ''}>
                    <td><div className="font-medium">{c.name}</div><div className="text-2xs text-fg-faint">{c.client_id}{!c.is_active && ', disabled'}</div></td>
                    <td><span className="flex items-center gap-2 text-fg-muted"><Dot status={st} />{STREAM_TEXT[st]}</span></td>
                    <td className="whitespace-nowrap text-sm">
                      <button className="text-left hover:underline" onClick={() => setProxyFor(c)}>
                        {c.proxy_enabled
                          ? c.proxy_ip ? <span className="num text-fg">{c.proxy_ip}</span> : <span className="text-warn">Proxy on, not tested</span>
                          : <span className="text-fg-muted">Direct</span>}
                      </button>
                    </td>
                    <td className="num r">{fmt(c.capital, 0)}</td>
                    <td className="num r">{c.qty_multiplier}×</td>
                    <td className="text-xs text-fg-muted">
                      API key {c.api_key_hint || 'missing'}{c.has_totp ? ', TOTP set' : ', no TOTP'}
                    </td>
                    <td className="r whitespace-nowrap">
                      {live
                        ? <button className="btn-ghost px-2 py-1" disabled={busy.has(c.id)} onClick={() => logout(c)}><LogOut size={14} /> Log out</button>
                        : <button className="btn-line px-2 py-1" disabled={busy.has(c.id) || !c.is_active} onClick={() => login(c)}><LogIn size={14} />{busy.has(c.id) ? 'Logging in…' : 'Log in'}</button>}
                      <button className="btn-ghost px-2 py-1" onClick={() => setProxyFor(c)} aria-label={`Static IP proxy for ${c.name}`} title="Static IP proxy"><Globe size={14} /></button>
                      <button className="btn-ghost px-2 py-1" onClick={() => setEdit(c)} aria-label={`Edit ${c.name}`}><Pencil size={14} /></button>
                      <button className="btn-ghost px-2 py-1 hover:text-loss" onClick={() => remove(c)} aria-label={`Delete ${c.name}`}><Trash2 size={14} /></button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </div>
      {proxyFor && <ProxyDialog client={proxyFor} onClose={() => setProxyFor(null)} onSaved={c => { upsert(c); setProxyFor(p => (p ? c : p)) }} />}
      {edit && <AccountForm client={edit === 'new' ? null : edit} onClose={() => setEdit(null)} onSaved={async () => { setEdit(null); await reload() }} />}
    </div>
  )
}

function AccountForm({ client, onClose, onSaved }: { client: Client | null; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState<Form>(client ? { ...BLANK, name: client.name, client_id: client.client_id, capital: String(client.capital || ''), qty_multiplier: String(client.qty_multiplier), is_active: client.is_active } : BLANK)
  const [busy, setBusy] = useState(false)
  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement>) => setF(x => ({ ...x, [k]: e.target.value }))
  const keep = client ? 'Leave blank to keep the saved value' : undefined

  async function save(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    const body: Record<string, unknown> = {
      name: f.name.trim(), client_id: f.client_id.trim().toUpperCase(), capital: Number(f.capital) || 0,
      qty_multiplier: Number(f.qty_multiplier) || 1, api_key: f.api_key.trim(), api_secret: f.api_secret.trim(),
      password_hash: f.password_hash, two_fa: f.two_fa.trim().toUpperCase(), totp_secret: f.totp_secret.replace(/\s/g, ''),
    }
    if (client) body.is_active = f.is_active
    try {
      client ? await Api.updateClient(client.id, body) : await Api.createClient(body)
      toast({ tone: 'ok', title: client ? `${f.name} updated` : `${f.name} added`, body: client ? undefined : 'Log it in from the Accounts list.' })
      onSaved()
    } catch (err) { toast({ tone: 'err', title: 'Could not save account', body: errorText(err) }) }
    finally { setBusy(false) }
  }

  return (
    <Modal open onClose={onClose} title={client ? `Edit ${client.name}` : 'Add Motilal Oswal account'}>
      <form onSubmit={save} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <label><span className="label">Display name</span><input required className="field" value={f.name} onChange={set('name')} placeholder="e.g. Ramesh K" /></label>
          <label><span className="label">MO client code</span><input required className="field uppercase" value={f.client_id} onChange={set('client_id')} placeholder="e.g. EMUM1234" /></label>
        </div>
        <fieldset className="space-y-3 rounded-md border border-rule p-3">
          <legend className="px-1 text-xs text-fg-muted">API credentials{client ? ' (stored, never shown again)' : ''}</legend>
          <div className="grid grid-cols-2 gap-3">
            <label><span className="label">API key</span><input required={!client} className="field" value={f.api_key} onChange={set('api_key')} placeholder={keep} autoComplete="off" /></label>
            <label><span className="label">API secret</span><input required={!client} type="password" className="field" value={f.api_secret} onChange={set('api_secret')} placeholder={keep} autoComplete="new-password" /></label>
            <label><span className="label">Trading password</span><input required={!client} type="password" className="field" value={f.password_hash} onChange={set('password_hash')} placeholder={keep} autoComplete="new-password" /></label>
            <label><span className="label">PAN or date of birth</span><input className="field uppercase" value={f.two_fa} onChange={set('two_fa')} placeholder={keep || 'Second factor'} autoComplete="off" /></label>
          </div>
          <label className="block"><span className="label">TOTP secret</span><input type="password" className="field" value={f.totp_secret} onChange={set('totp_secret')} placeholder={keep || 'From the authenticator setup in MO'} autoComplete="off" /></label>
        </fieldset>
        <div className="grid grid-cols-2 gap-3">
          <label><span className="label">Capital (₹)</span><input className="field num" inputMode="numeric" value={f.capital} onChange={set('capital')} /></label>
          <label><span className="label">Quantity multiplier</span><input className="field num" inputMode="decimal" value={f.qty_multiplier} onChange={set('qty_multiplier')} />
            <span className="mt-1 block text-2xs text-fg-faint">Used when the ticket is set to Multipliers</span></label>
        </div>
        {client && <label className="flex items-center gap-2 text-sm"><Check checked={f.is_active} onChange={v => setF(x => ({ ...x, is_active: v }))} /> Account enabled</label>}
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" className="btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn-primary" disabled={busy}>{busy ? 'Saving…' : client ? 'Save changes' : 'Add account'}</button>
        </div>
      </form>
    </Modal>
  )
}
