import React, { useState } from 'react'
import { useStore } from '../store'
import { isElectron } from '../utils/env'
import appIcon from '../../build/icon.png'
import { Overlay, Field, Input, Button } from './ui'

const GOOGLE_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbyh_QVvKbpB7T0vf_Q4oGfQNtAMerDvQfgvm1guckXr55s71UtIUysFl1oWVowuoQQ/exec'

export const WelcomeModal: React.FC = () => {
    const { setSettings } = useStore()
    const [streamerName, setStreamerName] = useState('')
    const [streamerUrl, setStreamerUrl] = useState('')
    const [isSubmitting, setIsSubmitting] = useState(false)
    const [error, setError] = useState<string | null>(null)

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()

        if (!streamerName.trim() || !streamerUrl.trim()) {
            setError('스트리머명과 방송국 주소를 모두 입력하세요.')
            return
        }

        setIsSubmitting(true)
        setError(null)

        try {
            const response = await fetch(GOOGLE_SCRIPT_URL, {
                method: 'POST',
                body: JSON.stringify({
                    streamerName,
                    streamerUrl,
                    token: "VHldDKRxPPxhm6zlYyM1X4otbgG0rDJi2FdmmvjTPsXYsbOuEmRIvpbUpFu3lDzz"
                }),
                headers: {
                    'Content-Type': 'text/plain;charset=utf-8'
                }
            })

            if (!response.ok) {
                console.warn('Google Script returned non-ok status', response.status)
            }

            const newSettings = {
                streamerNameProfile: streamerName,
                streamerUrlProfile: streamerUrl,
                hasCompletedWelcome: true
            }

            setSettings(newSettings)

            if (isElectron()) {
                window.ipcRenderer.invoke('set-settings', newSettings)
            }

        } catch (err: any) {
            console.error('Failed to submit welcome info:', err)
            const newSettings = {
                streamerNameProfile: streamerName,
                streamerUrlProfile: streamerUrl,
                hasCompletedWelcome: true
            }
            setSettings(newSettings)
            if (isElectron()) {
                window.ipcRenderer.invoke('set-settings', newSettings)
            }
        } finally {
            setIsSubmitting(false)
        }
    }

    return (
        <Overlay z={9999} dim="strong">
            <div className="w-[400px] max-w-full rounded-2xl bg-ui-surface shadow-dialog animate-ui-rise">
                <div className="px-8 pt-8 pb-7">
                    <img src={appIcon} alt="" className="w-11 h-11 rounded-xl" />
                    <h2 className="mt-5 text-[20px] font-semibold tracking-[-0.015em]">풍벽지 시작하기</h2>

                    <form onSubmit={handleSubmit} className="mt-7 space-y-4" noValidate>
                        <Field label="스트리머명">
                            <Input
                                autoFocus
                                value={streamerName}
                                onChange={(e) => setStreamerName(e.target.value)}
                                placeholder="방송에서 쓰는 이름"
                                className="h-10"
                            />
                        </Field>

                        <Field label="SOOP 방송국 주소">
                            <Input
                                type="url"
                                value={streamerUrl}
                                onChange={(e) => setStreamerUrl(e.target.value)}
                                placeholder="https://www.sooplive.co.kr/station/아이디"
                                className="h-10"
                            />
                        </Field>

                        {error && <p className="text-[12px] text-ui-danger">{error}</p>}

                        <Button type="submit" variant="primary" size="lg" disabled={isSubmitting} className="w-full !mt-6">
                            {isSubmitting ? (
                                <>
                                    <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" fill="none">
                                        <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.3" strokeWidth="2.5" />
                                        <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
                                    </svg>
                                    저장하는 중
                                </>
                            ) : '시작하기'}
                        </Button>
                    </form>
                </div>
            </div>
        </Overlay>
    )
}
