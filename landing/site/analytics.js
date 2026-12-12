// Anonymous per page load. No storage, session replay, DOM text, input values or query strings.
(() => {
  const {phProject, region} = document.currentScript.dataset
  if (!phProject || !['eu','us'].includes(region) || navigator.doNotTrack === '1' ||
      navigator.globalPrivacyControl || !['/', '/ru/','/index.html','/ru/index.html'].includes(location.pathname)) return
  const id = Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-')
  const path = location.pathname.replace('index.html','')
  const common = {
    distinct_id: id, $process_person_profile: false, $geoip_disable: true,
    $pathname: path, $current_url: location.origin + path, language: document.documentElement.lang,
    layout: innerWidth < 768 ? 'mobile' : 'desktop'
  }
  function capture(event, properties = {}) {
    fetch('https://' + region + '.i.posthog.com/batch/', {
      method: 'POST', headers: {'Content-Type':'application/json'}, keepalive: true, credentials: 'omit', referrerPolicy: 'no-referrer',
      body: JSON.stringify({api_key: phProject, batch: [{event, properties: {...common, ...properties}}]})
    }).catch(() => {}) // Blocked analytics must never interrupt the page.
  }
  capture('$pageview')
  const steps = [25, 50, 75, 90, 100]
  function scrollDepth() {
    const height = document.documentElement.scrollHeight
    if (height <= innerHeight) return
    while (steps.length && scrollY + innerHeight + 1 >= height * steps[0] / 100)
      capture('landing_scroll', {percent: steps.shift()})
    if (!steps.length) removeEventListener('scroll', scrollDepth)
  }
  addEventListener('scroll', scrollDepth, {passive:true})
  const sections = {how:'stories',m4:'sharing',m5:'faces',m6:'map',m7:'assistant',m8:'features',
    m9:'privacy',m11:'compare',m12:'author',m13:'faq',m14:'closing'}
  function section(el) {
    const parent = el.closest('section,header,footer')
    if (!parent) return 'page'
    return sections[parent.id] || parent.id || parent.classList[0] || parent.localName
  }
  // Observe a band, so even sections taller than the phone screen can qualify.
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) if (entry.isIntersecting) {
      capture('landing_section', {section:section(entry.target)})
      observer.unobserve(entry.target)
    }
  }, {rootMargin:'-32px 0px -32px 0px'})
  document.querySelectorAll('section,footer').forEach(el => observer.observe(el))
  const actions = ['copy','showPrompt','speed','nextEvent','prevEvent','paths','catalog','albumTag']
  document.addEventListener('click', e => {
    const el = e.target.closest('a[href],button,summary')
    if (!el || !e.isTrusted) return
    let action = actions.find(name => el.classList.contains(name))
    if (el.matches('.mapToggle')) action = el.closest('.running') ? 'map_pause' : 'map_play'
    if (el.matches('summary')) action = el.parentElement.open ? 'collapse' : 'expand'
    if (el.matches('a')) {
      const url = new URL(el.href)
      if (url.hostname === 'github.com') action = 'github'
      else if (url.hostname === 'demo.folkbranch.com') action = 'demo'
      else if (url.origin === location.origin) action = el.getAttribute('href').startsWith('#') ? 'jump' + url.hash : url.pathname
      else action = 'outbound'
    }
    if (action) capture('landing_action', {section:section(el), action})
  }, true)
  document.addEventListener('change', e => {
    if (e.target.matches('#m6 input[type=range],input[name=rival]'))
      capture('landing_action', {section:section(e.target),action:e.target.name === 'rival' ? 'compare_service' : 'map_seek'})
  })
})()
