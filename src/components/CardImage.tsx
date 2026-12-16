import { useEffect, useRef, useState } from 'react'
import { twMerge } from 'tailwind-merge'
import { resampleImage } from '../utils/resample'

interface CardImageProps {
    src: string
    width: number
    height: number
    pixelRatio: number
    contain: boolean
}

// 화면에 찍히는 픽셀 수 그대로 이미지를 그려 브라우저의 추가 축소로 흐려지는 것을 막는다
export function CardImage({ src, width, height, pixelRatio, contain }: CardImageProps) {
    const canvasRef = useRef<HTMLCanvasElement>(null)
    const [drawnSrc, setDrawnSrc] = useState('')

    const cssW = Math.max(1, Math.round(width))
    const cssH = Math.max(1, Math.round(height))
    const pixelW = Math.max(1, Math.round(cssW * pixelRatio))
    const pixelH = Math.max(1, Math.round(cssH * pixelRatio))
    const ready = drawnSrc === src

    useEffect(() => {
        let cancelled = false
        // 휠 확대나 창 크기 조절 중에는 멈춘 뒤 한 번만 다시 그린다
        const timer = setTimeout(async () => {
            try {
                const img = new Image()
                img.src = src
                await img.decode()
                const canvas = canvasRef.current
                if (cancelled || !canvas) return
                const pixels = resampleImage(img, pixelW, pixelH)
                canvas.width = pixelW
                canvas.height = pixelH
                canvas.getContext('2d')?.putImageData(pixels, 0, 0)
                setDrawnSrc(src)
            } catch (e) {
                // 픽셀을 읽을 수 없는 이미지는 아래 img로 그대로 보여준다
                console.warn('[CardImage] Resample failed, using plain image', e)
            }
        }, canvasRef.current?.dataset.ready ? 100 : 0)

        return () => {
            cancelled = true
            clearTimeout(timer)
        }
    }, [src, pixelW, pixelH])

    return (
        <>
            <canvas
                ref={canvasRef}
                data-ready={ready || undefined}
                aria-hidden
                className="absolute top-0 left-0 drop-shadow-md"
                style={{ width: cssW, height: cssH, visibility: ready ? 'visible' : 'hidden' }}
            />
            {!ready && (
                <img
                    src={src}
                    alt=""
                    className={twMerge('w-full h-full drop-shadow-md', contain ? 'object-contain' : 'object-fill')}
                />
            )}
        </>
    )
}
