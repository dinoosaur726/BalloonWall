import { useState, useEffect, useRef } from 'react'
import { isElectron } from '../utils/env'
import { Button, Icon } from './ui'
import { requestUpdateCheck, UPDATE_CHECK_EVENT as CHECK_EVENT } from '../utils/updateCheck'

type UpdateState = 'idle' | 'checking' | 'available' | 'downloading' | 'ready' | 'uptodate' | 'failed' | 'dev'

interface UpdateInfo {
    version: string
}

export default function UpdateNotification() {
    const [state, setState] = useState<UpdateState>('idle')
    const [info, setInfo] = useState<UpdateInfo | null>(null)
    const [progress, setProgress] = useState(0)
    const [dismissed, setDismissed] = useState(false)
    // 시작할 때 자동 확인의 "최신 버전"이나 실패는 띄우지 않고, 직접 확인을 눌렀을 때만 알린다
    const manualRef = useRef(false)
    const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

    const showBriefly = (next: UpdateState) => {
        manualRef.current = false
        setState(next)
        setDismissed(false)
        if (hideTimer.current) clearTimeout(hideTimer.current)
        hideTimer.current = setTimeout(() => setDismissed(true), 3000)
    }

    useEffect(() => {
        if (!isElectron()) return

        const onCheck = () => {
            manualRef.current = true
            if (hideTimer.current) clearTimeout(hideTimer.current)
            setState('checking')
            setDismissed(false)
            window.ipcRenderer.send('check-for-update')
            // 네트워크가 멈추면 응답이 오지 않을 수 있어 일정 시간 뒤 실패로 정리한다
            hideTimer.current = setTimeout(() => {
                if (manualRef.current) showBriefly('failed')
            }, 20000)
        }

        const onAvailable = (_event: any, data: UpdateInfo) => {
            manualRef.current = false
            if (hideTimer.current) clearTimeout(hideTimer.current)
            setInfo(data)
            setState('available')
            setDismissed(false)
        }

        const onProgress = (_event: any, data: { percent: number }) => {
            setProgress(data.percent)
        }

        const onDownloaded = () => {
            setState('ready')
        }

        const onNotAvailable = () => {
            if (manualRef.current) showBriefly('uptodate')
        }

        const onError = (_event: any, data: { reason: 'dev' | 'failed' }) => {
            if (!manualRef.current) return
            showBriefly(data?.reason === 'dev' ? 'dev' : 'failed')
        }

        window.addEventListener(CHECK_EVENT, onCheck)
        window.ipcRenderer.on('update-error', onError)
        window.ipcRenderer.on('update-available', onAvailable)
        window.ipcRenderer.on('update-not-available', onNotAvailable)
        window.ipcRenderer.on('update-progress', onProgress)
        window.ipcRenderer.on('update-downloaded', onDownloaded)

        return () => {
            window.removeEventListener(CHECK_EVENT, onCheck)
            if (hideTimer.current) clearTimeout(hideTimer.current)
            window.ipcRenderer.off('update-error', onError)
            window.ipcRenderer.off('update-available', onAvailable)
            window.ipcRenderer.off('update-not-available', onNotAvailable)
            window.ipcRenderer.off('update-progress', onProgress)
            window.ipcRenderer.off('update-downloaded', onDownloaded)
        }
    }, [])

    if (!isElectron() || state === 'idle' || dismissed) return null

    const spinner = (
        <svg className="animate-spin h-4 w-4 text-ui-accent" viewBox="0 0 24 24" fill="none">
            <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.25" strokeWidth="2.5" />
            <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
        </svg>
    )

    return (
        <div className="ui fixed bottom-5 left-1/2 -translate-x-1/2 z-[10000] animate-slide-up" style={{ WebkitAppRegion: 'no-drag' }}>
            <div className="w-[420px] rounded-xl bg-ui-raised shadow-pop px-4 py-3">
                {state === 'available' && (
                    <div className="flex items-center gap-3">
                        <span className="w-2 h-2 rounded-full bg-ui-accent shrink-0" />
                        <div className="flex-1 min-w-0">
                            <div className="text-[13px] font-semibold">v{info?.version}</div>
                        </div>
                        <Button size="sm" variant="ghost" onClick={() => setDismissed(true)}>나중에</Button>
                        <Button
                            size="sm"
                            variant="primary"
                            onClick={() => {
                                setState('downloading')
                                window.ipcRenderer.send('download-update')
                            }}
                        >
                            업데이트 하기
                        </Button>
                    </div>
                )}

                {state === 'downloading' && (
                    <div className="space-y-2.5 py-0.5">
                        <div className="flex items-center gap-3">
                            {spinner}
                            <div className="flex-1 text-[13px] font-semibold">받는 중</div>
                            <div className="text-[12px] text-ui-sub tabular-nums">{progress}%</div>
                        </div>
                        <div className="h-1 bg-white/[0.08] rounded-full overflow-hidden">
                            <div className="h-full bg-ui-accent rounded-full transition-[width] duration-300" style={{ width: `${progress}%` }} />
                        </div>
                    </div>
                )}

                {state === 'ready' && (
                    <div className="flex items-center gap-3">
                        <span className="text-ui-ok shrink-0">{Icon.check}</span>
                        <div className="flex-1 min-w-0">
                            <div className="text-[13px] font-semibold">설치 준비 완료</div>
                            <div className="text-[12px] text-ui-mute">재시작 시 적용</div>
                        </div>
                        <Button size="sm" variant="ghost" onClick={() => setDismissed(true)}>나중에</Button>
                        <Button size="sm" variant="primary" onClick={() => window.ipcRenderer.send('install-update')}>지금 재시작</Button>
                    </div>
                )}

                {state === 'checking' && (
                    <div className="flex items-center gap-3">
                        {spinner}
                        <div className="text-[13px]">업데이트 확인 중</div>
                    </div>
                )}

                {state === 'failed' && (
                    <div className="flex items-center gap-3">
                        <span className="w-2 h-2 rounded-full bg-ui-danger shrink-0" />
                        <div className="flex-1 text-[13px]">업데이트 확인 실패</div>
                        <Button size="sm" variant="ghost" onClick={requestUpdateCheck}>다시 시도</Button>
                    </div>
                )}

                {state === 'dev' && (
                    <div className="flex items-center gap-3">
                        <span className="w-2 h-2 rounded-full bg-white/30 shrink-0" />
                        <div className="text-[13px]">개발 모드, 설치 버전에서만 확인 가능</div>
                    </div>
                )}

                {state === 'uptodate' && (
                    <div className="flex items-center gap-3">
                        <span className="text-ui-ok shrink-0">{Icon.check}</span>
                        <div className="text-[13px]">최신 버전</div>
                    </div>
                )}
            </div>
        </div>
    )
}
