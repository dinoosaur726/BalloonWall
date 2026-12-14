import React from 'react'
import { twMerge } from 'tailwind-merge'

// 설정과 모달에서 공통으로 쓰는 UI 요소. 풍벽지(카드)에는 쓰지 않는다.

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger'
type ButtonSize = 'sm' | 'md' | 'lg'

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
    variant?: ButtonVariant
    size?: ButtonSize
}

const buttonVariants: Record<ButtonVariant, string> = {
    primary: 'bg-ui-accent text-white hover:bg-ui-accent-hover',
    secondary: 'bg-ui-raised text-ui-text border border-ui-line-strong hover:bg-ui-hover',
    ghost: 'text-ui-sub hover:text-ui-text hover:bg-white/[0.05]',
    danger: 'text-ui-danger border border-ui-danger/30 hover:bg-ui-danger/10',
}

const buttonSizes: Record<ButtonSize, string> = {
    sm: 'h-7 px-2.5 text-[12px] rounded-md gap-1.5',
    md: 'h-9 px-3.5 text-[13px] rounded-lg gap-2',
    lg: 'h-11 px-5 text-[14px] rounded-lg gap-2',
}

export const Button: React.FC<ButtonProps> = ({ variant = 'secondary', size = 'md', className, type = 'button', ...rest }) => (
    <button
        type={type}
        className={twMerge(
            'inline-flex items-center justify-center font-semibold whitespace-nowrap select-none transition-[background-color,color,border-color,transform] duration-150 active:translate-y-px disabled:opacity-40 disabled:pointer-events-none',
            buttonVariants[variant],
            buttonSizes[size],
            className
        )}
        {...rest}
    />
)

export const IconButton: React.FC<React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string }> = ({ label, className, type = 'button', ...rest }) => (
    <button
        type={type}
        aria-label={label}
        title={label}
        className={twMerge('inline-flex items-center justify-center w-8 h-8 rounded-md text-ui-mute hover:text-ui-text hover:bg-white/[0.06] transition-colors', className)}
        {...rest}
    />
)

interface SwitchProps {
    checked: boolean
    onChange: (checked: boolean) => void
    label?: string
    disabled?: boolean
}

export const Switch: React.FC<SwitchProps> = ({ checked, onChange, label, disabled }) => (
    <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={twMerge(
            'relative inline-flex h-[22px] w-[38px] shrink-0 items-center rounded-full transition-colors duration-200 disabled:opacity-40',
            checked ? 'bg-ui-accent' : 'bg-white/[0.12]'
        )}
    >
        <span
            className={twMerge(
                'inline-block h-[16px] w-[16px] rounded-full bg-white shadow-[0_1px_2px_rgba(0,0,0,0.4)] transition-transform duration-200',
                checked ? 'translate-x-[19px]' : 'translate-x-[3px]'
            )}
        />
    </button>
)

interface CheckboxProps {
    checked: boolean
    onChange: (checked: boolean) => void
    children?: React.ReactNode
    className?: string
}

export const Checkbox: React.FC<CheckboxProps> = ({ checked, onChange, children, className }) => (
    <label className={twMerge('group inline-flex items-center gap-2.5 cursor-pointer select-none text-ui-text', className)}>
        <input type="checkbox" className="sr-only peer" checked={checked} onChange={(e) => onChange(e.target.checked)} />
        <span
            aria-hidden
            className={twMerge(
                'flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-[5px] border transition-colors duration-150 peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ui-accent/70',
                checked ? 'bg-ui-accent border-ui-accent' : 'bg-ui-sunken border-ui-line-strong group-hover:border-white/25'
            )}
        >
            <svg width="11" height="11" viewBox="0 0 12 12" fill="none" className={twMerge('transition-opacity duration-150', checked ? 'opacity-100' : 'opacity-0')}>
                <path d="M2.5 6.2 5 8.6 9.5 3.6" stroke="white" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
        </span>
        {children && <span className="text-[13px]">{children}</span>}
    </label>
)

export const inputClass =
    'w-full h-9 px-3 rounded-lg bg-ui-sunken border border-ui-line-strong text-[13px] text-ui-text placeholder:text-ui-mute transition-colors hover:border-white/20 focus:outline-none focus:border-ui-accent/70 focus:bg-black/40 disabled:opacity-40 disabled:cursor-not-allowed'

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(({ className, ...rest }, ref) => (
    <input ref={ref} className={twMerge(inputClass, className)} {...rest} />
))
Input.displayName = 'Input'

export const Field: React.FC<{ label: string, hint?: React.ReactNode, children: React.ReactNode, className?: string }> = ({ label, hint, children, className }) => (
    <div className={twMerge('space-y-1.5', className)}>
        <div className="text-[12px] font-medium text-ui-sub">{label}</div>
        {children}
        {hint && <div className="text-[11.5px] text-ui-mute leading-relaxed">{hint}</div>}
    </div>
)

// 화면 안의 한 덩어리. 제목은 바깥, 내용은 살짝 떠 있는 면 위에 둔다.
export const Section: React.FC<{ title?: string, description?: React.ReactNode, action?: React.ReactNode, children: React.ReactNode, className?: string, flush?: boolean }> = ({ title, description, action, children, className, flush }) => (
    <section className={twMerge('space-y-2.5', className)}>
        {(title || action) && (
            <div className="flex items-end justify-between gap-4 px-0.5">
                <div>
                    {title && <h3 className="text-[13px] font-semibold text-ui-text">{title}</h3>}
                    {description && <p className="text-[12px] text-ui-mute mt-0.5">{description}</p>}
                </div>
                {action}
            </div>
        )}
        <div className={twMerge('rounded-xl bg-ui-raised/60 border border-ui-line', flush ? '' : 'p-4')}>
            {children}
        </div>
    </section>
)

// 섹션 안의 한 줄 설정 (왼쪽 설명, 오른쪽 컨트롤)
export const Row: React.FC<{ title: React.ReactNode, description?: React.ReactNode, children?: React.ReactNode, className?: string }> = ({ title, description, children, className }) => (
    <div className={twMerge('flex items-center justify-between gap-6 px-4 py-3.5 [&+&]:border-t [&+&]:border-ui-line', className)}>
        <div className="min-w-0">
            <div className="text-[13px] font-medium text-ui-text">{title}</div>
            {description && <div className="text-[12px] text-ui-mute mt-0.5 leading-relaxed">{description}</div>}
        </div>
        {children && <div className="shrink-0 flex items-center gap-2">{children}</div>}
    </div>
)

export const TYPE_META: Record<'Normal' | 'Ad' | 'Challenge' | 'Battle', { label: string }> = {
    Normal: { label: '별풍선' },
    Ad: { label: '애드벌룬' },
    Challenge: { label: '도전미션' },
    Battle: { label: '대결미션' },
}

export const TypeTag: React.FC<{ type: keyof typeof TYPE_META }> = ({ type }) => {
    const meta = TYPE_META[type]
    return (
        <span className="inline-flex items-center h-5 px-1.5 rounded-md bg-white/[0.05] text-[11px] font-medium text-ui-sub whitespace-nowrap">
            {meta.label}
        </span>
    )
}

// 모달 공통 껍데기: 배경 + 가운데 패널
export const Overlay: React.FC<{ children: React.ReactNode, onBackdrop?: () => void, z?: number, dim?: 'light' | 'strong' }> = ({ children, onBackdrop, z = 100, dim = 'light' }) => (
    <div
        className={twMerge('ui fixed inset-0 flex items-center justify-center p-6 animate-ui-fade', dim === 'strong' ? 'bg-black/75' : 'bg-black/55')}
        style={{ zIndex: z, WebkitAppRegion: 'no-drag' }}
        onMouseDown={(e) => {
            if (onBackdrop && e.target === e.currentTarget) onBackdrop()
        }}
    >
        {children}
    </div>
)

export const Icon = {
    close: (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M18 6 6 18M6 6l12 12" /></svg>
    ),
    minimize: (
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M5 12h14" /></svg>
    ),
    settings: (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0" /><circle cx="16" cy="6" r="2" /><circle cx="10" cy="12" r="2" /><circle cx="18" cy="18" r="2" /></svg>
    ),
    copy: (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="9" width="12" height="12" rx="2" /><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1" /></svg>
    ),
    check: (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg>
    ),
    plus: (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
    ),
    trash: (
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14" /></svg>
    ),
    arrowLeft: (
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m15 18-6-6 6-6" /></svg>
    ),
    arrowRight: (
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m9 18 6-6-6-6" /></svg>
    ),
    external: (
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M7 17 17 7M8 7h9v9" /></svg>
    ),
    image: (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="3" /><circle cx="9" cy="9" r="2" /><path d="m21 15-5-5L5 21" /></svg>
    ),
    grid: (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></svg>
    ),
}

export function openExternal(url: string) {
    if (window.ipcRenderer) {
        window.ipcRenderer.send('open-external', url)
    } else {
        window.open(url, '_blank')
    }
}
