// 표시할 픽셀 크기에 정확히 맞춰 이미지를 다시 그린다.
// 브라우저 기본 축소는 흐릿해서 Lanczos3로 한 번만 리샘플링하고 약하게 선명화한다.
const LOBES = 3
const SHARPEN = 0.35

const lanczos = (x: number) => {
    const d = Math.abs(x)
    if (d < 1e-6) return 1
    if (d >= LOBES) return 0
    const p = Math.PI * d
    return (LOBES * Math.sin(p) * Math.sin(p / LOBES)) / (p * p)
}

// 가로를 dstW로 리샘플링하면서 가로세로를 뒤집는다. 두 번 호출하면 양쪽 축이 처리되고 방향이 돌아온다
function resampleAxis(src: Float32Array, srcW: number, srcH: number, dstW: number) {
    const out = new Float32Array(dstW * srcH * 4)
    const step = srcW / dstW
    const filter = Math.max(1, step)

    for (let x = 0; x < dstW; x++) {
        const center = (x + 0.5) * step - 0.5
        const from = Math.ceil(center - LOBES * filter)
        const to = Math.floor(center + LOBES * filter)
        const weights: number[] = []
        let sum = 0
        for (let i = from; i <= to; i++) {
            const w = lanczos((i - center) / filter)
            weights.push(w)
            sum += w
        }

        for (let y = 0; y < srcH; y++) {
            let r = 0, g = 0, b = 0, a = 0
            for (let i = from; i <= to; i++) {
                const w = weights[i - from]
                const s = (y * srcW + Math.min(srcW - 1, Math.max(0, i))) * 4
                r += src[s] * w
                g += src[s + 1] * w
                b += src[s + 2] * w
                a += src[s + 3] * w
            }
            const d = (x * srcH + y) * 4
            out[d] = r / sum
            out[d + 1] = g / sum
            out[d + 2] = b / sum
            out[d + 3] = a / sum
        }
    }
    return out
}

export function resampleImage(img: HTMLImageElement, width: number, height: number): ImageData {
    const srcW = img.naturalWidth
    const srcH = img.naturalHeight
    const canvas = document.createElement('canvas')
    canvas.width = srcW
    canvas.height = srcH
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Could not get canvas context')
    ctx.drawImage(img, 0, 0)
    const src = ctx.getImageData(0, 0, srcW, srcH).data

    // 투명 픽셀의 색이 가장자리에 번지지 않도록 알파를 곱한 값으로 계산한다
    const premultiplied = new Float32Array(src.length)
    for (let i = 0; i < src.length; i += 4) {
        const a = src[i + 3] / 255
        premultiplied[i] = src[i] * a
        premultiplied[i + 1] = src[i + 1] * a
        premultiplied[i + 2] = src[i + 2] * a
        premultiplied[i + 3] = src[i + 3]
    }

    const scaled = resampleAxis(resampleAxis(premultiplied, srcW, srcH, width), srcH, width, height)

    const result = new ImageData(width, height)
    const out = result.data
    for (let y = 0; y < height; y++) {
        const up = y > 0 ? -width * 4 : 0
        const down = y < height - 1 ? width * 4 : 0
        for (let x = 0; x < width; x++) {
            const i = (y * width + x) * 4
            const left = x > 0 ? -4 : 0
            const right = x < width - 1 ? 4 : 0
            const alpha = Math.min(255, Math.max(0, scaled[i + 3]))
            out[i + 3] = alpha
            if (alpha === 0) continue
            for (let c = i; c < i + 3; c++) {
                const around = (scaled[c + left] + scaled[c + right] + scaled[c + up] + scaled[c + down]) / 4
                // Uint8ClampedArray가 0~255 범위로 잘라준다
                out[c] = ((scaled[c] + SHARPEN * (scaled[c] - around)) * 255) / alpha
            }
        }
    }
    return result
}
