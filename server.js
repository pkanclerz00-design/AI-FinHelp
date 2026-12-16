import express from 'express'
import { calc } from './tax.js'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

process.chdir(path.dirname(fileURLToPath(import.meta.url)))
const FILE = 'baza.json', CUR = ['PLN', 'USD', 'EUR', 'JPY']
const db = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE)) : { users: [], rates: { PLN: 1 } }
const open = new Map(), sessions = new Map(), cache = new Map(), fails = new Map()

const day = (d = new Date()) => d.toLocaleDateString('sv-SE')
const scrypt = (p, s) => new Promise((ok, no) => crypto.scrypt(p, s, 64, (e, k) => e ? no(e) : ok(k)))
function encrypt(data, key) {
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key, iv)
  const body = Buffer.concat([c.update(JSON.stringify(data)), c.final()])
  return [iv, c.getAuthTag(), body].map(b => b.toString('base64')).join('.')
}
function decrypt(text, key) {
  const [iv, tag, body] = text.split('.').map(x => Buffer.from(x, 'base64'))
  const d = crypto.createDecipheriv('aes-256-gcm', key, iv).setAuthTag(tag)
  return JSON.parse(Buffer.concat([d.update(body), d.final()]))
}
const writeDb = () => {
  // jedna kopia zapasowa dziennie: stan sprzed pierwszego zapisu danego dnia
  const backup = 'baza.kopia.json'
  if (fs.existsSync(FILE) && (!fs.existsSync(backup) || day(fs.statSync(backup).mtime) !== day())) {
    fs.copyFileSync(FILE, backup); fs.chmodSync(backup, 0o600); fs.utimesSync(backup, new Date(), new Date())
  }
  fs.writeFileSync(FILE + '.tmp', JSON.stringify(db, null, 1), { mode: 0o600 }); fs.renameSync(FILE + '.tmp', FILE)
}
if (fs.existsSync(FILE)) fs.chmodSync(FILE, 0o600)
function save(name) {
  const u = open.get(name); if (!u) return
  db.users.find(x => x.name === name).data = encrypt(u.data, u.key); writeDb()
}

async function quote(symbol) {
  const hit = cache.get(symbol)
  if (hit && Date.now() - hit.at < 60000) return hit
  const r = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=2y&interval=1d`,
    { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(8000) })
  const x = (await r.json()).chart?.result?.[0]
  if (!x?.meta?.regularMarketPrice) throw new Error('Nie znaleziono notowań: ' + symbol)
  const closes = {}
  x.timestamp?.forEach((t, i) => { const c = x.indicators.quote[0].close[i]; if (c) closes[day(new Date(t * 1000))] = c })
  const q = { at: Date.now(), time: x.meta.regularMarketTime, price: x.meta.regularMarketPrice, currency: x.meta.currency, closes }
  cache.set(symbol, q); return q
}
async function rates() {
  await Promise.all(CUR.slice(1).map(async c => { try { db.rates[c] = (await quote(c + 'PLN=X')).price } catch {} }))
  return db.rates
}

function dates(item, until, yearly) {
  const out = [], from = new Date(item.from + 'T12:00'), end = item.to && item.to < until ? item.to : until
  for (let i = 0; i < 1200; i += yearly ? 12 : 1) {
    const y = from.getFullYear(), m = from.getMonth() + i
    const d = day(new Date(y, m, Math.min(item.day, new Date(y, m + 1, 0).getDate()), 12))
    if (d > end) break
    if (d >= item.from) out.push(d)
  }
  return out
}
const holdings = (tx, until) => tx.filter(t => t.date <= until).reduce((h, t) => {
  h[t.symbol] = (h[t.symbol] || 0) + (t.type === 'buy' ? t.qty : -t.qty); return h }, {})

function valueAt(data, date, fx, price) {
  const pln = (a, c) => a * (fx[c] || 0)
  let cash = pln(data.start.amount, data.start.currency)
  for (const i of data.incomes) for (const d of dates(i, date)) cash += calc(i, d, pln(i.amount, i.currency)).netto
  for (const e of data.expenses) cash -= dates(e, date, e.cycle === 'yearly').length * pln(e.amount, e.currency)
  for (const t of data.tx) if (t.cash && t.date <= date) cash += ((t.type === 'buy' ? -1 : 1) * t.qty * t.price - (t.fee || 0)) * (t.rate || fx[t.currency])
  let invest = 0
  for (const [s, q] of Object.entries(holdings(data.tx, date))) if (q > 1e-9) { const p = price(s, date); invest += pln(q * p.price, p.currency) }
  return { cash, invest, total: cash + invest }
}

const round = n => Math.round((n + Number.EPSILON) * 100) / 100
function portfolio(tx, fx, prices) {
  const lots = {}, sales = []
  for (const t of tx) {
    const l = lots[t.symbol] ||= [], k = t.rate || fx[t.currency]
    if (t.type === 'buy') { l.push({ qty: t.qty, unit: (t.qty * t.price + (t.fee || 0)) * k / t.qty }); continue }
    let left = t.qty, cost = 0
    while (left > 1e-9 && l.length) {
      const q = Math.min(left, l[0].qty); cost += q * l[0].unit; left -= q; l[0].qty -= q
      if (l[0].qty < 1e-9) l.shift()
    }
    sales.push({ id: t.id, symbol: t.symbol, qty: t.qty, date: t.date, result: round((t.qty * t.price - (t.fee || 0)) * k - cost) })
  }
  const positions = Object.entries(lots).map(([symbol, l]) => {
    const qty = l.reduce((a, x) => a + x.qty, 0), p = prices[symbol]
    return { symbol, qty: Number(qty.toFixed(8)), cost: round(l.reduce((a, x) => a + x.qty * x.unit, 0)), value: round(qty * p.price * fx[p.currency]), stale: p.stale, time: p.time }
  }).filter(p => p.qty > 0)
  const add = a => round(a.reduce((x, y) => x + y, 0))
  const gain = add(sales.map(x => Math.max(x.result, 0))), loss = add(sales.map(x => Math.min(x.result, 0))), open = add(positions.map(p => p.value - p.cost))
  return { sales, positions, gain, loss, open, total: round(gain + loss + open) }
}

function paint(list, key) {
  const map = new Map(list.filter(x => x.color >= 0).map(x => [x[key], x.color]))
  for (const x of list) {
    if (!map.has(x[key])) { let i = 0; const used = new Set(map.values()); while (used.has(i)) i++; map.set(x[key], i) }
    x.color = map.get(x[key])
  }
}

async function state(name) {
  const { data } = open.get(name), fx = await rates(), prices = {}
  if (CUR.some(c => !fx[c])) throw new Error('Brak kursów walut. Sprawdź internet i spróbuj ponownie.')
  for (const s of new Set(data.tx.map(t => t.symbol))) {
    try { prices[s] = await quote(s) }
    catch { const t = data.tx.filter(t => t.symbol === s).at(-1); prices[s] = { price: t.price, currency: t.currency, closes: {}, stale: true } }
  }
  const at = (s, date) => {
    const p = prices[s], k = Object.keys(p.closes).filter(d => d <= date).at(-1)
    return { currency: p.currency, price: date === day() || !k ? p.price : p.closes[k] }
  }
  // uzupełnia dni, w których aplikacja nie działała
  const last = Object.keys(data.history).sort().at(-1)
  if (last) for (let d = new Date(last + 'T12:00'); ;) {
    d.setDate(d.getDate() + 1); if (day(d) >= day()) break
    data.history[day(d)] = valueAt(data, day(d), fx, at)
  }
  const now = valueAt(data, day(), fx, at)
  data.history[day()] = now; save(name)
  const month = day().slice(0, 7)
  const sums = (list, yearly) => list.map(x => {
    const d = dates(x, day(), yearly && x.cycle === 'yearly'), v = x.amount * fx[x.currency]
    return { ...x, total: round(d.length * v), month: round(d.filter(y => y.startsWith(month)).length * v) }
  })
  paint(data.incomes, 'name'); paint(data.expenses, 'name'); paint(data.tx, 'symbol'); save(name)
  const tax = {}
  const incomes = data.incomes.map(x => {
    const k = fx[x.currency], all = dates(x, day()), pay = d => calc(x, d, x.amount * k)
    const now = dates(x, month + '-31').find(d => d.startsWith(month))
    if (now && x.type && x.type !== 'netto') for (const [key, v] of Object.entries(pay(now))) tax[key] = round((tax[key] || 0) + v)
    return { ...x, net: pay(now || (x.from > day() ? x.from : day())).netto / k,
      total: round(all.reduce((s, d) => s + pay(d).netto, 0)), month: round(all.filter(d => d.startsWith(month)).reduce((s, d) => s + pay(d).netto, 0)) }
  })
  const buys = data.tx.filter(t => t.type === 'buy' && t.cash)
  const spent = l => round(l.reduce((s, t) => s + (t.qty * t.price + (t.fee || 0)) * (t.rate || fx[t.currency]), 0))
  const invested = { month: spent(buys.filter(t => t.date.startsWith(month))), total: spent(buys) }
  return { name, tax, invested, ...data, incomes, expenses: sums(data.expenses, true), rates: fx, portfolio: portfolio(data.tx, fx, prices), now, today: day() }
}

const app = express()
app.use((req, res, next) => ['127.0.0.1:3000', 'localhost:3000'].includes(req.headers.host) ? next() : res.sendStatus(403))
app.disable('x-powered-by')
app.use((req, res, next) => {
  res.set({
    'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer'
  })
  if (req.path.startsWith('/api')) res.set('Cache-Control', 'no-store')
  const origin = req.headers.origin
  origin && origin !== 'http://' + req.headers.host ? res.sendStatus(403) : next()
})
app.use(express.json({ limit: '20kb' }))
const wrap = f => (req, res) => f(req, res).catch(e => res.status(400).json({ error: e.message }))
const need = (ok, msg) => { if (!ok) throw new Error(msg) }
const token = req => req.headers.cookie?.match(/sid=(\w+)/)?.[1]

const seen = new Map()
function drop(sid) {
  const name = sessions.get(sid); sessions.delete(sid); seen.delete(sid)
  if (name && ![...sessions.values()].includes(name)) open.delete(name)
}
setInterval(() => { for (const sid of sessions.keys()) if (Date.now() - (seen.get(sid) || 0) > 30 * 60000) drop(sid) }, 60000)

app.post('/api/:mode(login|register)', wrap(async (req, res) => {
  const name = String(req.body.name || '').trim().toLowerCase(), pass = String(req.body.pass || '')
  need(pass.length <= 200, 'Hasło jest za długie')
  need(/^[a-z0-9_.-]{3,30}$/.test(name), 'Nick: 3–30 znaków (litery bez polskich, cyfry, _ . -)')
  const f = fails.get(name)
  need(!f || f.n < 5 || Date.now() - f.at > 300000, 'Za dużo prób. Poczekaj 5 minut.')
  let rec = db.users.find(u => u.name === name)
  if (req.params.mode === 'register') {
    need(!rec, 'Ten nick jest zajęty'); need(pass.length >= 8, 'Hasło musi mieć min. 8 znaków')
    const salt = crypto.randomBytes(16).toString('hex'), k = await scrypt(pass, salt)
    need(!db.users.some(u => u.name === name), 'Ten nick jest zajęty')
    rec = { name, salt, hash: k.subarray(0, 32).toString('hex') }
    const data = { start: { amount: 0, currency: 'PLN' }, second: 'USD', incomes: [], expenses: [], tx: [], history: {} }
    rec.data = encrypt(data, k.subarray(32)); db.users.push(rec); writeDb()
  }
  const k = await scrypt(pass, rec?.salt || 'brak')
  if (!rec || !crypto.timingSafeEqual(k.subarray(0, 32), Buffer.from(rec.hash, 'hex'))) {
    fails.set(name, { n: f && Date.now() - f.at < 300000 ? f.n + 1 : 1, at: Date.now() })
    throw new Error('Błędny nick lub hasło')
  }
  fails.delete(name)
  if (!open.has(name)) open.set(name, { key: k.subarray(32), data: decrypt(rec.data, k.subarray(32)) })
  const sid = crypto.randomBytes(32).toString('hex'); sessions.set(sid, name); seen.set(sid, Date.now())
  res.cookie('sid', sid, { httpOnly: true, sameSite: 'strict' }).json({ ok: true })
}))

app.use('/api', (req, res, next) => {
  req.user = sessions.get(token(req))
  if (req.user) seen.set(token(req), Date.now())
  req.user ? next() : res.status(401).json({ error: 'Zaloguj się' })
})
app.post('/api/logout', (req, res) => {
  drop(token(req))
  res.json({ ok: true })
})
app.get('/api/search', wrap(async (req, res) => {
  const r = await fetch('https://query1.finance.yahoo.com/v1/finance/search?quotesCount=8&newsCount=0&q=' + encodeURIComponent(String(req.query.q || '').slice(0, 40)),
    { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(8000) })
  need(r.ok, 'Wyszukiwarka jest chwilowo niedostępna')
  res.json(((await r.json()).quotes || []).filter(x => ['EQUITY', 'ETF', 'CRYPTOCURRENCY'].includes(x.quoteType))
    .map(x => ({ symbol: x.symbol, name: x.longname || x.shortname || x.symbol, exchange: x.exchDisp || x.exchange })))
}))
app.post('/api/account', wrap(async (req, res) => {
  const rec = db.users.find(u => u.name === req.user), { key, data } = open.get(req.user)
  const old = await scrypt(String(req.body.old || ''), rec.salt)
  if (!crypto.timingSafeEqual(old.subarray(0, 32), Buffer.from(rec.hash, 'hex'))) {
    const n = (fails.get(token(req))?.n || 0) + 1; fails.set(token(req), { n })
    if (n >= 5) drop(token(req))
    throw new Error('Obecne hasło jest błędne')
  }
  fails.delete(token(req))
  const name = String(req.body.name || '').trim().toLowerCase(), pass = String(req.body.pass || '')
  need(/^[a-z0-9_.-]{3,30}$/.test(name), 'Nick: 3–30 znaków (litery bez polskich, cyfry, _ . -)')
  need(!pass || pass.length >= 8, 'Nowe hasło musi mieć min. 8 znaków')
  const salt = crypto.randomBytes(16).toString('hex'), k = pass ? await scrypt(pass, salt) : null
  need(name === req.user || !db.users.some(u => u.name === name), 'Ten nick jest zajęty')
  const nextKey = k ? k.subarray(32) : key
  if (k) Object.assign(rec, { salt, hash: k.subarray(0, 32).toString('hex') })
  const prev = req.user
  rec.name = name; open.delete(prev); open.set(name, { key: nextKey, data })
  for (const [sid, n] of sessions) if (n === prev) k && sid !== token(req) ? sessions.delete(sid) : sessions.set(sid, name)
  req.user = name; save(name)
  res.json(await state(name))
}))
app.get('/api/state', wrap(async (req, res) => res.json(await state(req.user))))
app.get('/api/quote/:s', wrap(async (req, res) => { const q = await quote(req.params.s.toUpperCase()); res.json({ price: q.price, currency: q.currency }) }))

app.post('/api/:list(incomes|expenses|tx|settings)', wrap(async (req, res) => {
  const { data } = open.get(req.user), b = req.body, list = req.params.list
  const num = v => { const n = Number(v); need(v !== '' && Number.isFinite(n) && n > 0, 'Podaj liczbę większą od zera'); need(n <= 1e15, 'Ta liczba jest za duża'); return n }
  const cur = c => { need(CUR.includes(c), 'Nieobsługiwana waluta: ' + c); return c }
  const text = v => { const t = String(v || '').trim().slice(0, 40); need(t, 'Uzupełnij wszystkie pola'); return t }
  const date = v => { need(/^\d{4}-\d\d-\d\d$/.test(v) && v >= '2000-01-01', 'Podaj poprawną datę'); return v }
  const id = crypto.randomUUID()
  if (list === 'settings') {
    need(Math.abs(Number(b.amount)) <= 1e15, 'Podaj poprawny stan początkowy')
    data.start = { amount: Number(b.amount), currency: cur(b.currency) }; data.second = cur(b.second); data.main = cur(b.main)
  } else if (list === 'tx') {
    const symbol = text(b.symbol).toUpperCase(), type = b.type === 'sell' ? 'sell' : 'buy', qty = num(b.qty)
    const q = await quote(symbol); cur(q.currency)
    const fee = Number(b.fee || 0); need(Number.isFinite(fee) && fee >= 0, 'Prowizja nie może być ujemna')
    const when = b.auto ? day() : date(b.date)
    need(when <= day(), 'Data nie może być z przyszłości')
    const fx = await rates(), c = q.currency
    const hist = c === 'PLN' ? {} : (await quote(c + 'PLN=X')).closes, k = Object.keys(hist).filter(d => d <= when).at(-1)
    const rate = c === 'PLN' || when === day() || !k ? fx[c] : hist[k]
    need(rate, 'Brak kursu waluty')
    const tx = [...data.tx, { fee, rate, label: String(b.label || symbol).slice(0, 80), id, symbol, type, qty, date: when, cash: !!b.cash, price: b.auto ? q.price : num(b.price), currency: q.currency }]
      .sort((a, b) => a.date.localeCompare(b.date))
    let h = 0
    for (const t of tx.filter(t => t.symbol === symbol)) { h += t.type === 'buy' ? t.qty : -t.qty; need(h > -1e-9, 'Nie możesz sprzedać więcej, niż masz') }
    data.tx = tx
  } else {
    const item = { id, name: text(b.name), amount: num(b.amount), currency: cur(b.currency), from: date(b.from) }
    item.day = Number(item.from.slice(8))
    if (list === 'incomes') Object.assign(item, { type: ['uop', 'zlecenie', 'dzielo', 'skala', 'liniowy'].includes(b.type) ? b.type : 'netto', young: !!b.young, pit2: !!b.pit2, sick: !!b.sick })
    if (list === 'expenses') item.cycle = b.cycle === 'yearly' ? 'yearly' : 'monthly'
    data[list].push(item)
  }
  save(req.user)
  res.json(await state(req.user))
}))
app.delete('/api/:list(incomes|expenses|tx)/:id', wrap(async (req, res) => {
  const { data } = open.get(req.user), { list, id } = req.params
  if (req.query.end) { const x = data[list].find(x => x.id === id); if (x) x.to = day() }
  else {
    const rest = data[list].filter(x => x.id !== id)
    if (list === 'tx') for (const s of new Set(rest.map(t => t.symbol))) {
      let h = 0
      for (const t of rest.filter(t => t.symbol === s)) { h += t.type === 'buy' ? t.qty : -t.qty; need(h > -1e-9, 'Najpierw usuń powiązaną sprzedaż') }
    }
    data[list] = rest
  }
  res.json(await state(req.user))
}))

app.use(express.static(path.resolve('dist')))
setInterval(() => { for (const n of open.keys()) state(n).catch(console.error) }, 600000)
app.listen(3000, '127.0.0.1', () => console.log('Otwórz http://127.0.0.1:3000'))
