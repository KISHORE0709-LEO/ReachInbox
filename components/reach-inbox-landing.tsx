'use client'

import { useState } from 'react'
import Link from 'next/link'
import {
  ArrowRight,
  BarChart3,
  Check,
  ChevronDown,
  Clock3,
  Inbox,
  Menu,
  Play,
  Send,
  Sparkles,
  Users,
  X,
} from 'lucide-react'

const features = [
  {
    icon: Clock3,
    title: 'Schedule with confidence',
    description: 'Set the perfect pace for every campaign with intelligent send windows and delays.',
  },
  {
    icon: Users,
    title: 'Reach more people',
    description: 'Upload a list, clean it up automatically, and personalize every message at scale.',
  },
  {
    icon: BarChart3,
    title: 'See what matters',
    description: 'Keep a clear pulse on every scheduled, sent, delayed, and failed message.',
  },
]

const steps = [
  { number: '01', title: 'Write once', description: 'Craft your message and choose who should receive it.' },
  { number: '02', title: 'Set the pace', description: 'Pick a start time and a thoughtful sending rhythm.' },
  { number: '03', title: 'Stay in control', description: 'Watch your inbox fill up while ReachInbox handles the rest.' },
]

export function ReachInboxLanding() {
  const [menuOpen, setMenuOpen] = useState(false)
  const [videoOpen, setVideoOpen] = useState(false)

  const scrollTo = (id: string) => {
    setMenuOpen(false)
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' })
  }

  return (
    <main className="min-h-screen overflow-hidden bg-[#f8faf8] text-[#12332a]">
      <div className="pointer-events-none absolute inset-x-0 top-0 -z-0 h-[720px] bg-[radial-gradient(circle_at_50%_0%,rgba(182,235,207,0.42),transparent_58%)]" />
      <header className="relative z-20 flex items-center justify-between gap-3 px-5 pt-5 sm:px-8 lg:px-12">
        <button className="flex shrink-0 items-center gap-2.5 rounded-full px-1.5 py-1" onClick={() => scrollTo('home')} aria-label="ReachInbox home">
          <span className="flex size-8 items-center justify-center rounded-full bg-[#b8f0cc] text-[#164b38]"><Inbox className="size-4" /></span>
          <span className="hidden text-[15px] font-semibold tracking-[-0.02em] sm:inline">ReachInbox</span>
        </button>
        <nav className="absolute left-1/2 hidden -translate-x-1/2 items-center gap-1 rounded-full border border-[#dbe9df] bg-white dark:bg-[#14271f]/85 p-1 text-[13px] font-medium text-[#658077] shadow-[0_10px_30px_rgba(39,93,63,0.08)] backdrop-blur-md dark:border-[#284b3b] dark:bg-[#14271f]/90 dark:text-[#a9c8b4] dark:shadow-[0_10px_30px_rgba(0,0,0,0.24)] md:flex" aria-label="Main navigation">
          <button onClick={() => scrollTo('home')} className="rounded-full px-4 py-2 transition-colors hover:bg-[#f3f9f4] hover:text-[#164b38]">Home</button>
          <button onClick={() => scrollTo('features')} className="rounded-full px-4 py-2 transition-colors hover:bg-[#f3f9f4] hover:text-[#164b38]">Features</button>
          <button onClick={() => scrollTo('how-it-works')} className="rounded-full px-4 py-2 transition-colors hover:bg-[#f3f9f4] hover:text-[#164b38]">How it works</button>
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <Link
            href="/login"
            className="hidden text-[13px] font-semibold text-[#164b38] transition hover:text-[#205d46] sm:inline-flex px-3 py-2"
          >
            Sign In
          </Link>
          <Link
            href="/signup"
            className="hidden shrink-0 rounded-full bg-[#164b38] px-4 py-2 text-[13px] font-semibold text-white transition-transform hover:-translate-y-0.5 sm:inline-flex sm:items-center"
          >
            Get started <ArrowRight className="ml-1 inline size-3.5" />
          </Link>
          <button className="rounded-full p-2 md:hidden" onClick={() => setMenuOpen(!menuOpen)} aria-label={menuOpen ? 'Close menu' : 'Open menu'}>{menuOpen ? <X className="size-5" /> : <Menu className="size-5" />}</button>
        </div>
        {menuOpen && (
          <div className="absolute right-5 top-16 flex w-52 flex-col gap-1 rounded-3xl border border-[#dbe9df] bg-white dark:bg-[#14271f] p-3 shadow-lg md:hidden">
            <button className="rounded-2xl px-4 py-3 text-left text-sm hover:bg-[#eff9f2]" onClick={() => scrollTo('home')}>Home</button>
            <button className="rounded-2xl px-4 py-3 text-left text-sm hover:bg-[#eff9f2]" onClick={() => scrollTo('features')}>Features</button>
            <button className="rounded-2xl px-4 py-3 text-left text-sm hover:bg-[#eff9f2]" onClick={() => scrollTo('how-it-works')}>How it works</button>
            <Link href="/login" className="rounded-2xl px-4 py-3 text-left text-sm font-semibold text-[#164b38] hover:bg-[#eff9f2]">Sign in</Link>
            <Link href="/signup" className="rounded-2xl bg-[#164b38] px-4 py-3 text-left text-sm font-semibold text-white">Get started</Link>
          </div>
        )}
      </header>

      <section id="home" className="relative z-10 mx-auto max-w-6xl px-5 pb-24 pt-20 text-center sm:px-8 sm:pt-28 lg:px-12 lg:pt-36">
        <div className="mx-auto inline-flex items-center gap-2 rounded-full border border-[#cce9d7] bg-white dark:bg-[#14271f]/70 px-3.5 py-1.5 text-[11px] font-semibold uppercase tracking-[0.13em] text-[#438064]"><Sparkles className="size-3.5" /> Thoughtful outreach, on autopilot</div>
        <h1 className="mx-auto mt-7 max-w-4xl text-balance text-5xl font-semibold leading-[0.98] tracking-[-0.065em] text-[#12372b] sm:text-7xl lg:text-[88px] dark:text-[#e8f7ed]">Your best emails, <span className="text-[#4e9c72]">right on time.</span></h1>
        <p className="mx-auto mt-7 max-w-xl text-pretty text-base leading-7 text-[#6a8479] sm:text-lg">ReachInbox makes email scheduling feel calm, clear, and completely under your control.</p>
        <div className="mt-9 flex flex-col justify-center gap-3 sm:flex-row"><button onClick={() => scrollTo('get-started')} className="rounded-full bg-[#164b38] px-6 py-3.5 text-sm font-semibold text-white shadow-[0_9px_20px_rgba(22,75,56,0.2)] transition-all hover:-translate-y-1 hover:bg-[#205d46]">Start scheduling <ArrowRight className="ml-1.5 inline size-4" /></button><button onClick={() => setVideoOpen(true)} className="rounded-full border border-[#cfe1d5] bg-white dark:bg-[#14271f] px-6 py-3.5 text-sm font-semibold text-[#315f4c] transition-colors hover:bg-[#f0f8f2]"><Play className="mr-1.5 inline size-3.5 fill-current" /> See how it works</button></div>
        <div className="relative mx-auto mt-20 max-w-4xl rounded-[28px] border border-[#d7e8dc] bg-white dark:bg-[#14271f] p-2 shadow-[0_30px_80px_rgba(39,93,63,0.14)] dark:border-[#284b3b] dark:bg-[#12231c] dark:shadow-[0_30px_80px_rgba(0,0,0,0.3)] sm:mt-24 sm:p-3">
          <div className="rounded-[21px] border border-[#e5eee7] bg-[#fbfdfb] p-4 text-left sm:p-6"><div className="flex items-center justify-between border-b border-[#e7efe9] pb-5"><div className="flex items-center gap-2"><span className="size-2 rounded-full bg-[#7acc9a]" /><span className="text-xs font-semibold text-[#264f3d]">Campaign overview</span></div><span className="rounded-full bg-[#eef8f0] px-3 py-1 text-[10px] font-medium text-[#5c8c6e]">All systems ready</span></div><div className="grid gap-4 pt-5 sm:grid-cols-[1.1fr_0.9fr]"><div className="rounded-2xl bg-[#f0f8f2] p-5"><div className="flex items-start justify-between"><div><p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#74a288]">Next up</p><p className="mt-2 text-2xl font-semibold tracking-tight text-[#194b37]">Product launch</p><p className="mt-1 text-xs text-[#709082]">48 recipients · starts in 2h 14m</p></div><div className="rounded-xl bg-white dark:bg-[#14271f] p-2.5 text-[#4aaf75]"><Send className="size-4" /></div></div><div className="mt-7 h-2 overflow-hidden rounded-full bg-[#d5ebdb]"><div className="h-full w-[68%] rounded-full bg-[#69c890]" /></div><div className="mt-2 flex justify-between text-[10px] text-[#83a694]"><span>32 sent</span><span>16 remaining</span></div></div><div className="rounded-2xl border border-[#e3eee5] bg-white dark:bg-[#14271f] p-5"><div className="flex items-center justify-between"><p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#74a288]">Today&apos;s reach</p><BarChart3 className="size-4 text-[#8acaa0]" /></div><p className="mt-3 text-3xl font-semibold tracking-tight text-[#194b37]">1,284</p><div className="mt-5 flex items-end gap-1.5" aria-label="Weekly reach chart"><span className="h-5 flex-1 rounded-t bg-[#d8efdf]" /><span className="h-8 flex-1 rounded-t bg-[#c8e9d2]" /><span className="h-7 flex-1 rounded-t bg-[#b5e2c3]" /><span className="h-11 flex-1 rounded-t bg-[#9bd6ae]" /><span className="h-9 flex-1 rounded-t bg-[#82cc9b]" /><span className="h-14 flex-1 rounded-t bg-[#64c58a]" /><span className="h-12 flex-1 rounded-t bg-[#4eaf76]" /></div></div></div></div>
          <div className="pointer-events-none absolute -right-7 top-1/3 hidden rounded-2xl border border-[#d8eadc] bg-white dark:bg-[#14271f] px-4 py-3 text-left shadow-xl sm:block"><div className="flex items-center gap-2"><span className="flex size-6 items-center justify-center rounded-full bg-[#dff5e5]"><Check className="size-3 text-[#3c9a65]" /></span><div><p className="text-[11px] font-semibold text-[#285841]">Sent with care</p><p className="text-[10px] text-[#89a395]">just now</p></div></div></div>
        </div>
      </section>

      <section id="features" className="relative z-10 border-y border-[#e2eee5] bg-white dark:bg-[#14271f]/65 px-5 py-24 dark:border-[#203e30] dark:bg-[#0f2018]/80 sm:px-8 lg:px-12"><div className="mx-auto max-w-6xl"><div className="max-w-lg"><p className="text-xs font-bold uppercase tracking-[0.18em] text-[#65a67e]">Everything in rhythm</p><h2 className="mt-4 text-4xl font-semibold tracking-[-0.045em] text-[#163f30] sm:text-5xl dark:text-[#e2f4e8]">Less inbox chaos.<br /><span className="text-[#72b58a]">More meaningful reach.</span></h2></div><div className="mt-14 grid gap-5 md:grid-cols-3">{features.map((feature) => <article key={feature.title} className="rounded-3xl border border-[#dfede2] bg-[#fbfefb] p-6 transition-all hover:-translate-y-1 hover:shadow-[0_15px_35px_rgba(43,100,67,0.08)]"><div className="flex size-11 items-center justify-center rounded-2xl bg-[#dff5e5] text-[#3c9761]"><feature.icon className="size-5" /></div><h3 className="mt-6 text-lg font-semibold tracking-[-0.02em] text-[#214d39]">{feature.title}</h3><p className="mt-2 text-sm leading-6 text-[#789186]">{feature.description}</p></article>)}</div></div></section>

      <section id="how-it-works" className="relative z-10 px-5 py-24 sm:px-8 lg:px-12"><div className="mx-auto grid max-w-6xl gap-14 lg:grid-cols-[0.8fr_1.2fr] lg:items-center"><div><p className="text-xs font-bold uppercase tracking-[0.18em] text-[#65a67e]">A better way to send</p><h2 className="mt-4 text-4xl font-semibold tracking-[-0.05em] text-[#163f30] sm:text-5xl dark:text-[#e2f4e8]">Simple by design.<br />Powerful by default.</h2><p className="mt-5 max-w-md text-sm leading-7 text-[#789186]">No complicated sequences or mysterious settings. Just a clear path from idea to inbox.</p></div><div className="flex flex-col">{steps.map((step, index) => <div key={step.number} className="flex gap-5 border-b border-[#dcebe0] py-6 first:pt-0 last:border-0"><span className="text-sm font-semibold text-[#8bc8a0]">{step.number}</span><div><h3 className="font-semibold text-[#244f3c]">{step.title}</h3><p className="mt-1 text-sm text-[#789186]">{step.description}</p></div><ChevronDown className={`ml-auto mt-1 size-4 text-[#b8d8c1] ${index === steps.length - 1 ? 'hidden' : ''}`} /></div>)}</div></div></section>

      <section id="get-started" className="relative z-10 px-5 pb-24 sm:px-8 lg:px-12"><div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-8 rounded-[32px] bg-[#164b38] px-7 py-10 text-white sm:px-12 sm:py-14 md:flex-row md:items-center"><div><p className="text-xs font-bold uppercase tracking-[0.18em] text-[#a4dcb7]">Your inbox, your rhythm</p><h2 className="mt-3 max-w-lg text-3xl font-semibold tracking-[-0.04em] sm:text-4xl">Make every send feel intentional.</h2></div><Link href="/signup" className="shrink-0 rounded-full bg-[#b8f0cc] px-6 py-3.5 text-sm font-semibold text-[#164b38] transition-transform hover:-translate-y-1">Get ReachInbox <ArrowRight className="ml-1.5 inline size-4" /></Link></div></section>

      <footer className="border-t border-[#e0ece3] px-5 py-7 sm:px-8 lg:px-12"><div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 text-xs text-[#82988b] sm:flex-row"><div className="flex items-center gap-2 font-semibold text-[#315f4c]"><span className="flex size-6 items-center justify-center rounded-full bg-[#c9efd4]"><Inbox className="size-3" /></span> ReachInbox</div><p>Thoughtful outreach, on autopilot.</p><p>© 2024 ReachInbox</p></div></footer>

      {videoOpen && <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#092419]/60 p-5 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="How ReachInbox works" onClick={() => setVideoOpen(false)}><div className="w-full max-w-lg rounded-3xl bg-white dark:bg-[#14271f] p-7 shadow-2xl" onClick={(event) => event.stopPropagation()}><div className="flex items-center justify-between"><div><p className="text-xs font-bold uppercase tracking-[0.16em] text-[#65a67e]">A calm workflow</p><h2 className="mt-2 text-2xl font-semibold text-[#163f30]">From draft to sent.</h2></div><button onClick={() => setVideoOpen(false)} className="rounded-full p-2 text-[#779186] hover:bg-[#eff9f2]" aria-label="Close dialog"><X className="size-5" /></button></div><div className="mt-7 rounded-2xl bg-[#eff9f2] p-6"><div className="flex items-center gap-3"><span className="flex size-10 items-center justify-center rounded-full bg-[#c8eed3] text-[#39865a]"><Clock3 className="size-5" /></span><div><p className="font-semibold text-[#244f3c]">Choose your moment</p><p className="mt-1 text-sm text-[#719084]">Set a pace that feels human.</p></div></div><div className="my-5 h-px bg-[#d7ebdc]" /><div className="flex items-center gap-3"><span className="flex size-10 items-center justify-center rounded-full bg-[#c8eed3] text-[#39865a]"><Send className="size-5" /></span><div><p className="font-semibold text-[#244f3c]">Let ReachInbox handle it</p><p className="mt-1 text-sm text-[#719084]">Every email, right on time.</p></div></div></div><button onClick={() => setVideoOpen(false)} className="mt-6 w-full rounded-full bg-[#164b38] py-3 text-sm font-semibold text-white">Got it</button></div></div>}
    </main>
  )
}
