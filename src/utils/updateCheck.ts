// 설정의 업데이트 확인 버튼에서 호출한다. UpdateNotification이 받아 결과(최신 버전, 새 버전, 실패)를 토스트로 보여준다
export const UPDATE_CHECK_EVENT = 'balloonwall:check-update'

export function requestUpdateCheck() {
    window.dispatchEvent(new Event(UPDATE_CHECK_EVENT))
}
