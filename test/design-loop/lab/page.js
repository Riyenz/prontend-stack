const app = document.getElementById('app')

function show(label) {
  app.innerHTML = VARIANTS[label] ?? ''
}

window.addEventListener('message', (event) => {
  if (event.data?.type === 'design-lab:show') show(event.data.variant)
})

window.addEventListener('keydown', (event) => {
  if (!/^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName)) window.parent.postMessage({ type: 'design-lab:key', key: event.key, code: event.code }, '*')
})

show(Object.keys(VARIANTS)[0])
window.parent.postMessage({ type: 'design-lab:ready', variants: Object.keys(VARIANTS) }, '*')
