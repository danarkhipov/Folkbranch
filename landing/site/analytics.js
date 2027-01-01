// Landing-only analytics. No archive data, form values or page query strings (only utm_* labels) and no full referrers.
// Where the law asks for consent first, neither Cloudflare Web Analytics nor PostHog starts before "Allow". Elsewhere a notice is shown with "Turn off".
(() => {
  const project = document.currentScript?.dataset.phProject
  if (!/^phc_[a-zA-Z0-9_-]+$/.test(project || '')) return
  // Our own visits: folkbranch.com/?stats=off once per browser; automated browsers are never counted.
  const offKey = 'folkbranch-stats-off'
  const flag = new URLSearchParams(location.search).get('stats')
  let excluded = false
  try {
    if (flag === 'off') localStorage.setItem(offKey, '1')
    if (flag === 'on') localStorage.removeItem(offKey)
    excluded = localStorage.getItem(offKey) === '1'
  } catch {}
  if (flag === 'off' || excluded || navigator.webdriver || /HeadlessChrome/.test(navigator.userAgent)) return
  const sections = {how:'stories', m4:'sharing', m5:'faces', m6:'map', m7:'assistant', m8:'features', m9:'privacy', m11:'compare', m12:'author', m13:'faq', m14:'closing', install:'install', demo:'demo', models:'models'}
  const pageNames = new Set(['', 'alternatives', 'changelog', 'gedcom', 'genogram', 'install', 'map', 'mcp', 'privacy', 'stories'])
  const pieces = location.pathname.split('/').filter(Boolean).filter(part => part !== 'index.html')
  const locale = ['ru','es','ca'].includes(pieces[0]) ? pieces.shift() : 'en'
  if (pieces.length > 1 || !pageNames.has(pieces[0] || '')) return
  const page = pieces[0] || 'home'
  const lang = ['en','es','ru','ca'].includes(document.documentElement.lang) ? document.documentElement.lang : locale
  const words = {
    en: {ask:'May we count which pages are read and clicked, to make the site clearer? No names, no cookies.', tell:'We count which pages are read and clicked, to make the site clearer. No names, no cookies.', signal:'Your browser requests privacy, so analytics is off.', allow:'Allow', reject:'No thanks', ok:'OK', off:'Turn off', choices:'Analytics choices', privacy:'Details'},
    ca: {ask:'Podem comptar quines pàgines es llegeixen i què es prem, per fer el lloc més clar? Sense noms ni galetes.', tell:'Comptem quines pàgines es llegeixen i què es prem, per fer el lloc més clar. Sense noms ni galetes.', signal:'El navegador demana privadesa. L’analítica està desactivada.', allow:'Permet', reject:'No, gràcies', ok:'D’acord', off:'Desactiva', choices:'Opcions d’analítica', privacy:'Detalls'},
    es: {ask:'¿Podemos contar qué páginas se leen y qué se pulsa, para que el sitio sea más claro? Sin nombres ni cookies.', tell:'Contamos qué páginas se leen y qué se pulsa, para que el sitio sea más claro. Sin nombres ni cookies.', signal:'Tu navegador solicita privacidad, por lo que la analítica está desactivada.', allow:'Permitir', reject:'No, gracias', ok:'Vale', off:'Desactivar', choices:'Opciones de analítica', privacy:'Detalles'},
    ru: {ask:'Можно считать, какие страницы читают и что нажимают, чтобы сделать сайт понятнее? Без имён и cookies.', tell:'Мы считаем, какие страницы читают и что нажимают, чтобы сделать сайт понятнее. Без имён и cookies.', signal:'Ваш браузер запросил приватность, поэтому аналитика выключена.', allow:'Можно', reject:'Не нужно', ok:'Хорошо', off:'Отключить', choices:'Настройки аналитики', privacy:'Подробнее'}
  }[lang]
  const key = 'folkbranch-analytics-choice-v1'
  let choice = ''
  try { choice = localStorage.getItem(key) || '' } catch {}
  const privacySignal = navigator.doNotTrack === '1' || navigator.globalPrivacyControl === true
  let enabled = false, started = false, country = ''
  const token = () => Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-')
  // Where the visitor came from, decided on arrival. Only utm_* labels and the referring domain are kept.
  const sources = {
    chatgpt:['chatgpt.com','openai.com'], perplexity:['perplexity.ai'], gemini:['gemini.google.com'],
    claude:['claude.ai'], google:['google.com','google.es','google.cat','google.ru','google.co.uk','google.de','google.fr'],
    yandex:['yandex.ru','yandex.com','ya.ru','yandex.kz','yandex.by'], bing:['bing.com'], duckduckgo:['duckduckgo.com'],
    telegram:['t.me','telegram.org','telegram.me'], vk:['vk.com','vk.ru'], x:['x.com','twitter.com','t.co'],
    reddit:['reddit.com'], linkedin:['linkedin.com','lnkd.in'], youtube:['youtube.com','youtu.be'],
    facebook:['facebook.com','instagram.com'], github:['github.com']
  }
  const clean = value => (value || '').toLowerCase().replace(/[^a-z0-9._-]/g,'').slice(0,40)
  function arrival() {
    const query = new URLSearchParams(location.search)
    let host = ''
    try { host = document.referrer ? new URL(document.referrer).hostname : '' } catch {}
    if (/(^|\.)folkbranch\.com$/.test(host)) host = ''
    const utm = clean(query.get('utm_source'))
    const source = utm || host
    const known = Object.entries(sources).find(([name,domains]) => utm === name || domains.some(domain => source === domain || source.endsWith('.' + domain)))
    return {source: known ? known[0] : utm || (host ? 'other' : 'direct'), medium: clean(query.get('utm_medium')), campaign: clean(query.get('utm_campaign')), referrer: clean(host)}
  }
  const first = arrival()
  let visit
  function visitData() {
    if (visit) return visit
    try { visit = JSON.parse(sessionStorage.getItem('folkbranch-visit')) } catch {}
    if (!visit?.id) visit = {id:token(), ...first}
    try { sessionStorage.setItem('folkbranch-visit', JSON.stringify(visit)) } catch {}
    return visit
  }
  const safePath = (lang === 'en' ? '/' : '/' + lang + '/') + (page === 'home' ? '' : page + '/')
  function capture(event, properties = {}) {
    if (!enabled || privacySignal) return
    const {id, ...from} = visitData()
    const common = {distinct_id:id, $process_person_profile:false, $geoip_disable:true,
      $pathname:safePath, $current_url:location.origin + safePath,
      language:lang, page, layout:innerWidth < 768 ? 'mobile' : innerWidth < 1100 ? 'tablet' : 'desktop', country, ...from}
    fetch('https://eu.i.posthog.com/batch/', {
      method:'POST', headers:{'Content-Type':'application/json'}, keepalive:true, credentials:'omit', referrerPolicy:'no-referrer',
      body:JSON.stringify({api_key:project, batch:[{event, properties:{...common, ...properties}}]})
    }).catch(() => {})
  }
  const interactive = 'a[href],button,summary,[role="button"]'
  const allSections = () => [...document.querySelectorAll('main section, main article, main, header, footer')]
  function blockOf(el) { return el.closest('section,article,header,footer,main') }
  function moduleName(el) {
    const parent = blockOf(el)
    if (!parent) return 'page'
    return sections[parent.id] || parent.id || (parent.matches('header,footer') ? parent.localName : 'module_' + Math.max(0, allSections().indexOf(parent)))
  }
  // The site's own words only: a heading or a button caption, never anything a visitor typed.
  const short = node => (node?.textContent || '').replace(/\s+/g,' ').trim().slice(0,60)
  const titleOf = el => short(blockOf(el)?.querySelector('h1,h2,h3,h4'))
  const describe = el => ({section:moduleName(el), title:titleOf(el)})
  let lastSeen = '', maxScroll = 0, deadClicks = 0
  const openedAt = Date.now(), watched = new Map()
  function begin() {
    enabled = true
    if (started) { capture('$pageview'); return }
    started = true
    // Load once per document. Withdrawal prevents the beacon on subsequent pages.
    if (location.hostname === 'folkbranch.com' || location.hostname === 'www.folkbranch.com') {
      const beacon = document.createElement('script')
      beacon.defer = true
      beacon.src = 'https://static.cloudflareinsights.com/beacon.min.js'
      const publicSiteId = '483cd85927f040c7b544a15cd8d61ea5'
      beacon.dataset.cfBeacon = JSON.stringify({token: publicSiteId})
      document.head.append(beacon)
    }
    capture('$pageview')
    const steps = [25,50,75,90,100]
    function scrollDepth() {
      const height = document.documentElement.scrollHeight
      if (height <= innerHeight) return
      maxScroll = Math.max(maxScroll, Math.min(100, Math.round((scrollY + innerHeight) / height * 100)))
      while (steps.length && scrollY + innerHeight + 1 >= height * steps[0] / 100) capture('landing_scroll',{percent:steps.shift()})
    }
    addEventListener('scroll',scrollDepth,{passive:true})
    const blocks = [...document.querySelectorAll('main section,main article,footer')]
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) if (entry.isIntersecting) {
        if (!enabled) continue
        capture('landing_section',describe(entry.target))
        observer.unobserve(entry.target)
      }
    },{rootMargin:'-32px 0px -32px 0px'})
    blocks.forEach(el=>observer.observe(el))
    // Seconds each block spent across the middle of the screen, sent when the page is left.
    const middle = new IntersectionObserver(entries => {
      for (const entry of entries) {
        const state = watched.get(entry.target) || {total:0, since:0}
        if (state.since) state.total += Date.now() - state.since
        state.since = entry.isIntersecting && !document.hidden ? Date.now() : 0
        state.visible = entry.isIntersecting
        watched.set(entry.target, state)
        if (entry.isIntersecting) lastSeen = moduleName(entry.target)
      }
    },{rootMargin:'-49% 0px -49% 0px'})
    blocks.forEach(el=>middle.observe(el))
    document.addEventListener('visibilitychange', () => {
      for (const state of watched.values()) {
        if (state.since) state.total += Date.now() - state.since
        state.since = !document.hidden && state.visible ? Date.now() : 0
      }
      if (!document.hidden) return
      const seconds = {}
      for (const [el, state] of watched) if (state.total >= 1000) seconds[moduleName(el)] = (seconds[moduleName(el)] || 0) + Math.round(state.total / 1000)
      capture('landing_leave',{seconds:Math.round((Date.now() - openedAt) / 1000), max_scroll:maxScroll, last_section:lastSeen, section_seconds:seconds})
    })
    const recent = []
    document.addEventListener('click', event => {
      if (!(event.target instanceof Element) || !event.isTrusted || event.target.closest('[data-fb-consent]')) return
      const now = Date.now()
      recent.push({t:now, x:event.clientX, y:event.clientY})
      while (recent.length && now - recent[0].t > 1200) recent.shift()
      if (recent.filter(c => Math.abs(c.x - event.clientX) < 30 && Math.abs(c.y - event.clientY) < 30).length === 3) capture('landing_rage_click',describe(event.target))
      const el = event.target.closest(interactive)
      if (!el) {
        // A click on a picture or card that does nothing: a sign that it looked clickable.
        if (deadClicks < 5 && !event.target.closest('input,select,textarea,label,audio,video') && event.target.closest('img,svg,picture,figure,article,canvas') && !String(getSelection())) { deadClicks++; capture('landing_dead_click',describe(event.target)) }
        return
      }
      const parent = blockOf(el) || document.body
      const number = [...parent.querySelectorAll(interactive)].indexOf(el) + 1
      let action = el.tagName.toLowerCase()
      if (el.matches('.copy')) action='copy_prompt'
      else if (el.matches('.command-line button')) action='copy_command'
      else if (el.matches('.showPrompt')) action='show_prompt'
      else if (el.matches('.mapToggle')) action='map_toggle'
      else if (action==='summary') action = el.querySelector('.fbfaq-q') ? 'faq_open' : 'summary'
      else if (el.matches('a[href]')) {
        const url = new URL(el.href,location.href)
        if (url.hostname === 'demo.folkbranch.com') action='demo'
        else if (url.hostname === 'railway.com') action='railway'
        else if (url.hostname === 'github.com') action=url.pathname.includes('/releases') ? 'download' : 'github'
        else action=url.origin === location.origin ? (url.pathname.endsWith('/install/') ? 'install_page' : 'internal_link') : 'external_link'
      }
      capture('landing_action',{...describe(el), action, control:number, label:short(el.querySelector('.fbfaq-q') || el) || el.getAttribute('aria-label') || '', after_section:lastSeen})
    },true)
    // Copying an install command by hand is as good a sign as pressing a button; the text itself is not sent.
    document.addEventListener('copy',()=>{
      const node = getSelection()?.anchorNode
      const code = (node instanceof Element ? node : node?.parentElement)?.closest('code,pre')
      if (code) capture('landing_action',{...describe(code), action:'copy_command', label:clean(code.id), after_section:lastSeen})
    })
    document.addEventListener('play',event=>{ if (event.target instanceof HTMLMediaElement) capture('landing_action',{...describe(event.target), action:'play'}) },true)
    document.addEventListener('change',event=>{
      const el=event.target
      if (!(el instanceof HTMLInputElement || el instanceof HTMLSelectElement) || el.closest('[data-fb-consent]')) return
      if (!['range','radio','checkbox','select-one'].includes(el.type)) return
      const parent=el.closest('section,article,main') || document.body
      const number=[...parent.querySelectorAll('input,select')].indexOf(el)+1
      capture('landing_action',{...describe(el),action:'control_change',control:number})
    })
  }
  const style=document.createElement('style')
  style.textContent='[data-fb-consent],[data-fb-consent] *{box-sizing:border-box}'
    +'#fb-consent-panel{position:fixed;z-index:2147483000;left:12px;bottom:calc(12px + env(safe-area-inset-bottom));width:min(344px,calc(100vw - 24px));margin:0;padding:12px 14px 10px;border:1px solid #655346;border-radius:12px;background:#251f1a;color:#fff6e8;box-shadow:0 10px 30px #0006;font:400 13px/1.45 "Golos Text",system-ui,sans-serif;text-align:left}'
    +'#fb-consent-panel[hidden]{display:none}#fb-consent-panel p{margin:0 0 9px;padding:0;font:inherit;color:inherit;max-width:none}'
    +'#fb-consent-panel div{display:flex;align-items:center;gap:8px}'
    +'#fb-consent-panel button{position:relative;margin:0;min-height:0;width:auto;height:30px;padding:0 14px;border-radius:999px;border:1px solid #8a735f;background:transparent;color:#fff6e8;font:500 13px/1 "Golos Text",system-ui,sans-serif;white-space:nowrap;cursor:pointer}'
    +'#fb-consent-panel button:after{content:"";position:absolute;inset:-7px -3px}'
    +'#fb-consent-panel button.fb-yes{background:#f3c084;border-color:#f3c084;color:#211c18}#fb-consent-panel button:disabled{opacity:.45;cursor:default}'
    +'#fb-consent-panel a{margin-left:auto;color:#d8c8af;font-size:12px;text-decoration:underline;text-underline-offset:3px;white-space:nowrap}'
    +'#fb-consent-panel :focus-visible{outline:2px solid #ffd5a6;outline-offset:2px}'
    +'#fb-consent-choice{display:block;margin:12px auto;padding:6px 4px;border:0;background:none;color:inherit;opacity:.75;font:400 12px/1.4 "Golos Text",system-ui,sans-serif;text-decoration:underline;text-underline-offset:3px;cursor:pointer}'
  document.head.append(style)
  const panel=document.createElement('aside')
  panel.id='fb-consent-panel';panel.dataset.fbConsent='';panel.setAttribute('aria-label',words.choices);panel.hidden=true
  const description=document.createElement('p')
  const row=document.createElement('div')
  const allow=document.createElement('button');allow.type='button';allow.className='fb-yes'
  const reject=document.createElement('button');reject.type='button'
  const privacy=document.createElement('a');privacy.textContent=words.privacy;privacy.href=lang==='en'?'/privacy/':'/'+lang+'/privacy/'
  row.append(allow,reject,privacy);panel.append(description,row);document.body.append(panel)
  const settings=document.createElement('button');settings.type='button';settings.id='fb-consent-choice';settings.dataset.fbConsent='';settings.textContent=words.choices
  ;(document.querySelector('footer') || document.body).append(settings)
  let mode = 'prompt'
  function show() {
    const told = mode === 'notice' && choice !== 'decline' && !privacySignal
    description.textContent = privacySignal ? words.signal : told ? words.tell : words.ask
    allow.textContent = told ? words.ok : words.allow
    reject.textContent = told ? words.off : words.reject
    allow.disabled = privacySignal
    panel.hidden = false
  }
  const save=value=>{
    choice=value;try{localStorage.setItem(key,value)}catch{}
    panel.hidden=true
    if (value==='allow' && !privacySignal) { if (!enabled) begin() }
    else { enabled=false; visit=undefined; try{sessionStorage.removeItem('folkbranch-visit')}catch{} }
  }
  allow.addEventListener('click',()=>save('allow'))
  reject.addEventListener('click',()=>save('decline'))
  settings.addEventListener('click',()=>{show();reject.focus()})
  // The server answers "prompt CC" or "notice CC" from the visitor's country; anything else means ask first.
  fetch('/analytics-policy', {credentials:'omit', cache:'no-store', referrerPolicy:'no-referrer'})
    .then(response => response.ok ? response.text() : '')
    .catch(() => '')
    .then(policy => {
      const [answer, code] = policy.trim().split(' ')
      mode = answer === 'notice' ? 'notice' : 'prompt'
      country = /^[A-Z]{2}$/.test(code || '') ? code : ''
      if (privacySignal) return
      if (choice === 'allow') begin()
      else if (!choice) { if (mode === 'notice') begin(); show() }
    })
})()
