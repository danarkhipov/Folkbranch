for(const panel of document.querySelectorAll('header details.directory,header details.locale')){
 let timer,hovered=false
 const close=()=>{clearTimeout(timer);hovered=false;panel.open=false}
 if(panel.matches('.directory')){
  const trigger=panel.querySelector('summary')
  panel.addEventListener('pointerenter',e=>{
   clearTimeout(timer)
   if(e.pointerType!=='mouse'||!trigger.querySelector('.t-wide').offsetWidth||panel.open)return
   document.querySelector('header .locale').open=false
   hovered=true
   panel.open=true
  })
  panel.addEventListener('pointerleave',()=>{
   if(hovered)timer=setTimeout(()=>{if(!panel.contains(document.activeElement))close()},220)
  })
  trigger.addEventListener('click',e=>{
   if(hovered&&e.detail){e.preventDefault();hovered=false}
  })
 }
 document.addEventListener('click',e=>{if(!panel.contains(e.target)||e.target.closest('a'))close()})
 document.addEventListener('keydown',e=>{if(panel.open&&e.key==='Escape'){e.stopPropagation();close();panel.querySelector('summary').focus()}},true)
 panel.addEventListener('focusout',e=>{if(e.relatedTarget&&!panel.contains(e.relatedTarget))close()})
}
