const directory=document.querySelector('details.directory'),summary=directory.querySelector('summary')
document.addEventListener('click',e=>{if(!directory.contains(e.target)||e.target.closest('a[href^="#"]'))directory.open=false})
document.addEventListener('keydown',e=>{if(directory.open&&e.key==='Escape'){e.stopPropagation();directory.open=false;summary.focus()}},true)
directory.addEventListener('focusout',e=>{if(e.relatedTarget&&!directory.contains(e.relatedTarget))directory.open=false})
