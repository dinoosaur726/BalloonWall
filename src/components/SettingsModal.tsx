import { requestUpdateCheck } from '../utils/updateCheck'
import React, { useState, useEffect, useRef, useMemo } from 'react'
import { v4 as uuidv4 } from 'uuid'
import { twMerge } from 'tailwind-merge'
import { useStore, clampStackToCanvas } from '../store'
import type { CustomBalloon, Stack, NewCardPosition } from '../store'
import appIcon from '../../build/icon.png'
import { isElectron } from '../utils/env'
import packageJson from '../../package.json'
import { UPDATE_LOG } from '../patchNotes'
import { Button, IconButton, Switch, Checkbox, Input, Field, Section, Row, TypeTag, TYPE_META, Overlay, Icon, inputClass, openExternal } from './ui'

// 포트는 고정이므로 OBS 주소도 고정이다
const OBS_URL = 'http://localhost:3006?wsPort=3005'

type TabId = 'connect' | 'auto' | 'layout' | 'customBalloons' | 'history' | 'saves' | 'updates' | 'feedback' | 'about'

const NAV: { group: string, items: { id: TabId, label: string }[] }[] = [
    {
        group: '방송',
        items: [
            { id: 'connect', label: '연결' },
            { id: 'auto', label: '자동 생성' },
            { id: 'layout', label: '배치' },
            { id: 'customBalloons', label: '추가시그' },
        ]
    },
    {
        group: '기록',
        items: [
            { id: 'history', label: '후원 기록' },
            { id: 'saves', label: '저장 및 초기화' },
        ]
    },
    {
        group: '앱',
        items: [
            { id: 'updates', label: '업데이트 소식' },
            { id: 'feedback', label: '피드백' },
            { id: 'about', label: '정보' },
        ]
    }
]

// 저장 버튼으로 반영되는 설정들. 추가시그는 등록/삭제 즉시 저장된다.
const DRAFT_KEYS = [
    'streamerId', 'signatureBalloons', 'useSignatureForMissions',
    'autoAdd', 'minAmount', 'autoAddAd', 'minAmountAd', 'autoAddChallenge', 'minAmountChallenge', 'autoAddBattle', 'minAmountBattle',
    'newCardPosition', 'snapToStacks', 'design'
] as const

interface SettingsModalProps {
    onClose: () => void
}

// 한 번 누르면 확인 상태가 되고, 다시 눌러야 실행되는 버튼 (윈도우 기본 확인창 대신)
const ConfirmButton: React.FC<{ onConfirm: () => void, children: React.ReactNode, confirmLabel?: string, size?: 'sm' | 'md' }> = ({ onConfirm, children, confirmLabel = '삭제하기', size = 'sm' }) => {
    const [armed, setArmed] = useState(false)
    useEffect(() => {
        if (!armed) return
        const t = setTimeout(() => setArmed(false), 3000)
        return () => clearTimeout(t)
    }, [armed])
    return (
        <Button
            size={size}
            variant={armed ? 'primary' : 'ghost'}
            className={armed ? 'bg-ui-danger hover:bg-ui-danger' : 'text-ui-mute hover:text-ui-danger'}
            onClick={() => {
                if (armed) {
                    setArmed(false)
                    onConfirm()
                } else {
                    setArmed(true)
                }
            }}
        >
            {armed ? confirmLabel : children}
        </Button>
    )
}

export const SettingsModal: React.FC<SettingsModalProps> = ({ onClose }) => {
    const store = useStore()
    const { settings, history, setSettings, addCard, loadState } = store
    const [localSettings, setLocalSettings] = useState(() => ({
        ...settings,
        design: settings.design || { showNickname: true, showAmount: true }
    }))
    const [activeTab, setActiveTab] = useState<TabId>('connect')
    const [confirmReset, setConfirmReset] = useState(false)
    const [obsUrlCopied, setObsUrlCopied] = useState(false)

    const [newCustomAmount, setNewCustomAmount] = useState<number | ''>('')
    const [newCustomImage, setNewCustomImage] = useState<string>('')
    const [newCustomUseNormal, setNewCustomUseNormal] = useState(true)
    const [newCustomUseAd, setNewCustomUseAd] = useState(false)
    const [newCustomUseChallenge, setNewCustomUseChallenge] = useState(false)
    const [newCustomUseBattle, setNewCustomUseBattle] = useState(false)
    const [customBalloonError, setCustomBalloonError] = useState('')
    const fileInputRef = useRef<HTMLInputElement>(null)

    const [saveName, setSaveName] = useState('')
    const [savedInstances, setSavedInstances] = useState<string[]>([])
    const [saveError, setSaveError] = useState('')

    // 스토어 설정이 바뀌면(추가시그 등록 등) 반영하되, 아직 저장하지 않은 입력값은 유지한다
    useEffect(() => {
        setLocalSettings(prev => {
            const draft: Record<string, unknown> = {}
            DRAFT_KEYS.forEach(k => { draft[k] = (prev as any)[k] })
            return {
                ...settings,
                ...draft,
                design: (draft.design as typeof prev.design) || settings.design || { showNickname: true, showAmount: true }
            }
        })
        updateSavedInstances()
    }, [settings])

    const isDirty = useMemo(() => DRAFT_KEYS.some(k => JSON.stringify((localSettings as any)[k] ?? null) !== JSON.stringify((settings as any)[k] ?? null)), [localSettings, settings])

    const patch = (p: Partial<typeof localSettings>) => setLocalSettings(prev => ({ ...prev, ...p }))

    const updateSavedInstances = () => {
        const keys = Object.keys(localStorage).filter(k => k.startsWith('BW_SAVE_'))
        setSavedInstances(keys.map(k => k.replace('BW_SAVE_', '')))
    }

    const persist = (partial: Record<string, unknown>) => {
        if (isElectron()) {
            window.ipcRenderer.invoke('set-settings', partial)
        }
    }

    const handleSaveSettings = () => {
        const draft: Record<string, unknown> = {}
        DRAFT_KEYS.forEach(k => { draft[k] = (localSettings as any)[k] })
        setSettings(draft as any)
        persist(draft)
        onClose()
    }

    const discardDraft = () => {
        setLocalSettings({ ...settings, design: settings.design || { showNickname: true, showAmount: true } })
    }

    const writeSave = (name: string): boolean => {
        // 전체 스토어(액션 포함)가 아닌 데이터만 저장 + localStorage 용량 초과를 잡아준다
        const { cards, stacks, history: hist, settings: currentSettings } = useStore.getState()
        try {
            localStorage.setItem(`BW_SAVE_${name}`, JSON.stringify({ cards, stacks, history: hist, settings: currentSettings }))
            setSaveError('')
            return true
        } catch (e) {
            console.error('Failed to save instance:', e)
            setSaveError('저장 공간 부족. 오래된 저장을 삭제하거나 풍벽지 수를 줄이세요.')
            return false
        }
    }

    const saveInstance = () => {
        if (!saveName.trim()) return
        if (writeSave(saveName.trim())) {
            setSaveName('')
        }
        updateSavedInstances()
    }

    const loadInstance = (name: string) => {
        const raw = localStorage.getItem(`BW_SAVE_${name}`)
        if (!raw) return
        try {
            const parsed = JSON.parse(raw)
            // 설정(포트 등)은 복원하지 않는다 — 현재 서버 상태와 어긋나기 때문
            // 화면 밖 좌표로 저장된 구버전 스택은 캔버스 안으로 되돌린다
            const rawStacks: Record<string, Stack> = parsed.stacks || {}
            const stacks: Record<string, Stack> = {}
            Object.values(rawStacks).forEach(s => {
                stacks[s.id] = clampStackToCanvas(s)
            })
            loadState({
                cards: parsed.cards || {},
                stacks,
                history: parsed.history || []
            })
            setSaveError('')
            onClose()
        } catch (e) {
            console.error('Failed to load instance:', e)
            setSaveError('저장 데이터를 불러오지 못했습니다. 파일이 손상되었을 수 있습니다.')
        }
    }

    const deleteInstance = (name: string) => {
        localStorage.removeItem(`BW_SAVE_${name}`)
        updateSavedInstances()
    }

    const handleSaveAndReset = () => {
        if (!saveName.trim()) return
        if (!writeSave(saveName.trim())) {
            updateSavedInstances()
            return
        }
        updateSavedInstances()
        setSaveName('')
        store.resetState()
        setConfirmReset(false)
        onClose()
    }

    const handleDiscardAndReset = () => {
        store.resetState()
        setConfirmReset(false)
        onClose()
    }

    const setCustomBalloons = (list: CustomBalloon[]) => {
        setLocalSettings(prev => ({ ...prev, customBalloons: list }))
        setSettings({ customBalloons: list })
        persist({ customBalloons: list })
    }

    const addCustomBalloon = () => {
        setCustomBalloonError('')

        if (!newCustomAmount || newCustomAmount <= 0) {
            setCustomBalloonError('개수 입력 필요')
            return
        }
        if (!newCustomImage) {
            setCustomBalloonError('이미지 선택 필요')
            return
        }
        if (!newCustomUseNormal && !newCustomUseAd && !newCustomUseChallenge && !newCustomUseBattle) {
            setCustomBalloonError('적용할 종류 1개 이상 선택')
            return
        }

        const sigAmounts = (localSettings.signatureBalloons || '')
            .split(' ')
            .map(s => parseInt(s))
            .filter(n => !isNaN(n))

        if (sigAmounts.includes(newCustomAmount)) {
            setCustomBalloonError(`${newCustomAmount}개는 이미 시그니처 풍선으로 등록되어 있습니다.`)
            return
        }

        const existing = localSettings.customBalloons || []
        if (existing.some(cb => cb.amount === newCustomAmount)) {
            setCustomBalloonError(`${newCustomAmount}개는 이미 추가시그로 등록되어 있습니다.`)
            return
        }

        setCustomBalloons([...existing, {
            id: uuidv4(),
            amount: newCustomAmount,
            imageDataUrl: newCustomImage,
            useForNormal: newCustomUseNormal,
            useForAd: newCustomUseAd,
            useForChallenge: newCustomUseChallenge,
            useForBattle: newCustomUseBattle
        }])

        setNewCustomAmount('')
        setNewCustomImage('')
        setNewCustomUseNormal(true)
        setNewCustomUseAd(false)
        setNewCustomUseChallenge(false)
        setNewCustomUseBattle(false)
    }

    const currentNav = NAV.flatMap(g => g.items).find(i => i.id === activeTab)!

    return (
        <Overlay onBackdrop={isDirty ? undefined : onClose}>
            <div
                className="flex w-[860px] max-w-full rounded-2xl bg-ui-surface shadow-dialog overflow-hidden animate-ui-rise"
                style={{ height: 'min(640px, calc(100vh - 48px))' }}
            >
                {/* 사이드바 */}
                <nav className="w-[196px] shrink-0 bg-ui-sunken border-r border-ui-line flex flex-col">
                    <div className="flex items-center gap-2.5 px-4 h-14 shrink-0">
                        <img src={appIcon} alt="" className="w-7 h-7 rounded-lg" />
                        <div className="leading-tight">
                            <div className="text-[13px] font-semibold">풍벽지</div>
                            <div className="text-[11px] text-ui-mute">v{packageJson.version}</div>
                        </div>
                    </div>
                    <div className="ui-scroll flex-1 overflow-y-auto px-2 pb-3 space-y-4">
                        {NAV.map(group => (
                            <div key={group.group}>
                                <div className="px-2.5 pt-2 pb-1.5 text-[11px] font-medium text-ui-mute">{group.group}</div>
                                <div className="space-y-px">
                                    {group.items.map(item => {
                                        const active = activeTab === item.id
                                        return (
                                            <button
                                                key={item.id}
                                                onClick={() => setActiveTab(item.id)}
                                                className={twMerge(
                                                    'relative w-full text-left h-8 px-2.5 rounded-md text-[13px] transition-colors',
                                                    active ? 'bg-white/[0.07] text-ui-text font-semibold' : 'text-ui-sub hover:text-ui-text hover:bg-white/[0.035]'
                                                )}
                                            >
                                                {active && <span className="absolute left-0 top-2 bottom-2 w-[2px] rounded-full bg-ui-accent" />}
                                                {item.label}
                                            </button>
                                        )
                                    })}
                                </div>
                            </div>
                        ))}
                    </div>
                </nav>

                {/* 본문 */}
                <div className="flex-1 min-w-0 flex flex-col">
                    <header className="flex items-start justify-between gap-4 px-7 pt-5 pb-4 shrink-0">
                        <div>
                            <h2 className="text-[17px] font-semibold tracking-[-0.01em]">{currentNav.label}</h2>
                        </div>
                        <IconButton label="닫기 (Esc)" onClick={onClose} className="-mr-2">{Icon.close}</IconButton>
                    </header>

                    <div className="ui-scroll flex-1 overflow-y-auto px-7 pb-7 space-y-6">
                        {activeTab === 'connect' && (
                            <>
                                <Section flush>
                                    <Row title="OBS 브라우저 소스">
                                        <Button
                                            size="sm"
                                            variant={obsUrlCopied ? 'secondary' : 'primary'}
                                            className={twMerge('min-w-[96px]', obsUrlCopied && 'text-ui-ok')}
                                            onClick={() => {
                                                navigator.clipboard.writeText(OBS_URL).then(() => {
                                                    setObsUrlCopied(true)
                                                    setTimeout(() => setObsUrlCopied(false), 1600)
                                                })
                                            }}
                                        >
                                            {obsUrlCopied ? <>{Icon.check}복사됨</> : <>{Icon.copy}주소 복사</>}
                                        </Button>
                                    </Row>
                                </Section>

                                <Section title="시그니처 풍선">
                                    <div className="grid grid-cols-2 gap-4">
                                        <Field label="SOOP 아이디">
                                            <Input
                                                placeholder="방송국 주소의 아이디"
                                                value={localSettings.streamerId || ''}
                                                onChange={(e) => patch({ streamerId: e.target.value })}
                                            />
                                        </Field>
                                        <Field label="시그니처 개수">
                                            <Input
                                                placeholder="100 282 486"
                                                value={localSettings.signatureBalloons || ''}
                                                onChange={(e) => patch({ signatureBalloons: e.target.value })}
                                            />
                                        </Field>
                                    </div>
                                    <div className="mt-4 pt-4 border-t border-ui-line">
                                        <Checkbox
                                            checked={localSettings.useSignatureForMissions || false}
                                            onChange={(v) => patch({ useSignatureForMissions: v })}
                                        >
                                            도전미션, 대결미션에도 시그니처 이미지 쓰기
                                        </Checkbox>
                                    </div>
                                </Section>
                            </>
                        )}

                        {activeTab === 'auto' && (
                            <Section flush>
                                {([
                                    { type: 'Normal', enabledKey: 'autoAdd', amountKey: 'minAmount' },
                                    { type: 'Ad', enabledKey: 'autoAddAd', amountKey: 'minAmountAd' },
                                    { type: 'Challenge', enabledKey: 'autoAddChallenge', amountKey: 'minAmountChallenge' },
                                    { type: 'Battle', enabledKey: 'autoAddBattle', amountKey: 'minAmountBattle' },
                                ] as const).map(({ type, enabledKey, amountKey }) => {
                                    const enabled = (localSettings as any)[enabledKey] !== false
                                    const amount = (localSettings as any)[amountKey] ?? 0
                                    return (
                                        <Row key={type} title={TYPE_META[type].label}>
                                            <div className={twMerge('flex items-center gap-2 transition-opacity', !enabled && 'opacity-35 pointer-events-none')}>
                                                <span className="text-[12px] text-ui-mute">최소</span>
                                                <Input
                                                    type="number"
                                                    min={0}
                                                    value={amount}
                                                    disabled={!enabled}
                                                    onChange={(e) => patch({ [amountKey]: parseInt(e.target.value) || 0 } as any)}
                                                    className="w-[88px] h-8 text-right tabular-nums"
                                                />
                                                <span className="text-[12px] text-ui-mute mr-3">개</span>
                                            </div>
                                            <Switch label={`${type} 자동 생성`} checked={enabled} onChange={(v) => patch({ [enabledKey]: v } as any)} />
                                        </Row>
                                    )
                                })}
                            </Section>
                        )}

                        {activeTab === 'layout' && (
                            <>
                                <Section title="새 풍벽지 위치">
                                    <div className="flex items-center gap-6">
                                        <div className="relative w-[240px] shrink-0 rounded-lg bg-ui-sunken border border-ui-line-strong p-1.5" style={{ aspectRatio: '16 / 9' }}>
                                            <div className="grid grid-cols-3 grid-rows-3 gap-1 w-full h-full">
                                                {([
                                                    'top-left', 'top-center', 'top-right',
                                                    'middle-left', 'middle-center', 'middle-right',
                                                    'bottom-left', 'bottom-center', 'bottom-right'
                                                ] as NewCardPosition[]).map((pos) => {
                                                    const selected = (localSettings.newCardPosition || 'middle-left') === pos
                                                    return (
                                                        <button
                                                            key={pos}
                                                            aria-label={pos}
                                                            onClick={() => patch({ newCardPosition: pos })}
                                                            className={twMerge(
                                                                'rounded-[4px] transition-colors flex items-center justify-center',
                                                                selected ? 'bg-ui-accent-soft ring-1 ring-inset ring-ui-accent/70' : 'bg-white/[0.03] hover:bg-white/[0.08]'
                                                            )}
                                                        >
                                                            {selected && <span className="w-3.5 h-2.5 rounded-[2px] bg-ui-accent" />}
                                                        </button>
                                                    )
                                                })}
                                            </div>
                                        </div>
                                    </div>
                                </Section>

                                <Section flush>
                                    <Row
                                        title="풍벽지끼리 붙기"
                                       
                                    >
                                        <Switch label="풍벽지끼리 붙기" checked={localSettings.snapToStacks !== false} onChange={(v) => patch({ snapToStacks: v })} />
                                    </Row>
                                    <Row
                                        title="자동 정렬"
                                       
                                    >
                                        <Button
                                            size="sm"
                                            onClick={() => {
                                                useStore.getState().autoOrganize()
                                                onClose()
                                            }}
                                        >
                                            {Icon.grid}지금 정렬
                                        </Button>
                                    </Row>
                                </Section>
                            </>
                        )}

                        {activeTab === 'customBalloons' && (
                            <>
                                <Section title="새로 등록">
                                    <div className="flex gap-4">
                                        <input
                                            ref={fileInputRef}
                                            type="file"
                                            accept="image/png,image/jpeg,image/gif,image/webp"
                                            className="hidden"
                                            onChange={(e) => {
                                                const file = e.target.files?.[0]
                                                if (!file) return
                                                const reader = new FileReader()
                                                reader.onload = () => setNewCustomImage(reader.result as string)
                                                reader.readAsDataURL(file)
                                                e.target.value = ''
                                            }}
                                        />
                                        <button
                                            onClick={() => fileInputRef.current?.click()}
                                            className={twMerge(
                                                'relative shrink-0 w-[160px] rounded-lg border overflow-hidden flex flex-col items-center justify-center gap-1.5 text-[12px] transition-colors',
                                                newCustomImage ? 'border-ui-line-strong bg-ui-sunken' : 'border-dashed border-white/20 text-ui-mute hover:text-ui-sub hover:border-white/35 bg-ui-sunken'
                                            )}
                                            style={{ aspectRatio: '480 / 285' }}
                                        >
                                            {newCustomImage ? (
                                                <img src={newCustomImage} alt="미리보기" className="absolute inset-0 w-full h-full object-contain" />
                                            ) : (
                                                <>{Icon.image}이미지 선택</>
                                            )}
                                        </button>
                                        <div className="flex-1 min-w-0 space-y-3.5">
                                            <Field label="풍선 개수">
                                                <Input
                                                    type="number"
                                                    placeholder="500"
                                                    value={newCustomAmount}
                                                    onChange={(e) => setNewCustomAmount(e.target.value === '' ? '' : parseInt(e.target.value) || '')}
                                                    className="w-[140px]"
                                                />
                                            </Field>
                                            <div className="flex flex-wrap gap-x-5 gap-y-2">
                                                <Checkbox checked={newCustomUseNormal} onChange={setNewCustomUseNormal}>별풍선</Checkbox>
                                                <Checkbox checked={newCustomUseAd} onChange={setNewCustomUseAd}>애드벌룬</Checkbox>
                                                <Checkbox checked={newCustomUseChallenge} onChange={setNewCustomUseChallenge}>도전미션</Checkbox>
                                                <Checkbox checked={newCustomUseBattle} onChange={setNewCustomUseBattle}>대결미션</Checkbox>
                                            </div>
                                        </div>
                                    </div>
                                    <div className="flex items-center justify-between gap-4 mt-4 pt-4 border-t border-ui-line">
                                        <p className={twMerge('text-[12px]', customBalloonError ? 'text-ui-danger' : 'text-ui-mute')}>{customBalloonError || '480 × 285 권장'}</p>
                                        <div className="flex items-center gap-2 shrink-0">
                                            {newCustomImage && <Button variant="ghost" size="sm" onClick={() => setNewCustomImage('')}>이미지 제거</Button>}
                                            <Button variant="primary" size="sm" onClick={addCustomBalloon}>{Icon.plus}등록</Button>
                                        </div>
                                    </div>
                                </Section>

                                <Section title="등록된 추가시그" flush>
                                    {(localSettings.customBalloons || []).length === 0 ? (
                                        <div className="py-10 text-center text-[12.5px] text-ui-mute">등록된 추가시그 없음</div>
                                    ) : (
                                        (localSettings.customBalloons || []).map(cb => (
                                            <div key={cb.id} className="flex items-center gap-4 px-4 py-3 [&+&]:border-t [&+&]:border-ui-line">
                                                <img src={cb.imageDataUrl} alt={`${cb.amount}`} className="w-[72px] rounded-md bg-ui-sunken object-contain" style={{ aspectRatio: '480 / 285' }} />
                                                <div className="flex-1 min-w-0">
                                                    <div className="text-[13.5px] font-semibold tabular-nums">{cb.amount.toLocaleString()}개</div>
                                                    <div className="flex flex-wrap gap-1 mt-1">
                                                        {cb.useForNormal && <TypeTag type="Normal" />}
                                                        {cb.useForAd && <TypeTag type="Ad" />}
                                                        {cb.useForChallenge && <TypeTag type="Challenge" />}
                                                        {cb.useForBattle && <TypeTag type="Battle" />}
                                                    </div>
                                                </div>
                                                <ConfirmButton onConfirm={() => setCustomBalloons((localSettings.customBalloons || []).filter(c => c.id !== cb.id))}>
                                                    {Icon.trash}삭제
                                                </ConfirmButton>
                                            </div>
                                        ))
                                    )}
                                </Section>
                            </>
                        )}

                        {activeTab === 'history' && (
                            <Section flush>
                                {(!history || history.length === 0) ? (
                                    <div className="py-14 text-center text-[12.5px] text-ui-mute">후원 기록 없음</div>
                                ) : (
                                    <div>
                                        <div className="grid grid-cols-[72px_88px_1fr_88px_auto] items-center gap-3 px-4 h-9 text-[11.5px] text-ui-mute border-b border-ui-line">
                                            <span>시간</span><span>종류</span><span>닉네임</span><span className="text-right">개수</span><span className="w-[84px]" />
                                        </div>
                                        {history.map((item) => (
                                            <div key={item.id} className="group grid grid-cols-[72px_88px_1fr_88px_auto] items-center gap-3 px-4 h-11 hover:bg-white/[0.025] [&+&]:border-t [&+&]:border-ui-line">
                                                <span className="text-[12px] text-ui-mute tabular-nums">{new Date(item.timestamp).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })}</span>
                                                <span><TypeTag type={item.type || 'Normal'} /></span>
                                                <span className="truncate font-medium">{item.nickname}</span>
                                                <span className="text-right font-semibold tabular-nums">{item.amount.toLocaleString()}</span>
                                                <Button
                                                    size="sm"
                                                    variant="ghost"
                                                    className="w-[84px] opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                                                    onClick={() => {
                                                        addCard(item.type || 'Normal', item.nickname, item.amount)
                                                        onClose()
                                                    }}
                                                >
                                                    재생성
                                                </Button>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </Section>
                        )}

                        {activeTab === 'saves' && (
                            <>
                                <Section title="지금 배치 저장">
                                    <div className="flex gap-2">
                                        <Input
                                            placeholder="저장 이름"
                                            value={saveName}
                                            onChange={(e) => setSaveName(e.target.value)}
                                            onKeyDown={(e) => e.key === 'Enter' && saveInstance()}
                                        />
                                        <Button variant="primary" onClick={saveInstance} disabled={!saveName.trim()}>저장</Button>
                                    </div>
                                    {saveError && <p className="text-[12px] text-ui-danger mt-2.5">{saveError}</p>}
                                </Section>

                                <Section title="저장 목록" flush>
                                    {savedInstances.length === 0 ? (
                                        <div className="py-10 text-center text-[12.5px] text-ui-mute">저장된 배치 없음</div>
                                    ) : (
                                        savedInstances.map(name => (
                                            <div key={name} className="flex items-center justify-between gap-4 px-4 h-12 [&+&]:border-t [&+&]:border-ui-line">
                                                <span className="truncate font-medium">{name}</span>
                                                <div className="flex items-center gap-1 shrink-0">
                                                    <ConfirmButton onConfirm={() => deleteInstance(name)}>삭제</ConfirmButton>
                                                    <Button size="sm" onClick={() => loadInstance(name)}>불러오기</Button>
                                                </div>
                                            </div>
                                        ))
                                    )}
                                </Section>

                                <Section flush>
                                    {!confirmReset ? (
                                        <Row title="모든 풍벽지 지우기">
                                            <Button size="sm" variant="danger" onClick={() => setConfirmReset(true)}>초기화</Button>
                                        </Row>
                                    ) : (
                                        <div className="p-4 space-y-3 animate-ui-fade">
                                            <div>
                                                <div className="text-[13px] font-semibold text-ui-danger">정말 모두 지울까요?</div>
                                            </div>
                                            <div className="flex justify-end gap-2">
                                                <Button size="sm" variant="ghost" onClick={() => setConfirmReset(false)}>취소</Button>
                                                <Button size="sm" onClick={handleSaveAndReset} disabled={!saveName.trim()}>저장 후 지우기</Button>
                                                <Button size="sm" variant="primary" className="bg-ui-danger hover:bg-ui-danger/90" onClick={handleDiscardAndReset}>바로 지우기</Button>
                                            </div>
                                        </div>
                                    )}
                                </Section>
                            </>
                        )}

                        {activeTab === 'updates' && (
                            <div className="space-y-8">
                                {UPDATE_LOG.map((entry, idx) => (
                                    <article key={entry.version} className="grid grid-cols-[88px_1fr] gap-5">
                                        <div className="pt-0.5">
                                            <div className="text-[14px] font-semibold tabular-nums">v{entry.version}</div>
                                            {idx === 0 && <div className="inline-block mt-1 px-1.5 h-[18px] leading-[18px] rounded text-[10.5px] font-semibold text-ui-accent bg-ui-accent-soft">최신</div>}
                                        </div>
                                        <div className="space-y-3 pb-8 border-b border-ui-line last:border-0">
                                            {entry.items.map((item, i) => item.heading ? (
                                                <div key={i} className="text-[11.5px] font-semibold text-ui-mute pt-1 first:pt-0">{item.title}</div>
                                            ) : (
                                                <div key={i}>
                                                    {item.title && <div className="text-[13px] font-semibold text-ui-text">{item.title}</div>}
                                                    {item.description && <p className="text-[12.5px] text-ui-sub leading-relaxed mt-0.5">{item.description}</p>}
                                                    {item.link && (
                                                        <button onClick={() => openExternal(item.link!)} className="inline-flex items-center gap-1 mt-1 text-[12px] text-ui-accent hover:text-ui-accent-hover">
                                                            블루프린트 받기 {Icon.external}
                                                        </button>
                                                    )}
                                                </div>
                                            ))}
                                        </div>
                                    </article>
                                ))}
                            </div>
                        )}

                        {activeTab === 'feedback' && <FeedbackTab />}

                        {activeTab === 'about' && (
                            <>
                                <div className="flex items-center gap-4 pb-1">
                                    <img src={appIcon} alt="" className="w-14 h-14 rounded-2xl" />
                                    <div className="flex-1">
                                        <div className="text-[16px] font-semibold">Warudo 풍벽지</div>
                                        <div className="flex gap-3 text-[12.5px] text-ui-mute"><span>v{packageJson.version}</span><span>Dino_Labs</span></div>
                                    </div>
                                    {isElectron() && (
                                        <Button size="sm" onClick={requestUpdateCheck}>업데이트 확인</Button>
                                    )}
                                </div>

                                {(settings.streamerNameProfile || settings.streamerUrlProfile) && (
                                    <Section title="내 정보" flush>
                                        <Row title="스트리머명"><span className="text-ui-sub">{settings.streamerNameProfile}</span></Row>
                                        <Row title="방송국 주소">
                                            <button onClick={() => settings.streamerUrlProfile && openExternal(settings.streamerUrlProfile)} className="text-ui-sub hover:text-ui-text truncate max-w-[280px]">
                                                {settings.streamerUrlProfile}
                                            </button>
                                        </Row>
                                        <Row title="정보 다시 입력하기">
                                            <ConfirmButton
                                                confirmLabel="초기화하기"
                                                onConfirm={() => {
                                                    const newSettings = {
                                                        streamerNameProfile: '',
                                                        streamerUrlProfile: '',
                                                        hasCompletedWelcome: false
                                                    }
                                                    setSettings(newSettings)
                                                    persist(newSettings)
                                                    onClose()
                                                }}
                                            >
                                                초기화
                                            </ConfirmButton>
                                        </Row>
                                    </Section>
                                )}

                                <section className="space-y-2 text-[11.5px] text-ui-mute leading-relaxed pt-2">
                                    <p>
                                        본 프로그램(Warudo 풍벽지)의 소스코드, 구동 방식, 고유 UI 및 핵심 로직에 대한 저작권은 전적으로 Dino_Labs에 있습니다. 무단 복제 및 리버스 엔지니어링은 엄격히 금지되며, 무단 복제 및 재배포는 법적 조치의 대상이 됩니다.
                                    </p>
                                    <p>
                                        프로그램 내에서 동적으로 로드되어 표시되는 스트리머 시그니처 별풍선, 애드벌룬, 기본 별풍선 등 일부 이미지 에셋의 모든 권리 및 저작권은 SOOP Co., Ltd.(주식회사 숲) 및 스트리머 혹은 해당 콘텐츠 원작자에게 귀속됩니다. 본 소프트웨어는 해당 에셋에 대해 어떠한 소유권도 주장하지 않으며, 앱 기능 구현을 위해 외부 링크를 통해서만 로드합니다.
                                    </p>
                                </section>
                            </>
                        )}
                    </div>

                    {isDirty && (
                        <footer className="flex items-center justify-between gap-3 px-7 h-[60px] border-t border-ui-line bg-ui-surface shrink-0 animate-ui-fade">
                            <span className="flex items-center gap-2 text-[12.5px] text-ui-sub">
                                <span className="w-1.5 h-1.5 rounded-full bg-ui-accent" />
                                저장하지 않은 변경사항
                            </span>
                            <div className="flex gap-2">
                                <Button variant="ghost" onClick={discardDraft}>되돌리기</Button>
                                <Button variant="primary" onClick={handleSaveSettings}>저장</Button>
                            </div>
                        </footer>
                    )}
                </div>
            </div>
        </Overlay>
    )
}

const FEEDBACK_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbyYgwk9uACllB1Zv3ViFKJ3MbTRTIFOc2HWaeLtxcxvy4tvVvKFmP6489zw7ZNPItl5/exec'

function FeedbackTab() {
    const streamerName = useStore(s => s.settings.streamerNameProfile)
    const [category, setCategory] = useState('bug')
    const [title, setTitle] = useState('')
    const [message, setMessage] = useState('')
    const [status, setStatus] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle')

    const categories = [
        { id: 'bug', label: '버그 제보' },
        { id: 'feature', label: '기능 제안' },
        { id: 'other', label: '기타 의견' },
    ]

    const handleSubmit = async () => {
        if (!title.trim() || !message.trim()) return
        setStatus('sending')

        const categoryLabel = categories.find(c => c.id === category)?.label || category
        const fullTitle = streamerName ? `[${streamerName}] ${title.trim()}` : title.trim()

        try {
            const response = await fetch(FEEDBACK_SCRIPT_URL, {
                method: 'POST',
                body: JSON.stringify({
                    category: categoryLabel,
                    title: fullTitle,
                    body: message.trim(),
                    token: "VHldDKRxPPxhm6zlYyM1X4otbgG0rDJi2FdmmvjTPsXYsbOuEmRIvpbUpFu3lDzz"
                }),
                headers: {
                    'Content-Type': 'text/plain;charset=utf-8'
                }
            })

            if (response.ok) {
                setStatus('sent')
                setTitle('')
                setMessage('')
                setTimeout(() => setStatus('idle'), 3000)
            } else {
                setStatus('error')
                setTimeout(() => setStatus('idle'), 3000)
            }
        } catch {
            setStatus('error')
            setTimeout(() => setStatus('idle'), 3000)
        }
    }

    return (
        <div className="space-y-4">
            <div className="inline-flex p-[3px] rounded-lg bg-ui-sunken border border-ui-line">
                {categories.map(cat => (
                    <button
                        key={cat.id}
                        onClick={() => setCategory(cat.id)}
                        className={twMerge(
                            'h-7 px-3.5 rounded-md text-[12.5px] font-medium transition-colors',
                            category === cat.id ? 'bg-ui-raised text-ui-text shadow-[0_1px_2px_rgba(0,0,0,0.4)]' : 'text-ui-mute hover:text-ui-sub'
                        )}
                    >
                        {cat.label}
                    </button>
                ))}
            </div>

            <Field label="제목">
                <Input value={title} onChange={e => setTitle(e.target.value)} placeholder="한 줄 요약" />
            </Field>

            <Field label="내용">
                <textarea
                    value={message}
                    onChange={e => setMessage(e.target.value)}
                    placeholder="언제, 무엇을 했을 때, 어떻게 됐는지"
                    rows={7}
                    className={twMerge(inputClass, 'ui-scroll h-auto py-2.5 resize-none leading-relaxed')}
                />
            </Field>

            <div className="flex items-center justify-end gap-3">
                {status === 'sent' && <span className="text-[12.5px] text-ui-ok">전송 완료</span>}
                {status === 'error' && <span className="text-[12.5px] text-ui-danger">전송 실패. 잠시 후 다시 시도하세요.</span>}
                <Button
                    variant="primary"
                    onClick={handleSubmit}
                    disabled={!title.trim() || !message.trim() || status === 'sending'}
                >
                    {status === 'sending' ? '보내는 중…' : '보내기'}
                </Button>
            </div>
        </div>
    )
}
