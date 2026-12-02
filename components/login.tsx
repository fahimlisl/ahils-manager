'use client'

import { ArrowRight, Eye, EyeOff, Layers3, LockKeyhole } from 'lucide-react'
import Link from 'next/link'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field'
import { errorText, write } from '@/lib/client'

export function Brand() { return <><span className="brand-mark"><Layers3 size={20} aria-hidden="true" /></span><span><strong>Ahil&apos;s manager</strong><small>Business workspace</small></span></> }
export function Login({ ready, expired }: { ready: boolean; expired: boolean }) {
  const [busy, setBusy] = useState(false)
  const [show, setShow] = useState(false)
  const [error, setError] = useState('')
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    setBusy(true); setError('')
    try { await write('/api/auth/login', 'POST', { identifier: data.get('identifier'), password: data.get('password') }); window.location.replace('/workspace') }
    catch (e) { setError(errorText(e)); setBusy(false) }
  }
  return <main className="login-screen">
    <section className="login-main"><Link className="brand w-fit" href="/"><Brand /></Link><div className="login-form flex flex-col gap-5"><div><div className="eyebrow"><LockKeyhole size={12} aria-hidden="true" />Private workspace</div><h1 className="text-4xl font-bold tracking-tight">Welcome back</h1><p className="mt-2 text-muted-foreground">Sign in to manage your customers and enquiries.</p></div>
      {!ready && <p role="status" className="rounded-lg border bg-muted p-3 text-sm text-muted-foreground">The workspace isn&apos;t configured yet. MongoDB Atlas and a 32-character authentication secret are required.</p>}
      {expired && <p role="status" className="text-sm text-muted-foreground">Your session ended. Sign in to continue.</p>}
      <form onSubmit={submit} className="flex flex-col gap-4"><FieldGroup className="gap-4"><Field><FieldLabel htmlFor="identifier">Email or phone number</FieldLabel><input id="identifier" name="identifier" autoComplete="username" required maxLength={254} className="control" placeholder="you@example.com" disabled={!ready} /></Field><Field><FieldLabel htmlFor="password">Password</FieldLabel><div className="relative"><input id="password" name="password" autoComplete="current-password" required maxLength={72} type={show ? 'text' : 'password'} className="control pr-10" disabled={!ready} /><button type="button" className="icon-only absolute right-1 top-0" title={show ? 'Hide password' : 'Show password'} aria-label={show ? 'Hide password' : 'Show password'} onClick={() => setShow(v => !v)}>{show ? <EyeOff size={16} /> : <Eye size={16} />}</button></div></Field></FieldGroup>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button type="submit" disabled={busy || !ready}>{busy ? 'Signing in…' : 'Sign in'}<ArrowRight data-icon="inline-end" /></Button></form>
    </div></section><aside className="login-visual" aria-label="About Ahil&apos;s manager"><span className="brand-mark"><Layers3 size={26} /></span><h2>From first enquiry<br />to finished work.</h2><p>One place to keep track of customers, site visits and the work that needs your attention.</p></aside>
  </main>
}
