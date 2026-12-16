import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Home, Wallet, CreditCard, TrendingUp, Settings, LogOut, Sun, Moon } from 'lucide-react'
import './style.css'

const COLORS = ['#22c55e', '#8b5cf6', '#f97316', '#3b82f6', '#ec4899', '#eab308', '#14b8a6', '#ef4444', '#84cc16', '#a16207']
const CUR = ['PLN', 'USD', 'EUR', 'JPY']
const PAGES = [['home', 'Home', Home], ['incomes', 'Przychody', Wallet], ['expenses', 'Wydatki', CreditCard], ['tx', 'Inwestycje', TrendingUp], ['settings', 'Ustawienia', Settings]]
const full = (n, c) => new Intl.NumberFormat('pl-PL', { style: 'currency', currency: c, maximumFractionDigits: 2 }).format(n)
const BIG = [[1e12, 'bln'], [1e9, 'mld'], [1e6, 'mln']]
const fmt = (n, c) => {
  const big = BIG.find(([v]) => Math.abs(n) >= v * 0.99995)
  if (!big) return full(n, c)
  const symbol = new Intl.NumberFormat('pl-PL', { style: 'currency', currency: c }).formatToParts(0).find(p => p.type === 'currency').value
  return `${(n / big[0]).toLocaleString('pl-PL', { maximumFractionDigits: 1 })}\u00a0${big[1]}\u00a0${symbol}`
}

async function api(url, method = 'GET', body) {
  const r = await fetch('/api/' + url, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) })
  const j = await r.json()
  if (!r.ok) throw Object.assign(new Error(j.error), { status: r.status })
  return j
}

function Login({ done }) {
  const [mode, setMode] = useState('login'), [err, setErr] = useState('')
  const send = async e => {
    e.preventDefault()
    try { await api(mode, 'POST', Object.fromEntries(new FormData(e.target))); done() }
    catch (x) { setErr(x.message) }
  }
  return <form className="panel login" onSubmit={send}>
    <strong className="brand">FinHelp</strong>
    <h1>{mode === 'login' ? 'Zaloguj się' : 'Załóż konto'}</h1>
    <input name="name" placeholder="Nick" autoComplete="username" required />
    <input name="pass" type="password" placeholder="Hasło (min. 8 znaków)" required />
    {mode === 'register' && <small>Zapamiętaj hasło. Bez niego nie da się odzyskać danych.</small>}
    {err && <p className="bad">{err}</p>}
    <button>{mode === 'login' ? 'Zaloguj' : 'Utwórz konto'}</button>
    <button type="button" className="link" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setErr('') }}>
      {mode === 'login' ? 'Nie mam konta' : 'Mam już konto'}</button>
  </form>
}

function Donut({ title, items, money, list }) {
  const color = n => { const x = list.find(x => (x.symbol || x.name) === n); return x ? COLORS[x.color % COLORS.length] : '#94a3b8' }
  const total = items.reduce((a, i) => a + i[1], 0)
  let off = 0
  return <section>
    <h2>{title}</h2>
    <div className="donut">
      <svg viewBox="0 0 42 42"><circle className="track" cx="21" cy="21" r="15.9155" />
        {total > 0 && items.map(([n, v], i) => {
          const p = v / total * 100, el = <circle key={n} cx="21" cy="21" r="15.9155" stroke={color(n)} strokeDasharray={`${p} ${100 - p}`} strokeDashoffset={25 - off}><title>{n}</title></circle>
          off += p; return el })}
      </svg>
      <div>{money(total)}</div>
    </div>
    {!total && <small>Jeszcze nic tu nie ma.</small>}
    {items.map(([n, v], i) => <div className="row" key={n}><i style={{ background: color(n) }} /><span>{n} <small>{Math.round(v / total * 100)}%</small></span>{money(v)}</div>)}
  </section>
}

function Line({ history, money }) {
  const e = Object.entries(history).sort().slice(-90), v = e.map(x => x[1].total)
  const min = Math.min(...v), span = Math.max(...v) - min || 1
  const pts = v.map((y, i) => `${v.length > 1 ? i / (v.length - 1) * 300 : 150},${90 - (y - min) / span * 80}`).join(' ')
  return <section className="wide">
    <h2>Stan konta na koniec dnia</h2>
    <svg viewBox="-4 0 308 100" className="line"><polyline points={pts} />{v.length === 1 && <circle cx="150" cy="90" r="3" />}</svg>
    {e.slice(-7).reverse().map(([d, x]) => <div className="row" key={d}><span>{d}</span>{money(x.total)}</div>)}
  </section>
}


function Trade({ s, submit }) {
  const blank = { type: 'buy', symbol: '', label: '', qty: '', price: '', fee: '', date: s.today, auto: true, cash: true }
  const [f, set] = useState(blank), [text, setText] = useState(''), [found, setFound] = useState([]), [msg, setMsg] = useState('')
  const up = o => set(x => ({ ...x, ...o }))
  const bind = k => ({ value: f[k], onChange: e => up({ [k]: e.target.value }) })
  const owned = s.portfolio.positions, pos = owned.find(p => p.symbol === f.symbol)
  const nameOf = sym => s.tx.find(t => t.symbol === sym)?.label || sym
  useEffect(() => {
    setFound([]); setMsg('')
    if (f.type !== 'buy' || f.symbol || text.length < 2) return
    let live = true
    const t = setTimeout(() => api('search?q=' + encodeURIComponent(text))
      .then(r => { if (live) { setFound(r); if (!r.length) setMsg('Brak wyników') } }).catch(e => live && setMsg(e.message)), 350)
    return () => { live = false; clearTimeout(t) }
  }, [text, f.symbol, f.type])
  return <form className="panel" onSubmit={async e => { e.preventDefault(); if (!f.symbol) return setMsg('Wybierz spółkę z listy'); if (await submit(f)) { set(blank); setText('') } }}>
    <div className="seg">{[['buy', 'Kup'], ['sell', 'Sprzedaj']].map(([v, l]) => <button type="button" key={v} className={f.type === v ? 'on' : ''} onClick={() => { set({ ...blank, type: v }); setText('') }}>{l}</button>)}</div>
    {f.type === 'buy' ? <>
      <input value={text} placeholder="Nazwa firmy, np. Nvidia" onChange={e => { setText(e.target.value); up({ symbol: '' }) }} />
      {found.map(x => <button type="button" className="hit" key={x.symbol} onClick={() => { up({ symbol: x.symbol, label: x.name }); setText(`${x.name} (${x.symbol}, ${x.exchange})`) }}>{x.name}<small>{x.symbol}, {x.exchange}</small></button>)}
    </> : <select value={f.symbol} required onChange={e => up({ symbol: e.target.value, label: nameOf(e.target.value), qty: '' })}>
      <option value="">{owned.length ? 'Wybierz pozycję' : 'Nie masz jeszcze akcji'}</option>
      {owned.map(p => <option key={p.symbol} value={p.symbol}>{nameOf(p.symbol)}: {p.qty} szt.</option>)}</select>}
    {msg && <small>{msg}</small>}
    <input {...bind('qty')} type="number" step="any" min="0.00000001" max={f.type === 'sell' ? pos?.qty : undefined} placeholder={f.type === 'sell' && pos ? `Ilość (masz ${pos.qty})` : 'Ilość'} required />
    <input {...bind('fee')} type="number" step="any" min="0" placeholder="Prowizja w walucie notowań (opcjonalnie)" />
    <label><input type="checkbox" checked={f.auto} onChange={e => up({ auto: e.target.checked })} /> Aktualna cena z rynku</label>
    {!f.auto && <><input {...bind('price')} type="number" step="any" min="0" placeholder="Cena za sztukę w walucie notowań" required />
      <input {...bind('date')} type="date" max={s.today} required /></>}
    <label><input type="checkbox" checked={f.cash} onChange={e => up({ cash: e.target.checked })} /> Uwzględnij transakcję w saldzie gotówki
      <small className="block">Zakup odejmuje gotówkę, sprzedaż ją dodaje. Odznacz dla akcji, które już miałeś.</small></label>
    <button>{f.type === 'buy' ? 'Kup' : 'Sprzedaj'}</button>
  </form>
}

function Add({ list, s, submit }) {
  const [f, set] = useState({ type: 'uop', young: false, pit2: true, sick: false, currency: 'PLN', cycle: 'monthly', from: s.today, name: '', amount: '' })
  const bind = k => ({ value: f[k], onChange: e => set({ ...f, [k]: e.target.value }) })
  const box = (k, label) => <label><input type="checkbox" checked={f[k]} onChange={e => set({ ...f, [k]: e.target.checked })} /> {label}</label>
  return <form className="panel" onSubmit={async e => { e.preventDefault(); if (await submit(f)) set({ ...f, name: '', amount: '' }) }}>
      <h2>{list === 'incomes' ? 'Dodaj przychód' : 'Dodaj wydatek'}</h2>
      <input {...bind('name')} placeholder={list === 'incomes' ? 'Osoba, np. Ania' : 'Nazwa, np. Wynajem'} required />
      <input {...bind('amount')} type="number" step="any" min="0" placeholder={list === 'incomes' ? (f.type === 'netto' ? 'Kwota netto miesięcznie' : 'Kwota brutto miesięcznie') : 'Kwota'} required />
      {list === 'incomes' && <><small>Przychody podajesz brutto (B2B: bez VAT). Wykresy i saldo pokazują netto.</small>
        <select {...bind('type')}><option value="uop">Umowa o pracę</option><option value="zlecenie">Umowa zlecenie</option><option value="dzielo">Umowa o dzieło</option><option value="skala">B2B, skala 12/32%</option><option value="liniowy">B2B, liniowy 19%</option><option value="netto">Inne: kwota już netto</option></select>
        {(f.type === 'uop' || f.type === 'zlecenie') && box('young', 'Mam mniej niż 26 lat (ulga dla młodych)')}
        {['uop', 'zlecenie', 'dzielo', 'skala'].includes(f.type) && box('pit2', 'Złożone PIT-2 (ulga 300 zł miesięcznie)')}
        {['zlecenie', 'skala', 'liniowy'].includes(f.type) && box('sick', 'Dobrowolna składka chorobowa')}</>}
      <select {...bind('currency')}>{CUR.map(c => <option key={c}>{c}</option>)}</select>
      {list === 'expenses' && <select {...bind('cycle')}><option value="monthly">Co miesiąc</option><option value="yearly">Raz w roku</option></select>}
      <label>Pierwsza wpłata lub płatność<input {...bind('from')} type="date" required /></label>
    <button>Zapisz</button>
  </form>
}

function App() {
  const [s, setS] = useState(null), [auth, setAuth] = useState(true), [page, setPage] = useState('home'), [err, setErr] = useState('')
  const [theme, setTheme] = useState(() => localStorage.getItem('theme') || 'dark')
  useEffect(() => { document.documentElement.dataset.theme = theme; localStorage.setItem('theme', theme) }, [theme])
  const run = async (...a) => {
    try { setS(await api(...a)); setErr(''); setAuth(true); return true }
    catch (e) { if (e.status === 401) { setS(null); setAuth(false) } else setErr(e.message); return false }
  }
  const load = () => run('state')
  useEffect(() => { load(); const t = setInterval(load, 60000); return () => clearInterval(t) }, [])
  useEffect(() => {
    if (!s?.name) return
    let t
    const reset = () => { clearTimeout(t); t = setTimeout(async () => { await api('logout', 'POST').catch(() => {}); setS(null); setAuth(false) }, 15 * 60000) }
    const events = ['pointerdown', 'pointermove', 'keydown', 'scroll']
    events.forEach(e => addEventListener(e, reset)); reset()
    return () => { clearTimeout(t); events.forEach(e => removeEventListener(e, reset)) }
  }, [s?.name])
  if (!auth) return <Login done={load} />
  if (!s) return <p className="login">{err || 'Ładowanie…'}</p>

  const pln = (a, c) => a * s.rates[c]
  const main = s.main || 'PLN'
  const zl = v => fmt(v / s.rates[main], main)
  const money = v => <b title={full(v / s.rates[main], main)}>{zl(v)}{s.second !== main && <small> / {fmt(v / s.rates[s.second], s.second)}</small>}</b>
  const live = x => !x.to || x.to > s.today
  const monthly = x => pln(x.net ?? x.amount, x.currency) / (x.cycle === 'yearly' ? 12 : 1)
  const group = list => Object.entries(s[list].filter(live).reduce((o, x) => ({ ...o, [x.name]: (o[x.name] || 0) + monthly(x) }), {}))
  const sum = list => group(list).reduce((a, x) => a + x[1], 0)

  const { positions, sales, gain, loss, open, total } = s.portfolio
  const total_ = (list, k) => s[list].reduce((a, i) => a + i[k], list === 'expenses' ? s.invested[k] : 0)
  const withInv = (list, items) => list === 'expenses' && s.invested.month ? [...items, ['Inwestycje (zakupy w tym miesiącu)', s.invested.month]] : items
  const TAX = [['emerytalna', 'Emerytalna (ZUS)', 'na przyszłą emeryturę'], ['rentowa', 'Rentowa (ZUS)', 'na renty z tytułu niezdolności do pracy i renty rodzinne'], ['chorobowa', 'Chorobowa (ZUS)', 'na zasiłek chorobowy i macierzyński'], ['wypadkowa', 'Wypadkowa (ZUS)', 'na świadczenia po wypadkach przy pracy'], ['fp', 'Fundusz Pracy i Solidarnościowy', 'na aktywizację bezrobotnych i wsparcie osób z niepełnosprawnościami'], ['zdrowotna', 'Zdrowotna (NFZ)', 'na publiczną opiekę zdrowotną'], ['pit', 'Podatek PIT', 'do budżetu państwa i samorządów']]
  const tone = v => v < 0 ? 'bad' : 'good'
  const stat = (label, v, cls = '') => <div className="stat"><small>{label}</small><span className={cls}>{money(v)}</span></div>
  const rows = list => <section className="wide"><h2>Historia</h2>
    {!s[list].length && <small>Dodaj pierwszy wpis w formularzu.</small>}
    {[...s[list]].reverse().map(x => <div className="row" key={x.id}>
      <span>{x.symbol ? `${x.type === 'buy' ? 'Kupno' : 'Sprzedaż'}: ${x.label || x.symbol}` : x.name}
        <small>{x.symbol ? `${x.date}, ${x.qty} × ${x.price.toFixed(2)} ${x.currency}, prowizja ${x.fee || 0}` : `od ${x.from}${x.to ? ' do ' + x.to : ''}${x.type && x.type !== 'netto' ? `, brutto ${fmt(x.amount, x.currency)}, obok netto` : ''}${x.cycle === 'yearly' ? `, rocznie ${fmt(x.amount, x.currency)}` : ''}`}</small></span>
      {money(x.symbol ? x.qty * x.price * (x.rate || s.rates[x.currency]) : monthly(x))}
      {!x.symbol && live(x) && <button className="link" onClick={() => run(`${list}/${x.id}?end=1`, 'DELETE')}>Zakończ</button>}
      <button className="link bad" onClick={() => confirm('Usunąć wpis? Stan konta zostanie przeliczony.') && run(`${list}/${x.id}`, 'DELETE')}>Usuń</button>
    </div>)}
  </section>
  const nav = ([id, label, Icon]) => <button key={id} className={(page === id ? 'on ' : '') + id} onClick={() => { setPage(id); setErr('') }}><Icon size={19} /><span>{label}</span></button>

  return <>
    <button className="theme" aria-label="Zmień motyw" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>{theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}</button>
    <nav>
      <strong className="brand">FinHelp</strong>
      {PAGES.map(nav)}
      <button className="out" onClick={async () => { await api('logout', 'POST'); setS(null); setAuth(false) }}><LogOut size={19} /><span>Wyloguj</span></button>
    </nav>
    <main className={page === 'tx' || page === 'settings' ? 'center' : ''}>
      <header><h1>{page === 'home' ? `Cześć, ${s.name}!` : PAGES.find(p => p[0] === page)[1]}</h1>
        {s.second !== main && <small>1 {s.second} = {zl(s.rates[s.second])}</small>}</header>
      {err && <p className="bad">{err}</p>}
      {page === 'home' && <div className="grid">
        <div className="wide hero"><small>Twój majątek</small><strong>{money(s.now.total)}</strong>{stat('Stan konta (gotówka)', s.now.cash)}{stat('Inwestycje', s.now.invest)}</div>
        {[['incomes', 'Przychody'], ['expenses', 'Wydatki']].map(([l, t]) => <Donut key={l} list={s[l]} title={`${t} w tym miesiącu`} items={withInv(l, Object.entries(s[l].reduce((o, x) => x.month ? { ...o, [x.name]: (o[x.name] || 0) + x.month } : o, {})))} money={money} />)}
        <Line history={s.history} money={money} />
      </div>}
      {(page === 'incomes' || page === 'expenses') && <div className="grid">
        <Add key={page} list={page} s={s} submit={f => run(page, 'POST', f)} />
        <div>{stat('W tym miesiącu', total_(page, 'month'))}{stat('Łącznie do dziś', total_(page, 'total'))}{stat('Średnio na miesiąc', sum(page))}
          <Donut list={s[page]} title={page === 'incomes' ? 'Źródła przychodów' : 'Największe wydatki'} items={withInv(page, group(page)).sort((a, b) => b[1] - a[1])} money={money} /></div>
        {page === 'incomes' && s.tax.brutto > 0 && <section className="wide panel"><h2>Brutto a netto w tym miesiącu</h2>
          {stat('Brutto', s.tax.brutto)}
          {TAX.filter(([k]) => s.tax[k]).map(([k, label, what]) => <div className="row" key={k}><span>{label}<small>{what}</small></span>{money(s.tax[k])}</div>)}
          {stat('Na rękę (netto)', s.tax.netto, 'good')}
          <small>Szacunek według stawek z 2026 r., osobno dla każdego źródła. Bez PPK, VAT, kosztów firmy i ulg innych niż wymienione. B2B: pełny ZUS. Pokazane są tylko składki potrącane z Twojej kwoty, nie te, które dopłaca pracodawca.</small></section>}
        {rows(page)}</div>}
      {page === 'tx' && <div className="stack">
        <Trade s={s} submit={f => run('tx', 'POST', f)} />
        <Donut list={s.tx} title="Portfel" items={positions.map(p => [p.symbol, p.value])} money={money} />
        <section><h2>Otwarte pozycje</h2><small>Notowania Yahoo Finance mogą być opóźnione.</small>
          {positions.map(p => <div className="row" key={p.symbol}><span>{p.symbol}: {p.qty} szt.<small>{p.stale ? 'Brak notowania, pokazana cena ostatniej transakcji' : `Notowanie z ${new Date(p.time * 1000).toLocaleString('pl-PL')}`}, koszt {zl(p.cost)}</small></span>
            {money(p.value)}<span className={tone(p.value - p.cost)}>{zl(p.value - p.cost)}</span></div>)}</section>
        {rows('tx')}
        <section><h2>Sprzedane akcje</h2>{sales.map(x => <div className="row" key={x.id}><span>{x.symbol}: {x.qty} szt.<small>{x.date}</small></span><span className={tone(x.result)}>{money(x.result)}</span></div>)}</section>
        <section className="panel"><h2>Wynik inwestowania</h2>
          {stat('Aktualna wartość portfela', s.now.invest)}{stat('Zrealizowany zysk', gain, 'good')}{stat('Zrealizowana strata', loss, 'bad')}{stat('Niezrealizowany wynik', open, tone(open))}{stat('Całkowity wynik od początku', total, tone(total))}</section>
      </div>}
      {page === 'settings' && <div className="stack">
        {[['settings', 'Finanse', <>
          <label>Główna waluta (w niej widzisz wszystkie kwoty)<select name="main" defaultValue={s.main || 'PLN'}>{CUR.map(c => <option key={c}>{c}</option>)}</select></label>
          <label>Stan konta na start<input name="amount" type="number" step="any" defaultValue={s.start.amount} /></label>
          <label>Waluta kwoty początkowej<select name="currency" defaultValue={s.start.currency}>{CUR.map(c => <option key={c}>{c}</option>)}</select></label>
          <label>Druga waluta, pokazywana obok głównej<select name="second" defaultValue={s.second}>{CUR.map(c => <option key={c}>{c}</option>)}</select></label></>],
        ['account', 'Profil i bezpieczeństwo', <>
          <label>Nick<input name="name" defaultValue={s.name} required /></label>
          <label>Nowe hasło (puste = bez zmiany)<input name="pass" type="password" autoComplete="new-password" /></label>
          <label>Obecne hasło<input name="old" type="password" autoComplete="current-password" required /></label></>]].map(([url, title, fields]) =>
          <form className="panel" key={url} onSubmit={async e => { e.preventDefault(); const el = e.target; if (await run(url, 'POST', Object.fromEntries(new FormData(el)))) alert('Zapisano') }}>
            <h2>{title}</h2>{fields}<button>Zapisz</button></form>)}
      </div>}
    </main>
  </>
}
createRoot(document.getElementById('root')).render(<App />)
