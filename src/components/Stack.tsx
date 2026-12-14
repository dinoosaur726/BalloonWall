import React from 'react'
import { useDroppable } from '@dnd-kit/core'
import { twMerge } from 'tailwind-merge'

interface StackProps {
    id: string
    x: number
    y: number
    scale: number
    children: React.ReactNode
    onScale?: (delta: number) => void
}

export const Stack: React.FC<StackProps> = ({ id, x, y, children, onScale }) => {
    const { setNodeRef, isOver } = useDroppable({
        id
    })

    const handleWheel = (e: React.WheelEvent) => {
        if (onScale) {
            e.stopPropagation()
            onScale(e.deltaY)
        }
    }

    return (
        <div
            ref={setNodeRef}
            onWheel={handleWheel}
            className={twMerge(
                "absolute flex flex-col justify-start items-center rounded-lg transition-colors pb-4",
                "min-w-[2rem]",
                "border-2 border-transparent",
                isOver && "border-white/30 bg-white/5"
            )}
            style={{
                // 소수점 좌표는 카드 경계에 반투명 줄을 만든다
                left: Math.round(x),
                top: Math.round(y),
            }}
        >
            {children}
        </div>
    )
}
