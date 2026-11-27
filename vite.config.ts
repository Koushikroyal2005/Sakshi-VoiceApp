import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { createHash } from 'node:crypto'
function offlineShell(): Plugin {
  return {
    name: 'sakshi-offline-shell',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const assets = [
        '/',
        '/manifest.webmanifest',
        '/icon.svg',
        '/icon-192.png',
        '/icon-512.png',
        ...Object.keys(bundle).map((path) => '/' + path),
      ]
      const version = createHash('sha256').update(JSON.stringify(assets)).digest('hex').slice(0, 12)
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: `
const CACHE='sakshi-shell-${version}';
const ASSETS=${JSON.stringify(assets)};
self.addEventListener('install',event=>event.waitUntil((async()=>{const cache=await caches.open(CACHE);await cache.addAll(ASSETS)})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{for(const key of await caches.keys()){if((key.startsWith('sakshi-shell-')||key==='sakshi-v1')&&key!==CACHE)await caches.delete(key)}await self.clients.claim()})()));
self.addEventListener('fetch',event=>{
 const request=event.request,url=new URL(request.url);
 if(request.method!=='GET'||url.origin!==location.origin||url.pathname.startsWith('/api/'))return;
 if(request.mode==='navigate'){event.respondWith(fetch(request).catch(()=>caches.match('/',{cacheName:CACHE}).then(r=>r||Response.error())));return}
 if(ASSETS.includes(url.pathname)){event.respondWith(caches.match(request,{cacheName:CACHE,ignoreVary:true}).then(r=>r||fetch(request)));return}
});
`,
      })
    },
  }
}
export default defineConfig({
  plugins: [react(), tailwindcss(), offlineShell()],
  server: { proxy: { '/api': 'http://127.0.0.1:' + (process.env.SAKSHI_API_PORT || '8787') } },
})
