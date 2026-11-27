import Link from 'next/link';
import { ArrowRight, CheckCircle2, CircleAlert, FileSearch, Radar, ShieldCheck } from 'lucide-react';

export default function LandingPage() {
  return <div className="bg-research text-ink-950">
    <section className="landing-hero">
      <div className="landing-hero-grid" aria-hidden="true" />
      <div className="relative mx-auto grid min-h-[calc(100svh-4rem)] max-w-7xl items-center gap-14 px-4 py-16 sm:px-6 lg:grid-cols-[minmax(0,.82fr)_minmax(520px,1.18fr)] lg:px-8">
        <div>
          <p className="eyebrow text-signal">Live market intake</p>
          <h1 className="mt-5 max-w-3xl text-balance text-5xl font-semibold leading-[.98] tracking-[-0.055em] text-white sm:text-6xl">Follow the money. See the demand.</h1>
          <p className="mt-6 max-w-xl text-lg leading-8 text-slate-300">Ventro scrapes filings, funding rounds, and market chatter around the clock, filters the noise, and routes only what matters to your desk: where capital is flowing, and what the market is asking for.</p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row"><Link href="/signup" className="landing-primary">Open your desk <ArrowRight className="h-4 w-4" /></Link><Link href="/login" className="landing-secondary">Sign in</Link></div>
          <p className="mt-5 text-xs text-slate-400">No card required for eligible verified students. Payments are not enabled.</p>
        </div>

        <div className="landing-intelligence" aria-label="Ventro intelligence preview">
          <div className="border-b border-white/10 px-5 py-4"><p className="flex items-center gap-2 text-xs text-slate-300"><span className="status-dot" /> Intake runs on a published-data cadence — filings, news, funding signals</p></div>
          <div className="grid gap-px bg-white/10 md:grid-cols-2">
            <article className="bg-bg-secondary p-5"><p className="answer-kicker">Where are investors investing?</p><h2 className="mt-4 text-2xl font-semibold leading-tight text-white">Capital flows ranked by fresh investor activity — sectors and geographies, not hype cycles.</h2><div className="mt-7 flex items-center gap-3 text-xs text-slate-300"><CheckCircle2 className="h-4 w-4 text-signal" /> Round evidence · source coverage · prior-window baseline</div></article>
            <article className="bg-bg-secondary p-5"><p className="answer-kicker">What are they demanding?</p><h2 className="mt-4 text-2xl font-semibold leading-tight text-white">Demand watch tracks rising product and category signals straight from market chatter.</h2><div className="mt-7 flex items-center gap-3 text-xs text-slate-300"><Radar className="h-4 w-4 text-signal" /> Stated thesis · observed themes · counter-signals</div></article>
          </div>
          <div className="bg-research p-5 text-ink-950"><div className="flex items-center justify-between border-b border-rule pb-4"><div><p className="eyebrow text-signal">Research contract</p><h3 className="mt-1 text-xl font-semibold">Every conclusion keeps its trail.</h3></div><FileSearch className="h-6 w-6 text-signal" /></div><div className="grid gap-4 pt-5 sm:grid-cols-3"><ContractPoint title="Published evidence" text="Exact citations and original links." /><ContractPoint title="Honest limits" text="Coverage, conflicts, and stale states." /><ContractPoint title="Reproducible" text="Window, sample, baseline, methodology." /></div></div>
        </div>
      </div>
    </section>

    <section className="border-b border-rule"><div className="mx-auto grid max-w-7xl gap-px bg-rule px-0 md:grid-cols-3"><ValueStrip icon={<ShieldCheck />} title="Evidence before narrative" text="Claims publish only after provenance and verification gates pass." /><ValueStrip icon={<Radar />} title="Signals, not predictions" text="Patterns expose sample, baseline, sensitivity, and counterexamples." /><ValueStrip icon={<CircleAlert />} title="Unknown stays unknown" text="Ventro does not invent valuations, revenue, customers, or deal amounts." /></div></section>

    <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8"><div className="grid gap-12 lg:grid-cols-[.8fr_1.2fr]"><div><p className="eyebrow text-signal">The intake pipeline</p><h2 className="mt-3 text-4xl font-semibold tracking-[-0.04em]">From raw scrape to your desk in three moves.</h2><p className="mt-5 max-w-lg leading-7 text-ink-600">Collectors sweep filings, news and funding signals into object storage around the clock. A rigorous filtering and sorting pass keeps only defensible signals, normalized into Postgres. Your dashboard then ranks the flow against theses you saved — so the two questions that matter answer themselves.</p></div><ol className="divide-y divide-rule border-y border-rule"><ResearchStep number="01" title="Collect everything, dump it raw" text="Filings, deduplicated AI news, funding events, and demand chatter land in Cloudflare storage with source history intact." /><ResearchStep number="02" title="Filter, sort, normalize" text="Provenance and verification gates strip noise and conflicts before anything reaches the database." /><ResearchStep number="03" title="Read your own desk" text="Capital flows, demand watch, and your watchlist — ranked by the theses you care about." /></ol></div></section>

    <section className="bg-bg-primary px-4 py-16 text-white sm:px-6"><div className="mx-auto flex max-w-5xl flex-col items-start justify-between gap-8 md:flex-row md:items-center"><div><p className="eyebrow text-signal">Built for aspiring student founders</p><h2 className="mt-3 text-3xl font-semibold tracking-[-0.03em]">Enter the market with a research trail, not a hunch.</h2></div><Link href="/signup" className="landing-primary">Create your workspace <ArrowRight className="h-4 w-4" /></Link></div></section>
  </div>;
}

function ContractPoint({ title, text }: { title: string; text: string }) {
  return <div><h4 className="text-sm font-semibold">{title}</h4><p className="mt-1 text-xs leading-5 text-ink-500">{text}</p></div>;
}

function ValueStrip({ icon, title, text }: { icon: React.ReactNode; title: string; text: string }) {
  return <article className="bg-research px-6 py-8"><div className="h-5 w-5 text-signal">{icon}</div><h3 className="mt-5 text-lg font-semibold">{title}</h3><p className="mt-2 text-sm leading-6 text-ink-600">{text}</p></article>;
}

function ResearchStep({ number, title, text }: { number: string; title: string; text: string }) {
  return <li className="grid grid-cols-[3.5rem_1fr] gap-4 py-6"><span className="font-numeric text-sm text-signal">{number}</span><div><h3 className="text-xl font-semibold">{title}</h3><p className="mt-2 text-sm leading-6 text-ink-600">{text}</p></div></li>;
}
