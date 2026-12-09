'use client'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { Wordmark } from '@/components/shell/AppShell'
import { Api, errorText, TOKEN_KEY } from '@/lib/api'

export default function LoginPage() {
  const router = useRouter()
  const [mode, setMode] = useState<'in' | 'up'>('in')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      const r = mode === 'in' ? await Api.login(email.trim(), password) : await Api.register(name.trim(), email.trim(), password)
      localStorage.setItem(TOKEN_KEY, r.access_token)
      router.replace('/dashboard')
    } catch (err) {
      setError(mode === 'in' ? 'Email or password is wrong.' : errorText(err))
    } finally { setBusy(false) }
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden p-4">
      <svg className="pointer-events-none absolute inset-x-0 bottom-0 h-64 w-full opacity-60" viewBox="0 0 1440 260" preserveAspectRatio="none" aria-hidden>
        <path d="M0 140 C 240 80 480 200 720 140 S 1200 80 1440 140 V260 H0Z" fill="#0F1B3D" />
        <path d="M0 190 C 260 140 520 240 780 190 S 1220 140 1440 190 V260 H0Z" fill="#14224A" />
        <path d="M0 140 C 240 80 480 200 720 140 S 1200 80 1440 140" stroke="#1833B2" strokeWidth="1.5" fill="none" />
      </svg>
      <div className="relative w-full max-w-sm">
        <div className="mb-8"><Wordmark /></div>
        <h1 className="mb-1 text-2xl font-semibold tracking-tight">{mode === 'in' ? 'Sign in to the dealing desk' : 'Create your desk login'}</h1>
        <p className="mb-6 text-sm text-fg-muted">Place one order across all your client accounts and watch fills as they happen.</p>
        <form onSubmit={submit} className="space-y-3">
          {mode === 'up' && <label className="block"><span className="label">Name</span><input required className="field" value={name} onChange={e => setName(e.target.value)} autoComplete="name" /></label>}
          <label className="block"><span className="label">Email</span><input required type="email" className="field" value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" /></label>
          <label className="block"><span className="label">Password</span><input required type="password" minLength={mode === 'up' ? 8 : undefined} className="field" value={password} onChange={e => setPassword(e.target.value)} autoComplete={mode === 'in' ? 'current-password' : 'new-password'} /></label>
          {error && <p className="text-sm text-loss" role="alert">{error}</p>}
          <button className="btn-primary w-full py-2.5" disabled={busy}>{busy ? 'Please wait…' : mode === 'in' ? 'Sign in' : 'Create login'}</button>
        </form>
        <button className="mt-4 text-sm text-fg-muted hover:text-fg" onClick={() => { setMode(m => (m === 'in' ? 'up' : 'in')); setError('') }}>
          {mode === 'in' ? 'New here? Create a login' : 'Have a login? Sign in'}
        </button>
      </div>
    </div>
  )
}
