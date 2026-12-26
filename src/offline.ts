// A dev server must never acquire a service worker that could mask HMR updates.
if (import.meta.env.PROD && window.isSecureContext && 'serviceWorker' in navigator) {
  const install = () => {
    navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).catch((error) => {
      if (navigator.onLine) console.warn('离线缓存注册失败，仍可在线训练。', error)
    })
  }
  if (document.readyState === 'complete') install()
  else window.addEventListener('load', install, { once: true })
}
