// 24-hour alerts to your phone (Telegram). A free external cron (cron-job.org) calls this URL every few minutes:
//   https://YOUR-SITE/api/alert?key=ALERT_SECRET&every=3     (add &symbol=EUR/USD or &mult=4 if you like)
const tg = t => fetch(`https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/sendMessage`, { method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ chat_id: process.env.TELEGRAM_CHAT_ID, text: t, disable_web_page_preview: true }) });
const pkt = t => new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Karachi', hour: '2-digit', minute: '2-digit', hour12: true }).format(new Date(t)) + ' PKT';
async function nearest(t) {
  try {
    const x = await (await fetch('https://news.google.com/rss/search?q=gold+OR+Fed+OR+Trump+OR+dollar+OR+tariff+when:1d&hl=en-US&gl=US&ceid=US:en', { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(6000) })).text();
    const L = (x.match(/<item>[\s\S]*?<\/item>/g) || []).map(i => ({ title: (i.match(/<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/) || [])[1], d: Math.abs(Date.parse((i.match(/<pubDate>(.*?)<\/pubDate>/) || [])[1]) - t) })).filter(i => i.title && i.d < 18e5).sort((a, b) => a.d - b.d);
    return L[0] ? L[0].title.replace(/&amp;/g, '&') : 'no matching headline found';
  } catch { return 'headline lookup failed'; }
}
export default async function handler(req, res) {
  const { ALERT_SECRET: sec, TWELVEDATA_API_KEY: k, TELEGRAM_BOT_TOKEN: bt, TELEGRAM_CHAT_ID: cid } = process.env;
  if (!sec || req.query.key !== sec) return res.status(401).json({ error: 'bad key' });
  if (!k || !bt || !cid) return res.status(200).json({ error: 'Set TWELVEDATA_API_KEY, TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID' });
  const sym = /^[A-Z]{2,6}(\/[A-Z]{2,6})?$/.test(req.query.symbol || '') ? req.query.symbol : 'XAU/USD', every = Math.max(1, +req.query.every || 3), mult = +req.query.mult || 3;
  try {
    const j = await (await fetch(`https://api.twelvedata.com/time_series?symbol=${sym}&interval=1min&outputsize=45&timezone=UTC&apikey=${k}`, { signal: AbortSignal.timeout(8000) })).json();
    const c = (j.values || []).reverse().map(v => ({ t: Date.parse(v.datetime.replace(' ', 'T') + 'Z'), o: +v.open, h: +v.high, l: +v.low, c: +v.close }));
    if (c.length < 35) return res.status(200).json({ error: j.message || 'no data' });
    globalThis.__sent ??= new Set(); let sent = 0;
    for (let i = Math.max(31, c.length - 2 - every); i <= c.length - 2; i++) { // last candle is still forming
      const x = c[i], base = c.slice(i - 30, i).reduce((a, b) => a + b.h - b.l, 0) / 30;
      if (base > 0 && x.h - x.l >= mult * base && !globalThis.__sent.has(sym + x.t)) {
        globalThis.__sent.add(sym + x.t);
        await tg(`⚡ ${sym} sudden candle ${pkt(x.t)}\nRange ${(x.h - x.l).toFixed(2)} (${((x.h - x.l) / base).toFixed(1)}x recent average), ${x.c >= x.o ? 'UP' : 'DOWN'}, close ${x.c}\nNearest headline: ${await nearest(x.t)}\n(Timing alone does not prove cause. Not financial advice.)`);
        sent++;
      }
    }
    res.status(200).json({ ok: true, checked: sym, sent });
  } catch { res.status(200).json({ error: 'alert check failed' }); }
}
