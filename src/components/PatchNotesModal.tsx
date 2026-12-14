import React from 'react'
import { useStore } from '../store'
import { isElectron } from '../utils/env'
import packageJson from '../../package.json'
import { UPDATE_LOG } from '../patchNotes'
import { Overlay, Button, IconButton, Icon, openExternal } from './ui'

interface PatchNotesModalProps {
    onDismiss: () => void
}

export const PatchNotesModal: React.FC<PatchNotesModalProps> = ({ onDismiss }) => {
    const { setSettings } = useStore()
    const entry = UPDATE_LOG.find(e => e.version === packageJson.version) ?? UPDATE_LOG[0]

    const handleDontShowAgain = () => {
        const newSettings = { lastSeenPatchNotes: packageJson.version }
        setSettings(newSettings)
        if (isElectron()) {
            window.ipcRenderer.invoke('set-settings', newSettings)
        }
    }

    return (
        <Overlay z={9999} dim="strong">
            <div className="w-[480px] max-w-full rounded-2xl bg-ui-surface shadow-dialog flex flex-col animate-ui-rise" style={{ maxHeight: 'calc(100vh - 48px)' }}>
                <header className="flex items-start justify-between gap-4 px-7 pt-6 pb-4 shrink-0">
                    <div>
                        <div className="text-[12px] font-medium text-ui-accent">새 버전</div>
                        <h2 className="text-[19px] font-semibold tracking-[-0.015em] mt-0.5">v{entry.version}에서 바뀐 점</h2>
                    </div>
                    <IconButton label="닫기" onClick={onDismiss} className="-mr-2">{Icon.close}</IconButton>
                </header>

                <div className="ui-scroll flex-1 min-h-0 overflow-y-auto px-7 pb-2 space-y-4">
                    {entry.items.map((item, i) => item.heading ? (
                        <div key={i} className="text-[11.5px] font-semibold text-ui-mute pt-1">{item.title}</div>
                    ) : (
                        <div key={i} className="flex gap-3">
                            <span className="shrink-0 w-1 h-1 rounded-full bg-ui-accent mt-[9px]" />
                            <div>
                                {item.title && <div className="text-[13px] font-semibold">{item.title}</div>}
                                {item.description && <p className="text-[12.5px] text-ui-sub leading-relaxed mt-0.5">{item.description}</p>}
                                {item.link && (
                                    <button onClick={() => openExternal(item.link!)} className="inline-flex items-center gap-1 mt-1 text-[12px] text-ui-accent hover:text-ui-accent-hover">
                                        블루프린트 받기 {Icon.external}
                                    </button>
                                )}
                            </div>
                        </div>
                    ))}
                </div>

                <footer className="flex justify-end gap-2 px-7 py-5 shrink-0">
                    <Button variant="ghost" onClick={handleDontShowAgain}>다시 보지 않기</Button>
                    <Button variant="primary" onClick={onDismiss}>확인</Button>
                </footer>
            </div>
        </Overlay>
    )
}
