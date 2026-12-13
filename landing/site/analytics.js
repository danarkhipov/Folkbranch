// Landing-only analytics. No archive data, form values, query strings or referrers.
// No request is made until the visitor explicitly allows measurement.
(() => {
  const project = document.currentScript?.dataset.phProject
  if (!/^phc_[a-zA-Z0-9_-]+$/.test(project || '')) return
  const sections = {how:'stories', m4:'sharing', m5:'faces', m6:'map', m7:'assistant', m8:'features', m9:'privacy', m11:'compare', m12:'author', m13:'faq', m14:'closing', install:'install', demo:'demo', models:'models'}
  const pageNames = new Set(['', 'alternatives', 'changelog', 'gedcom', 'genogram', 'install', 'map', 'mcp', 'privacy', 'stories'])
  const pieces = location.pathname.split('/').filter(Boolean).filter(part => part !== 'index.html')
  const locale = ['ru','es','ca'].includes(pieces[0]) ? pieces.shift() : 'en'
  if (pieces.length > 1 || !pageNames.has(pieces[0] || '')) return
  const page = pieces[0] || 'home'
  const lang = ['en','es','ru','ca'].includes(document.documentElement.lang) ? document.documentElement.lang : locale
  const words = {
    en: {description:'May we use PostHog in the EU to measure page views, clicks and scroll depth? We do not send archive contents or form text. You can change your choice at any time.', signal:'Your browser requests privacy, so analytics is off.', allow:'Allow analytics', reject:'Decline', choices:'Analytics choices', privacy:'Privacy'},
    ca: {description:'Ens permets fer servir PostHog a la UE per mesurar les visites, els clics i el desplaçament per la pàgina? No enviem el contingut de l’arxiu ni el text dels formularis. Pots canviar d’opinió quan vulguis.', signal:'El navegador demana privadesa. L’analítica està desactivada.', allow:'Permet l’analítica', reject:'Rebutja', choices:'Opcions d’analítica', privacy:'Privadesa'},
    es: {description:'¿Nos permites usar PostHog en la UE para medir visitas, clics y desplazamientos por la página? No enviamos contenido del archivo ni texto de formularios. Puedes cambiar tu elección cuando quieras.', signal:'Tu navegador solicita privacidad, por lo que la analítica está desactivada.', allow:'Permitir analítica', reject:'Rechazar', choices:'Opciones de analítica', privacy:'Privacidad'},
    ru: {description:'Разрешить PostHog в ЕС измерять посещения, нажатия и глубину прокрутки? Мы не отправляем содержимое архива и текст форм. Вы можете изменить выбор в любой момент.', signal:'Ваш браузер запросил приватность, поэтому аналитика выключена.', allow:'Разрешить аналитику', reject:'Отклонить', choices:'Настройки аналитики', privacy:'Приватность'}
  }[lang]
  const key = 'folkbranch-analytics-choice-v1'
  let choice = ''
  try { choice = localStorage.getItem(key) || '' } catch {}
  const privacySignal = navigator.doNotTrack === '1' || navigator.globalPrivacyControl === true
  let enabled = false, started = false
  const id = Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-')
  const safePath = (lang === 'en' ? '/' : '/' + lang + '/') + (page === 'home' ? '' : page + '/')
  const common = {distinct_id:id, $process_person_profile:false, $geoip_disable:true,
    $pathname:safePath, $current_url:location.origin + safePath,
    language:lang, page, layout:innerWidth < 768 ? 'mobile' : 'desktop'}
  function capture(event, properties = {}) {
    if (!enabled || privacySignal) return
    fetch('https://eu.i.posthog.com/batch/', {
      method:'POST', headers:{'Content-Type':'application/json'}, keepalive:true, credentials:'omit', referrerPolicy:'no-referrer',
      body:JSON.stringify({api_key:project, batch:[{event, properties:{...common, ...properties}}]})
    }).catch(() => {})
  }
  const interactive = 'a[href],button,summary,[role="button"]'
  const allSections = () => [...document.querySelectorAll('main section, main article, main, header, footer')]
  function moduleName(el) {
    const parent = el.closest('section,article,header,footer,main')
    if (!parent) return 'page'
    return sections[parent.id] || (parent.matches('header,footer') ? parent.localName : 'module_' + Math.max(0, allSections().indexOf(parent)))
  }
  function begin() {
    enabled = true
    if (started) { capture('$pageview'); return }
    started = true
    capture('$pageview')
    const steps = [25,50,75,90,100]
    function scrollDepth() {
      const height = document.documentElement.scrollHeight
      if (height <= innerHeight) return
      while (steps.length && scrollY + innerHeight + 1 >= height * steps[0] / 100) capture('landing_scroll',{percent:steps.shift()})
      if (!steps.length) removeEventListener('scroll',scrollDepth)
    }
    addEventListener('scroll',scrollDepth,{passive:true})
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) if (entry.isIntersecting) {
        if (!enabled) continue
        capture('landing_section',{section:moduleName(entry.target)})
        observer.unobserve(entry.target)
      }
    },{rootMargin:'-32px 0px -32px 0px'})
    document.querySelectorAll('main section,main article,footer').forEach(el=>observer.observe(el))
    document.addEventListener('click', event => {
      const el = event.target instanceof Element && event.target.closest(interactive)
      if (!el || !event.isTrusted || el.closest('[data-fb-consent]')) return
      const parent = el.closest('section,article,header,footer,main') || document.body
      const number = [...parent.querySelectorAll(interactive)].indexOf(el) + 1
      let action = el.tagName.toLowerCase()
      if (el.matches('.copy')) action='copy_prompt'
      else if (el.matches('.showPrompt')) action='show_prompt'
      else if (el.matches('.mapToggle')) action='map_toggle'
      else if (el.matches('a[href]')) {
        const url = new URL(el.href,location.href)
        if (url.hostname === 'demo.folkbranch.com') action='demo'
        else if (url.hostname === 'railway.com') action='railway'
        else if (url.hostname === 'github.com') action='github'
        else action=url.origin === location.origin ? 'internal_link' : 'external_link'
      }
      capture('landing_action',{section:moduleName(el),action,control:number})
    },true)
    document.addEventListener('change',event=>{
      const el=event.target
      if (!(el instanceof HTMLInputElement || el instanceof HTMLSelectElement) || el.closest('[data-fb-consent]')) return
      if (!['range','radio','checkbox','select-one'].includes(el.type)) return
      const parent=el.closest('section,article,main') || document.body
      const number=[...parent.querySelectorAll('input,select')].indexOf(el)+1
      capture('landing_action',{section:moduleName(el),action:'control_change',control:number})
    })
  }
  const style=document.createElement('style')
  style.textContent='[data-fb-consent]{font:15px/1.45 system-ui,sans-serif;box-sizing:border-box}[data-fb-consent] *{box-sizing:border-box}[data-fb-consent] button{font:inherit;cursor:pointer;border:1px solid #6d5747;border-radius:8px;padding:.65rem 1rem;min-height:44px;background:#fffaf2;color:#30241d}[data-fb-consent] a{color:inherit;text-decoration:underline}#fb-consent-panel{position:fixed;z-index:2147483000;inset:auto 1rem 1rem auto;width:min(32rem,calc(100vw - 2rem));padding:1rem;border:1px solid #9c8773;border-radius:14px;background:#fffaf2;color:#30241d;box-shadow:0 8px 32px #0003}#fb-consent-panel p{margin:0 0 .8rem}#fb-consent-panel div{display:flex;flex-wrap:wrap;gap:.5rem;align-items:center}#fb-consent-choice{display:block;margin:1rem auto;background:transparent;color:inherit;border-color:currentColor}'
  document.head.append(style)
  const panel=document.createElement('aside')
  panel.id='fb-consent-panel';panel.dataset.fbConsent='';panel.setAttribute('aria-label',words.choices);panel.hidden=true
  const description=document.createElement('p');description.textContent=privacySignal ? words.signal : words.description
  const row=document.createElement('div')
  const allow=document.createElement('button');allow.type='button';allow.textContent=words.allow
  const reject=document.createElement('button');reject.type='button';reject.textContent=words.reject
  const privacy=document.createElement('a');privacy.textContent=words.privacy;privacy.href=lang==='ru'?'/ru/privacy/':'/privacy/'
  row.append(allow,reject,privacy);panel.append(description,row);document.body.append(panel)
  const settings=document.createElement('button');settings.type='button';settings.id='fb-consent-choice';settings.dataset.fbConsent='';settings.textContent=words.choices
  ;(document.querySelector('footer') || document.body).append(settings)
  const save=value=>{choice=value;try{localStorage.setItem(key,value)}catch{};panel.hidden=true;if(value==='allow' && !privacySignal)begin();else enabled=false}
  allow.addEventListener('click',()=>save('allow'))
  reject.addEventListener('click',()=>save('decline'))
  settings.addEventListener('click',()=>{panel.hidden=false;reject.focus()})
  if (privacySignal) { allow.disabled=true; enabled=false }
  else if (choice==='allow') begin()
  if (!choice && !privacySignal) panel.hidden=false
})()
