import { fileURLToPath } from 'node:url'
import path from 'node:path'
import http from 'node:http'
import fs from 'node:fs'
import { WebSocketServer, WebSocket } from 'ws'
import Store from 'electron-store'
import { autoUpdater } from 'electron-updater'
const electron = require('electron')
const { app, ipcMain, BrowserWindow, shell } = electron

const __dirname = path.resolve(path.dirname(fileURLToPath(import.meta.url)))

process.env.APP_ROOT = path.join(__dirname, '..')

export const VITE_DEV_SERVER_URL = process.env['VITE_DEV_SERVER_URL']
export const MAIN_DIST = path.join(process.env.APP_ROOT, 'dist-electron')
export const RENDERER_DIST = path.join(process.env.APP_ROOT, 'dist')

process.env.VITE_PUBLIC = VITE_DEV_SERVER_URL ? path.join(process.env.APP_ROOT, 'public') : RENDERER_DIST
console.log('[Main] VITE_PUBLIC:', process.env.VITE_PUBLIC)

let win: any | null
let wss: WebSocketServer | null
let httpServer: http.Server | null

let currentState: { cards: any, stacks: any, settings: any, history: any } = {
  cards: {},
  stacks: {},
  settings: {},
  history: []
}

interface CustomBalloon {
  id: string
  amount: number
  imageDataUrl: string
  useForNormal: boolean
  useForAd: boolean
  useForChallenge?: boolean
  useForBattle?: boolean
}

// 포트는 고정값이다. 블루프린트와 OBS 브라우저 소스 URL이 이 값에 묶여 있으므로 사용자가 바꿀 수 없다.
const WS_PORT = 3005
const HTTP_PORT = 3006

// 풍벽지 캔버스는 항상 1920×1080 좌표계로 그려진다. 창은 이 비율(16:9)로만 크기를 바꿀 수 있다.
const BASE_WIDTH = 1920
const BASE_HEIGHT = 1080
const MIN_WIDTH = 960
const MIN_HEIGHT = 540

interface WindowBounds {
  x?: number
  y?: number
  width: number
  height: number
}

interface Settings {
  windowBounds?: WindowBounds
  wsPort: number
  httpPort: number
  streamerId?: string
  signatureBalloons?: string
  customBalloons?: CustomBalloon[]
  streamerNameProfile?: string
  streamerUrlProfile?: string
  hasCompletedWelcome?: boolean
  autoAdd?: boolean
  minAmount?: number
  autoAddAd?: boolean
  minAmountAd?: number
  autoAddChallenge?: boolean
  minAmountChallenge?: number
  autoAddBattle?: boolean
  minAmountBattle?: number
  useSignatureForMissions?: boolean
  snapToStacks?: boolean
  newCardPosition?: string
  design?: { showNickname: boolean, showAmount: boolean }
  lastSeenPatchNotes?: string
}

const store = new Store<Settings>({
  defaults: {
    wsPort: 3005,
    httpPort: 3006,
    streamerId: '',
    signatureBalloons: '',
    customBalloons: [],
    streamerNameProfile: '',
    streamerUrlProfile: '',
    hasCompletedWelcome: false,
    autoAdd: true,
    minAmount: 0,
    autoAddAd: true,
    minAmountAd: 0,
    autoAddChallenge: true,
    minAmountChallenge: 0,
    autoAddBattle: true,
    minAmountBattle: 0,
    useSignatureForMissions: false,
    snapToStacks: true,
    newCardPosition: 'middle-left',
    design: { showNickname: true, showAmount: true },
    lastSeenPatchNotes: ''
  }
})

// 창이 닫힌 뒤 파괴된 webContents에 send하면 메인 프로세스가 죽는다 — 항상 이 헬퍼를 통해 보낸다
function sendToRenderer(channel: string, payload?: unknown) {
  if (win && !win.isDestroyed()) {
    win.webContents.send(channel, payload)
  }
}

const MIME_MAP: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'application/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.map': 'application/json',
}

function startHttpServer(port: number) {
  // close()는 비동기라 같은 포트로 즉시 재listen하면 EADDRINUSE로 서버가 죽는다
  if (httpServer) {
    const old = httpServer
    httpServer = null
    old.closeAllConnections?.()
    old.close(() => doStartHttpServer(port))
    return
  }
  doStartHttpServer(port)
}

function doStartHttpServer(port: number) {
  const serveDir = VITE_DEV_SERVER_URL
    ? path.join(process.env.APP_ROOT!, 'dist')
    : RENDERER_DIST

  httpServer = http.createServer((req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*')
    res.setHeader('Access-Control-Allow-Methods', 'GET')
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type')

    const rawUrl = req.url || '/'
    let urlPath = rawUrl.split('?')[0]

    if (urlPath === '/') urlPath = '/index.html'

    if (VITE_DEV_SERVER_URL) {
      // 개발 모드는 Vite로 그대로 넘긴다. ?import 같은 쿼리를 지우면 JSON, 이미지 import가 원본 파일로 와서 OBS 화면이 통째로 안 뜬다
      const targetUrl = new URL(rawUrl, VITE_DEV_SERVER_URL)

      const proxyReq = http.request(targetUrl.href, { method: 'GET' }, (proxyRes) => {
        res.writeHead(proxyRes.statusCode || 200, proxyRes.headers)
        proxyRes.pipe(res)
      })
      proxyReq.on('error', () => {
        res.writeHead(502)
        res.end('Proxy Error')
      })
      proxyReq.end()
      return
    }

    const filePath = path.join(serveDir, urlPath)

    const rel = path.relative(serveDir, filePath)
    if (rel.startsWith('..') || path.isAbsolute(rel)) {
      res.writeHead(403)
      res.end('Forbidden')
      return
    }

    const ext = path.extname(filePath).toLowerCase()
    const contentType = MIME_MAP[ext] || 'application/octet-stream'

    fs.readFile(filePath, (err, data) => {
      if (err) {
        if (err.code === 'ENOENT') {
          fs.readFile(path.join(serveDir, 'index.html'), (err2, indexData) => {
            if (err2) {
              res.writeHead(404)
              res.end('Not Found')
            } else {
              res.writeHead(200, { 'Content-Type': 'text/html' })
              res.end(indexData)
            }
          })
        } else {
          res.writeHead(500)
          res.end('Internal Server Error')
        }
        return
      }

      res.writeHead(200, { 'Content-Type': contentType })
      res.end(data)
    })
  })

  httpServer.listen(port, () => {
    console.log(`[Main] HTTP server started on port ${port} — OBS Browser Source: http://localhost:${port}`)
  })

  httpServer.on('error', (err: any) => {
    console.error('[Main] HTTP server error:', err)
  })
}

function broadcastToWsClients(type: string, payload: any) {
  if (!wss) return
  const message = JSON.stringify({ type, payload })
  wss.clients.forEach((client) => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(message)
    }
  })
}

function startWebSocketServer(port: number) {
  // close()는 비동기라 같은 포트로 즉시 재생성하면 EADDRINUSE가 난다
  if (wss) {
    const old = wss
    wss = null
    old.clients.forEach((client) => client.terminate())
    old.close(() => doStartWebSocketServer(port))
    return
  }
  doStartWebSocketServer(port)
}

function doStartWebSocketServer(port: number) {
  try {
    wss = new WebSocketServer({ port })
  } catch (error) {
    console.error('Failed to start WebSocket server:', error)
    return
  }
  console.log(`WebSocket server started on port ${port}`)

  // 포트 사용 중 등의 에러는 비동기 'error' 이벤트로 온다 — 리스너가 없으면 앱 전체가 크래시한다
  wss.on('error', (err) => {
    console.error('[Main] WebSocket server error:', err)
  })

  wss.on('connection', (ws) => {
    console.log('Client connected')

    ws.send(JSON.stringify({
      type: 'full-state',
      payload: currentState
    }))

    ws.on('message', (message) => {
      const msgStr = message.toString()
      console.log('Received:', msgStr)

      try {
        const parsed = JSON.parse(msgStr)
        if (parsed.type) {
          return
        }
      } catch {
      }

      // 형식: Type/Nickname/Amount 또는 Nickname/Amount
      // 닉네임에 '/'가 포함될 수 있으므로 첫 조각(타입)과 마지막 조각(개수)만 떼고 가운데를 닉네임으로 합친다
      if (msgStr.includes('/')) {
        const parts = msgStr.split('/')
        if (parts.length < 2) return
        const amount = parseInt(parts[parts.length - 1], 10)
        if (isNaN(amount)) return

        let type: 'Normal' | 'Ad' | 'Challenge' | 'Battle' = 'Normal'
        let nickname: string
        if (parts.length === 2) {
          nickname = parts[0]
        } else {
          const typeStr = parts[0]
          type = typeStr === 'Ad' ? 'Ad'
            : typeStr === 'Challenge' ? 'Challenge'
            : typeStr === 'Battle' ? 'Battle'
            : 'Normal'
          nickname = parts.slice(1, -1).join('/')
        }
        sendToRenderer('new-donation', { type, nickname, amount })
      }
    })
  })
}

function getInitialBounds(): WindowBounds {
  const { screen } = electron
  const saved = store.get('windowBounds')
  const workArea = screen.getPrimaryDisplay().workAreaSize

  // 저장된 크기가 없으면 1920×1080, 화면보다 크면 화면 안에 들어가는 16:9 크기로 줄인다
  let width = saved?.width ?? BASE_WIDTH
  width = Math.min(width, workArea.width, Math.floor(workArea.height * BASE_WIDTH / BASE_HEIGHT))
  width = Math.max(MIN_WIDTH, Math.round(width))
  const height = Math.round(width * BASE_HEIGHT / BASE_WIDTH)

  if (saved && typeof saved.x === 'number' && typeof saved.y === 'number') {
    // 저장된 위치가 연결된 모니터 안에 있을 때만 복원한다 (모니터를 뺀 경우 창이 화면 밖에 뜨는 것 방지)
    const visible = screen.getAllDisplays().some((d: any) => {
      const a = d.workArea
      return saved.x! + 100 > a.x && saved.x! < a.x + a.width - 100 && saved.y! >= a.y - 10 && saved.y! < a.y + a.height - 50
    })
    if (visible) return { x: saved.x, y: saved.y, width, height }
  }
  return { x: 0, y: 0, width, height }
}

function createWindow() {
  const bounds = getInitialBounds()

  win = new BrowserWindow({
    ...bounds,
    useContentSize: true,
    resizable: true,
    minWidth: MIN_WIDTH,
    minHeight: MIN_HEIGHT,
    fullscreenable: false,
    maximizable: false,
    icon: path.join(process.env.APP_ROOT!, 'build', 'icon.png'),
    frame: false,
    titleBarStyle: 'hidden',
    // 투명 창은 Windows에서 크기 조절이 되지 않으므로 캔버스와 같은 색의 불투명 창을 쓴다
    backgroundColor: '#222222',
    hasShadow: true,
    alwaysOnTop: false,
    skipTaskbar: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      webSecurity: false
    },
  })

  win.setAspectRatio(BASE_WIDTH / BASE_HEIGHT)

  let saveBoundsTimer: ReturnType<typeof setTimeout> | null = null
  const saveBounds = () => {
    if (saveBoundsTimer) clearTimeout(saveBoundsTimer)
    saveBoundsTimer = setTimeout(() => {
      if (!win || win.isDestroyed()) return
      const [x, y] = win.getPosition()
      const [width, height] = win.getContentSize()
      store.set('windowBounds', { x, y, width, height })
    }, 400)
  }
  win.on('resize', saveBounds)
  win.on('move', saveBounds)

  win.on('closed', () => {
    win = null
  })

  win.webContents.on('did-finish-load', () => {
    sendToRenderer('main-process-message', (new Date).toLocaleString())
  })

  if (VITE_DEV_SERVER_URL) {
    win.loadURL(VITE_DEV_SERVER_URL)
    win.webContents.openDevTools()
  } else {
    win.loadFile(path.join(RENDERER_DIST, 'index.html'))
  }
}


ipcMain.handle('get-settings', () => {
  return store.store
})

ipcMain.handle('fetch-image', async (_event: any, url: string) => {
  try {
    const response = await fetch(url)
    if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`)
    const arrayBuffer = await response.arrayBuffer()
    const buffer = Buffer.from(arrayBuffer)
    const base64 = buffer.toString('base64')
    const mimeType = response.headers.get('content-type') || 'image/png'
    return `data:${mimeType};base64,${base64}`
  } catch (error) {
    console.error('[Main] Fetch image failed:', error)
    return null
  }
})

ipcMain.handle('set-settings', (_event: any, newSettings: Partial<Settings>) => {
  // 포트와 창 위치는 렌더러에서 바꿀 수 없다
  const { wsPort: _ws, httpPort: _http, windowBounds: _wb, ...rest } = newSettings
  for (const [key, value] of Object.entries(rest)) {
    // @ts-ignore
    store.set(key, value)
  }
  return store.store
})

ipcMain.on('window-control', (_event: any, action: string) => {
  if (!win || win.isDestroyed()) return
  if (action === 'minimize') win.minimize()
  if (action === 'close') win.close()
})

ipcMain.on('state-sync', (_event: any, state: any) => {
  currentState = state
  broadcastToWsClients('state-update', state)
})

ipcMain.on('log', (_event: any, message: any) => {
  console.log('[Renderer]', message)
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
    win = null
  }
})

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow()
  }
})

app.whenReady().then(() => {
  createWindow()
  // 예전 버전에서 포트를 바꿔 저장했더라도 고정 포트로 되돌린다
  store.set('wsPort', WS_PORT)
  store.set('httpPort', HTTP_PORT)
  startWebSocketServer(WS_PORT)
  startHttpServer(HTTP_PORT)

  if (!VITE_DEV_SERVER_URL) {
    autoUpdater.autoDownload = false
    autoUpdater.autoInstallOnAppQuit = false

    autoUpdater.setFeedURL({
      provider: 'github',
      owner: 'dinoosaur726',
      repo: 'BalloonWall'
    })

    autoUpdater.on('update-available', (info: any) => {
      console.log('[AutoUpdater] Update available:', info.version)
      sendToRenderer('update-available', {
        version: info.version,
        releaseNotes: info.releaseNotes
      })
    })

    autoUpdater.on('update-not-available', () => {
      console.log('[AutoUpdater] Already up to date')
      sendToRenderer('update-not-available')
    })

    autoUpdater.on('download-progress', (progress: any) => {
      sendToRenderer('update-progress', {
        percent: Math.round(progress.percent)
      })
    })

    autoUpdater.on('update-downloaded', () => {
      console.log('[AutoUpdater] Update downloaded, ready to install')
      sendToRenderer('update-downloaded')
    })

    autoUpdater.on('error', (err: Error) => {
      console.error('[AutoUpdater] Error:', err.message)
      sendToRenderer('update-error', { reason: 'failed' })
    })

    setTimeout(() => {
      autoUpdater.checkForUpdates().catch((err: Error) => {
        console.error('[AutoUpdater] Check failed:', err.message)
      })
    }, 3000)
  }
})

ipcMain.on('download-update', () => {
  autoUpdater.downloadUpdate().catch((err: Error) => {
    console.error('[AutoUpdater] Download failed:', err.message)
  })
})

ipcMain.on('install-update', () => {
  autoUpdater.quitAndInstall(false, true)
})

ipcMain.on('check-for-update', () => {
  // 개발 모드(npm run dev)에서는 업데이터가 꺼져 있어 확인 요청이 아무 응답 없이 끝난다. 화면에 이유를 알린다
  if (!app.isPackaged || VITE_DEV_SERVER_URL) {
    sendToRenderer('update-error', { reason: 'dev' })
    return
  }
  autoUpdater.checkForUpdates().catch((err: Error) => {
    console.error('[AutoUpdater] Manual check failed:', err.message)
    sendToRenderer('update-error', { reason: 'failed' })
  })
})

ipcMain.on('open-external', (_event: any, url: string) => {
  shell.openExternal(url)
})
