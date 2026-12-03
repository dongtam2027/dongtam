/* =====================================================================
   포닉스 강화하기 · 설정 파일
   서버(Supabase)를 만든 뒤 아래 두 줄만 채우면 돼요.
   두 줄이 비어 있으면 "데모 모드"로 동작해요(이 브라우저 안에만 저장).
   ===================================================================== */
window.PHONIX_CONFIG = {
  SUPABASE_URL: "https://zzlccpnawvxhmkpkydlw.supabase.co",   // 예: "https://abcdefgh.supabase.co"
  SUPABASE_KEY: "sb_publishable_25tgtc91uHtR0vNy2HmBYg_8lVCT4_x",   // Publishable key(또는 anon public key). Secret key는 절대 넣지 마세요!

  // ---- 점수·능력치 ----
  BASE_CLASS_SIZE: 24,     // 분반 인원 보정 기준(24명)
  ALL_FIELD_BONUS: 0.6,    // 전 분야 달성 보너스: 최종 공격력 최대 +60%

  // ---- 결투 규칙 ----
  BATTLE: {
    BOUT_CAP: 0.4,         // 한 번의 교전에서 깎을 수 있는 체력: 최대 체력의 40%
    WINNER_HEAL: 0.5,      // 상대를 쓰러뜨리면 잃은 체력의 50% 회복
    WAIT_HEAL: 0,          // 혼자 대기 중 초당 회복(없음)
    TEMPO: 0.55,           // 연출 속도: 모두의 공격 속도에 똑같이 곱함(작을수록 결투가 길어짐)
  },

  // ---- 새내기 화면 ----
  MAP_SHOW_PROGRESS: true, // 지도 위 동아리 표시에 방문/정답 색을 같이 보여줄지
};
