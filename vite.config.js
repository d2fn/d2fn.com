import { existsSync, globSync } from 'node:fs'
import { join } from 'node:path'
import { defineConfig } from 'vite'

export default defineConfig({
  appType: 'mpa',
  publicDir: 'static',
  build: {
    rolldownOptions: {
      input: ['index.html', ...globSync('apps/*/index.html')],
    },
  },
  plugins: [{
    name: 'static-directory-index',
    configureServer(server) {
      // Vite dev only looks for directory indexes in the project root.
      server.middlewares.use((req, res, next) => {
        const [path] = req.url.split('?')
        if (/^\/(?:[\w-]+\/)*[\w-]+\/?$/.test(path) &&
            existsSync(join(server.config.publicDir, path, 'index.html'))) {
          const query = req.url.slice(path.length)
          if (!path.endsWith('/')) {
            res.writeHead(302, { Location: path + '/' + query })
            return res.end()
          }
          req.url = path + 'index.html' + query
        }
        next()
      })
    },
  }],
})
