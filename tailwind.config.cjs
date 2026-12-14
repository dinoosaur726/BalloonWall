/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        // 설정·모달 UI 전용 팔레트. 풍벽지(카드)는 이 색을 쓰지 않는다.
        ui: {
          base: '#0c0c0e',
          sunken: '#0f0f11',
          surface: '#151517',
          raised: '#1c1c1f',
          hover: '#232327',
          line: 'rgba(255,255,255,0.07)',
          'line-strong': 'rgba(255,255,255,0.13)',
          text: '#ececee',
          sub: '#a0a0a8',
          mute: '#6c6c74',
          accent: '#ff5b3a',
          'accent-hover': '#ff7354',
          'accent-soft': 'rgba(255,91,58,0.12)',
          danger: '#f0524f',
          ok: '#4cc38a',
        },
      },
      fontFamily: {
        ui: ['"Pretendard Variable"', 'Pretendard', '"Malgun Gothic"', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        dialog: '0 0 0 1px rgba(255,255,255,0.06), 0 2px 4px rgba(0,0,0,0.3), 0 24px 64px -12px rgba(0,0,0,0.7)',
        pop: '0 0 0 1px rgba(255,255,255,0.08), 0 12px 32px -8px rgba(0,0,0,0.6)',
      },
      keyframes: {
        'ui-fade': { from: { opacity: '0' }, to: { opacity: '1' } },
        'ui-rise': { from: { opacity: '0', transform: 'translateY(6px) scale(0.99)' }, to: { opacity: '1', transform: 'none' } },
      },
      animation: {
        'ui-fade': 'ui-fade 160ms ease-out',
        'ui-rise': 'ui-rise 200ms cubic-bezier(0.2, 0.8, 0.2, 1)',
      },
    },
  },
  plugins: [],
}
