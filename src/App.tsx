import React, { useEffect, useState, useRef } from 'react'
import {
  DndContext,
  DragOverlay,
  useSensor,
  useSensors,
  MouseSensor,
  TouchSensor,
  DragStartEvent,
  DragEndEvent,
  useDroppable,
  pointerWithin
} from '@dnd-kit/core'
import { useStore } from './store'
import { Stack } from './components/Stack'
import { Card } from './components/Card'
import { SettingsModal } from './components/SettingsModal'
import { WelcomeModal } from './components/WelcomeModal'
import UpdateNotification from './components/UpdateNotification'
import { PatchNotesModal } from './components/PatchNotesModal'
import packageJson from '../package.json'
import { isElectron } from './utils/env'
import { IconButton, Icon } from './components/ui'
import {
  REM,
  STEP_REM,
  CARD_WIDTH_REM,
  BASE_HEIGHT_REM,
  SNAP_DIST_PX,
  IMG_HEIGHT_REM
} from './constants'

// 풍벽지는 항상 1920×1080 좌표로 그린다. 앱 창이 작아지면 화면 전체를 같은 비율로 축소해서 보여줄 뿐,
// 카드 위치와 크기 데이터는 그대로라 OBS 브라우저 소스(1920×1080)에는 영향이 없다.
const BASE_W = 1920
const BASE_H = 1080

// Augment React CSSProperties for Electron Drag Regions
declare module 'react' {
  interface CSSProperties {
    WebkitAppRegion?: 'drag' | 'no-drag'
  }
}

function App() {
  const { stacks, cards, settings, handleDonation, moveCardsToStack, moveCardsToCanvas, initSettings, updateStackScale, loadState } = useStore()

  const inElectron = isElectron()

  const [activeId, setActiveId] = useState<string | null>(null)
  const [showSettings, setShowSettings] = useState(false)
  const [dragStartPos, setDragStartPos] = useState<{ x: number, y: number } | null>(null)
  const [patchNotesDismissed, setPatchNotesDismissed] = useState(false)
  const wsRef = useRef<WebSocket | null>(null)
  const [viewScale, setViewScale] = useState(1)
  // 카드 이미지를 실제로 찍히는 픽셀 수로 그리기 위한 배율. OBS에서는 1이다
  const pixelRatio = viewScale * window.devicePixelRatio

  useEffect(() => {
    if (!inElectron) return
    const update = () => setViewScale(Math.min(window.innerWidth / BASE_W, window.innerHeight / BASE_H))
    update()
    window.addEventListener('resize', update)
    return () => window.removeEventListener('resize', update)
  }, [])

  const { setNodeRef: setCanvasRef } = useDroppable({
    id: 'canvas'
  })

  const sensors = useSensors(
    useSensor(MouseSensor, {
      activationConstraint: {
        distance: settings.snapToStacks ? 5 : 0,
      },
    }),
    useSensor(TouchSensor)
  )

  useEffect(() => {
    if (inElectron) {
      window.ipcRenderer.invoke('get-settings').then((savedSettings) => {
        if (savedSettings) initSettings(savedSettings)
      }).catch(err => console.error(err))

      const handleNewDonation = (_event: any, data: { type: 'Normal' | 'Ad' | 'Challenge' | 'Battle', nickname: string, amount: number }) => {
        window.ipcRenderer.send('log', `[App] Received donation: ${data.type}/${data.nickname}/${data.amount}`);
        handleDonation(data.type, data.nickname, data.amount)
      }

      window.ipcRenderer.removeAllListeners('new-donation')
      window.ipcRenderer.on('new-donation', handleNewDonation)

      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          setShowSettings(prev => !prev)
        }
      }
      window.addEventListener('keydown', handleKeyDown)

      return () => {
        window.ipcRenderer.removeAllListeners('new-donation')
        window.removeEventListener('keydown', handleKeyDown)
      }
    } else {
      // 언마운트(또는 StrictMode 재실행) 후에도 onclose 재연결 타이머가 살아남지 않도록 정리한다
      let disposed = false
      let reconnectTimer: ReturnType<typeof setTimeout> | null = null

      const connectWs = () => {
        if (disposed) return
        const urlParams = new URLSearchParams(window.location.search)
        const wsPort = urlParams.get('wsPort') || '3005'
        const wsHost = window.location.hostname || 'localhost'
        const wsUrl = `ws://${wsHost}:${wsPort}`

        console.log(`[BrowserMode] Connecting to WebSocket: ${wsUrl}`)
        const ws = new WebSocket(wsUrl)
        wsRef.current = ws

        ws.onopen = () => {
          console.log('[BrowserMode] WebSocket connected')
        }

        ws.onmessage = (event) => {
          try {
            const msg = JSON.parse(event.data)

            if (msg.type === 'full-state' || msg.type === 'state-update') {
              const { cards, stacks, settings: syncSettings, history } = msg.payload
              loadState({
                cards: cards || {},
                stacks: stacks || {},
                settings: syncSettings ? { ...useStore.getState().settings, ...syncSettings } : useStore.getState().settings,
                history: history || []
              })
            }
          } catch (err) {
            console.error('[BrowserMode] Failed to parse WS message:', err)
          }
        }

        ws.onclose = () => {
          if (disposed) return
          console.log('[BrowserMode] WebSocket disconnected, reconnecting in 3s...')
          reconnectTimer = setTimeout(connectWs, 3000)
        }

        ws.onerror = (err) => {
          console.error('[BrowserMode] WebSocket error:', err)
          ws.close()
        }
      }

      connectWs()

      return () => {
        disposed = true
        if (reconnectTimer) clearTimeout(reconnectTimer)
        if (wsRef.current) {
          wsRef.current.close()
          wsRef.current = null
        }
      }
    }
  }, [])

  const handleDragStart = (event: DragStartEvent) => {
    setActiveId(event.active.id as string)
    const sourceStackEntry = Object.values(stacks).find(s => s.cardIds.includes(event.active.id as string))
    if (sourceStackEntry) {
      setDragStartPos({ x: sourceStackEntry.x, y: sourceStackEntry.y })
    }
  }

  const getDraggedGroup = (activeId: string | null) => {
    if (!activeId) return []
    const sourceStackEntry = Object.values(stacks).find(s => s.cardIds.includes(activeId))
    if (!sourceStackEntry) return []
    const index = sourceStackEntry.cardIds.indexOf(activeId)
    return sourceStackEntry.cardIds.slice(0, index + 1)
  }

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over, delta } = event
    setActiveId(null)
    setDragStartPos(null)

    const draggedGroup = getDraggedGroup(active.id as string)
    if (draggedGroup.length === 0) return

    if (over && over.id !== 'canvas') {
      let targetStackId = over.id as string
      const targetStackEntry = Object.entries(stacks).find(([sId, s]) => sId === targetStackId || s.cardIds.includes(targetStackId))
      if (targetStackEntry) {
        targetStackId = targetStackEntry[0]
        const sourceStack = Object.values(stacks).find(s => s.cardIds.includes(active.id as string))
        const isSameStack = sourceStack && sourceStack.id === targetStackId
        if (!isSameStack || settings.snapToStacks) {
          moveCardsToStack(draggedGroup, targetStackId)
          return
        }
      }
    }

    if (dragStartPos) {
      // 드래그 거리는 화면 픽셀이므로 축소 비율로 나눠 캔버스 좌표로 바꾼다
      const newX = dragStartPos.x + delta.x / viewScale
      const newY = dragStartPos.y + delta.y / viewScale

      const WINDOW_W = inElectron ? BASE_W : window.innerWidth
      const WINDOW_H = inElectron ? BASE_H : window.innerHeight

      const sourceStackEntry = Object.values(stacks).find(s => s.cardIds.includes(active.id as string))
      const currentScale = sourceStackEntry ? sourceStackEntry.scale : 1

      const cardWidth = CARD_WIDTH_REM * REM * currentScale
      const cardCount = draggedGroup.length
      const totalHeight = ((cardCount - 1) * STEP_REM + BASE_HEIGHT_REM) * REM * currentScale

      let finalX = newX
      let finalY = newY

      if (finalX < SNAP_DIST_PX) finalX = 0
      if (finalY < SNAP_DIST_PX) finalY = 0
      if (finalX + cardWidth > WINDOW_W - SNAP_DIST_PX) finalX = WINDOW_W - cardWidth
      if (finalY + totalHeight > WINDOW_H - SNAP_DIST_PX) finalY = WINDOW_H - totalHeight

      // 화면보다 큰 스택은 하단 스냅 시 y가 음수가 되어 화면 위로 사라진다 — 상단 기준으로 고정
      finalX = Math.max(0, finalX)
      finalY = Math.max(0, finalY)

      if (settings.snapToStacks) {
        for (const stack of Object.values(stacks)) {
          if (activeId && stack.cardIds.includes(activeId) && draggedGroup.length === stack.cardIds.length) {
            continue
          }

          const otherScale = stack.scale
          const otherW = CARD_WIDTH_REM * REM * otherScale

          if (Math.abs(finalX - (stack.x + otherW)) < SNAP_DIST_PX) {
            finalX = stack.x + otherW + 1
            if (Math.abs(finalY - stack.y) < SNAP_DIST_PX) finalY = stack.y
          }

          if (Math.abs((finalX + cardWidth) - stack.x) < SNAP_DIST_PX) {
            finalX = stack.x - cardWidth - 1
            if (Math.abs(finalY - stack.y) < SNAP_DIST_PX) finalY = stack.y
          }
        }
      }

      // 축소된 창의 드래그 거리는 소수점 좌표가 되어 OBS에서 카드 경계가 흐려진다
      moveCardsToCanvas(draggedGroup, Math.round(finalX), Math.round(finalY))
    }
  }

  const draggedGroupCards = getDraggedGroup(activeId)

  const getBackgroundClass = () => {
    if (!inElectron) {
      return 'bg-transparent'
    }
    return 'bg-[#222]'
  }

  return (
    <>
      <DndContext
        sensors={sensors}
        collisionDetection={pointerWithin}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
      >
        {inElectron && (
          <div
            className="ui group fixed top-0 left-0 w-full h-8 z-[9000] flex items-center justify-between pl-3 pr-1 opacity-0 hover:opacity-100 transition-opacity duration-150 bg-black/60 cursor-move"
            style={{ WebkitAppRegion: 'drag' }}
          >
            <span className="text-[11.5px] font-medium text-white/60 select-none">풍벽지</span>
            <div className="flex items-center" style={{ WebkitAppRegion: 'no-drag' }}>
              <IconButton label="최소화" className="w-9 h-7 rounded-md" onClick={() => window.ipcRenderer.send('window-control', 'minimize')}>{Icon.minimize}</IconButton>
              <IconButton label="닫기" className="w-9 h-7 rounded-md hover:bg-ui-danger hover:text-white" onClick={() => window.ipcRenderer.send('window-control', 'close')}>{Icon.close}</IconButton>
            </div>
          </div>
        )}

        {inElectron && !showSettings && (
          <button
            onClick={() => setShowSettings(true)}
            aria-label="설정"
            title="설정 (Esc)"
            style={{ zIndex: 9999, WebkitAppRegion: 'no-drag' }}
            className="fixed top-11 right-4 w-10 h-10 flex items-center justify-center rounded-xl bg-[#151517]/80 text-white/60 border border-white/[0.08] shadow-[0_4px_16px_rgba(0,0,0,0.35)] hover:text-white hover:bg-[#1c1c1f] active:translate-y-px transition-colors pointer-events-auto"
          >
            {Icon.settings}
          </button>
        )}

        {inElectron && showSettings && <SettingsModal onClose={() => setShowSettings(false)} />}
        {inElectron && <UpdateNotification />}
        {inElectron && settings.hasCompletedWelcome === false && <WelcomeModal />}
        {inElectron && settings.hasCompletedWelcome !== false && settings.lastSeenPatchNotes !== packageJson.version && !patchNotesDismissed && <PatchNotesModal onDismiss={() => setPatchNotesDismissed(true)} />}

        <CanvasFrame enabled={inElectron} scale={viewScale}>
        <div
          ref={setCanvasRef}
          className={`relative w-full h-full pointer-events-auto transition-colors duration-300 overflow-hidden ${getBackgroundClass()}`}
        >
          {Object.values(stacks).map(stack => {
            const scale = stack.scale

            return (
              <Stack key={stack.id} id={stack.id} x={stack.x} y={stack.y} scale={scale} onScale={(delta) => {
                updateStackScale(stack.id, delta)
              }}>
                {stack.cardIds.map((cardId, index) => {
                  const isGhost = activeId && (activeId === cardId || draggedGroupCards.includes(cardId))

                  const cardData = cards[cardId]
                  if (!cardData) return null

                  const dynamicMargin = index > 0 ? `-${IMG_HEIGHT_REM * scale}rem` : '0'
                  // 50 - index 방식은 51번째 카드부터 z-index가 음수가 되어 캔버스 배경 뒤로 사라진다
                  const zIndex = stack.cardIds.length - index
                  const shouldHideImage = index > 0

                  return (
                    <div
                      key={cardId}
                      className={isGhost ? "opacity-0" : "opacity-100"}
                      style={{
                        marginTop: dynamicMargin,
                        zIndex: zIndex
                      }}
                    >
                      <Card
                        {...cardData}
                        index={index}
                        scale={scale}
                        pixelRatio={pixelRatio}
                        hideImage={shouldHideImage}
                        joinAbove={shouldHideImage && !(activeId && draggedGroupCards.includes(stack.cardIds[index - 1]))}
                      />
                    </div>
                  )
                })}
              </Stack>
            )
          })}
        </div>
        </CanvasFrame>

        <DragOverlay zIndex={10000} dropAnimation={null}>
          {activeId && (
            // 축소된 창에서는 래퍼 폭이 축소된 카드 폭이라 가운데 정렬되면 미리보기가 옆으로 밀린다. 폭을 지정하지 않고 왼쪽 위 기준으로만 축소한다
            <div style={inElectron ? { transform: `scale(${viewScale})`, transformOrigin: 'top left', width: 'max-content', display: 'flow-root' } : undefined}>
            <div
              className="flex flex-col items-start"
              style={{
                marginTop: `-${(draggedGroupCards.length - 1) * STEP_REM * (Object.values(stacks).find(s => s.cardIds.includes(activeId))?.scale || 1)}rem`
              }}
            >
              {draggedGroupCards.map((cardId, i) => {
                const cardData = cards[cardId]
                if (!cardData) return null
                const sourceStack = Object.values(stacks).find(s => s.cardIds.includes(activeId))
                const scale = sourceStack ? sourceStack.scale : 1

                const dynamicMargin = i > 0 ? `-${IMG_HEIGHT_REM * scale}rem` : '0'

                return (
                  <div
                    key={cardId}
                    style={{
                      marginTop: dynamicMargin,
                      zIndex: draggedGroupCards.length - i
                    }}
                  >
                    <Card
                      {...cardData}
                      index={i}
                      scale={scale}
                      pixelRatio={pixelRatio}
                      isOverlay
                      hideImage={i > 0}
                    />
                  </div>
                )
              })}
            </div>
            </div>
          )}
        </DragOverlay>
      </DndContext>
    </>
  )
}
// Electron 창에서는 1920×1080 캔버스를 창 크기에 맞게 축소해 가운데 둔다. OBS(브라우저)에서는 그대로 그린다.
function CanvasFrame({ enabled, scale, children }: { enabled: boolean, scale: number, children: React.ReactNode }) {
  if (!enabled) return <>{children}</>
  return (
    <div className="fixed inset-0 flex items-center justify-center overflow-hidden bg-[#161616]">
      <div className="relative shrink-0" style={{ width: BASE_W * scale, height: BASE_H * scale }}>
        <div className="absolute top-0 left-0" style={{ width: BASE_W, height: BASE_H, transform: `scale(${scale})`, transformOrigin: 'top left' }}>
          {children}
        </div>
      </div>
    </div>
  )
}

export default App
