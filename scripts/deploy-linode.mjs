import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'

const host = 'd2fn-deploy@172.234.192.40'
const helper = '/usr/local/bin/d2fn-release'
const ssh = ['-p', '22', '-o', 'StrictHostKeyChecking=yes']
const rsync = ['--rsync-path=/usr/local/bin/rsync', '-e', ['ssh', ...ssh].join(' ')]

function run(cmd, args) {
  execFileSync(cmd, args, { stdio: 'inherit' })
}

function capture(cmd, args) {
  return execFileSync(cmd, args, { encoding: 'utf8', stdio: ['inherit', 'pipe', 'inherit'] })
}

function checkTree(revision, preview) {
  const status = capture('git', ['status', '--porcelain', '--untracked-files=normal'])
  if (status && !preview) throw Error('Resolve uncommitted changes before staging:\n' + status)
  if (capture('git', ['rev-parse', 'HEAD']).trim() !== revision) throw Error('HEAD changed during preparation')
  return status
}

function inventory() {
  const files = []
  function walk(prefix) {
    for (const entry of readdirSync('dist/' + prefix, { withFileTypes: true })) {
      const path = prefix + entry.name
      if (entry.name.startsWith('.') || /[\r\n\\]/.test(path)) throw Error('Unexpected path: ' + path)
      if (entry.isDirectory()) walk(path + '/')
      else if (entry.isFile()) files.push(path)
      else throw Error('Unexpected file type: ' + path)
    }
  }
  walk('')
  for (const required of ['index.html', 'gallery/index.html', 'public/kobayashi/index.html']) {
    if (!files.includes(required) || !statSync('dist/' + required).size) throw Error('Missing ' + required)
  }
  let bytes = 0
  const manifest = files.sort().map(path => {
    const data = readFileSync('dist/' + path)
    bytes += data.length
    return createHash('sha256').update(data).digest('hex') + '  ' + path + '\n'
  }).join('')
  return { bytes, count: files.length, manifest }
}

function activate(id) {
  if (!/^[0-9]{8}T[0-9]{6}Z-[0-9a-f]{12,40}$/.test(id)) {
    throw Error('Usage: activate-linode <release-id>')
  }
  run('ssh', [...ssh, host, helper, 'activate', id])
  console.log('Activated ' + id)
}

function main([mode, ...args]) {
  if (mode === 'activate' && args.length === 1) return activate(args[0])
  const preview = mode === 'stage' && args.length === 1 && args[0] === '--prepare'
  if (!preview && (args.length || !['stage', 'publish'].includes(mode))) {
    throw Error('Usage: deploy-linode [--prepare] | activate-linode <release-id> | publish-linode')
  }
  const revision = capture('git', ['rev-parse', 'HEAD']).trim()
  const changes = checkTree(revision, preview)
  run('npm', ['run', 'build'])
  const { bytes, count, manifest } = inventory()
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z')
  const id = stamp + '-' + revision.slice(0, 12)
  const dir = 'output/linode/' + (preview ? 'preview-' : '') + id
  mkdirSync(dir, { recursive: true })
  writeFileSync(dir + '/SHA256SUMS', manifest)
  const digest = createHash('sha256').update(manifest).digest('hex')
  const summary = [
    preview ? 'Local preview ID: ' + id : 'Release ID: ' + id,
    'Revision: ' + revision + (changes ? ' + uncommitted changes\n' + changes : ''),
    'Files: ' + count, 'Bytes: ' + bytes, 'Manifest: ' + dir + '/SHA256SUMS',
    'Manifest SHA-256: ' + digest
  ].join('\n')
  writeFileSync(dir + '/report.txt', summary + '\n')
  console.log(summary)
  if (preview) return console.log('Local preview only. No SSH or upload.')

  const destination = host + ':/srv/d2fn.com/releases/.' + id + '.incoming/'
  checkTree(revision, false)
  run('ssh', [...ssh, host, helper, 'begin', id])
  // Reuse unchanged files even when Vite refreshes timestamps. Never use
  // --inplace: sealed releases can share these inodes.
  run('rsync', [...rsync, '-rcp', '--chmod=D755,F644', '--link-dest=/srv/d2fn.com/current',
    '--itemize-changes', '--stats', 'dist/', destination])
  const diff = capture('rsync', [...rsync, '-rcni', '--delete', 'dist/', destination])
  if (diff) throw Error('Verification reported differences:\n' + diff)
  if (inventory().manifest !== manifest) throw Error('dist/ changed during staging')
  checkTree(revision, false)
  run('ssh', [...ssh, host, helper, 'seal', id])
  if (mode === 'publish') return activate(id)
  console.log('Sealed for review. No activation.\n' + summary)
}

try {
  main(process.argv.slice(2))
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
