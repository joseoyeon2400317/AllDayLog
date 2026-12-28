import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getFirestore, doc, getDoc, setDoc } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

// ==========================================
// 1. Firebase 설정 (본인 프로젝트 값으로 교체)
// ==========================================
const firebaseConfig = {
  apiKey: "AIzaSyDA6XSXA702yVcgcANdVl1I_gBIA3NBN2g",
  authDomain: "alldaylog.firebaseapp.com",
  projectId: "alldaylog",
  storageBucket: "alldaylog.firebasestorage.app",
  messagingSenderId: "181783193044",
  appId: "1:181783193044:web:f097ce4967aa91ca906241",
};



const DOC_REF_PATH = ["users", "personal_2027"]; // 단일 개인 문서 경로
let db = null;
let useFirebase = Boolean(firebaseConfig.apiKey && firebaseConfig.projectId);

// ==========================================
// 2. 기본 데이터 구조
// ==========================================
function createDefaultData() {
  return {
    lastUpdated: "",
    mandalart: {
      centerGoal: "2027 나만의 한 해",
      goals: Array.from({ length: 8 }, (_, i) => ({
        title: `주요 목표 ${i + 1}`,
        subs: Array.from({ length: 8 }, (_, j) => ({
          text: "",
          done: false,
          id: `${i}-${j}`
        }))
      }))
    },
    annualNotes: {},   // { "2027-01-01": "메모" }
    weeklyTodos: [],   // [{ id, text, done }]
    mentalLogs: {},    // { "2027-01-01": { mood: 3, meds: "", note: "" } }
    outingItems: [
      { id: 1, text: "지갑", done: false },
      { id: 2, text: "열쇠", done: false },
      { id: 3, text: "보조배터리", done: false }
    ],
    inventory: [
      { id: 1, name: "화장지", location: "화장실 수납장", qty: 2, minQty: 3 }
    ]
  };
}

let state = createDefaultData();
let currentYear = 2027;
let annualMonth = 0;  // 0 = 1월
let mentalMonth = 0;
let selectedAnnualDate = "2027-01-01";
let selectedMentalDate = getTodayStr();
let selectedMood = 3;

function getTodayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function getDayOfWeek(dateObj) {
  const days = ["일", "월", "화", "수", "목", "금", "토"];
  return days[dateObj.getDay()];
}

function getTodayWithDay() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}(${getDayOfWeek(d)})`;
}

function getNowTimestamp() {
  const d = new Date();
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${getTodayWithDay()} ${hh}:${mm}`;
}

function get2027DDay() {
  const now = new Date();
  const end = new Date("2027-12-31T23:59:59");
  const diff = Math.ceil((end - now) / (1000 * 60 * 60 * 24));
  return diff >= 0 ? `D-${diff}` : `종료`;
}

// ==========================================
// 3. 저장 / 불러오기 (Firestore + localStorage)
// ==========================================
async function initStorage() {
  const badge = document.getElementById("sync-status");
  if (useFirebase) {
    try {
      const app = initializeApp(firebaseConfig);
      db = getFirestore(app);
      const snap = await getDoc(doc(db, ...DOC_REF_PATH));
      if (snap.exists()) {
        state = { ...createDefaultData(), ...snap.data() };
      } else {
        await setDoc(doc(db, ...DOC_REF_PATH), state);
      }
      badge.textContent = "Firebase 동기화 ON";
      return;
    } catch (err) {
      console.error("Firebase 연결 실패, 로컬 모드로 전환:", err);
      useFirebase = false;
    }
  }
  const saved = localStorage.getItem("moaduda_data");
  if (saved) state = { ...createDefaultData(), ...JSON.parse(saved) };
  badge.textContent = "로컬 저장 모드";
}

async function saveData() {
  state.lastUpdated = getNowTimestamp(); // <-- 이 줄 추가
  localStorage.setItem("moaduda_data", JSON.stringify(state));
  if (useFirebase && db) {
    try {
      await setDoc(doc(db, ...DOC_REF_PATH), state);
    } catch (err) {
      console.error("Firebase 저장 오류:", err);
    }
  }
  renderHome();
}

// ==========================================
// 4. 네비게이션 (6개 독립 페이지 전환)
// ==========================================
function switchPage(pageName) {
  document.querySelectorAll(".page").forEach(p => p.classList.remove("active"));
  document.querySelectorAll(".nav-btn").forEach(b => b.classList.remove("active"));
  document.getElementById(`page-${pageName}`)?.classList.add("active");
  document.querySelector(`.nav-btn[data-page="${pageName}"]`)?.classList.add("active");
  if (pageName === "home") renderHome();
}

document.querySelectorAll(".nav-btn").forEach(btn => {
  btn.addEventListener("click", () => switchPage(btn.dataset.page));
});
document.querySelectorAll(".summary-card[data-goto]").forEach(card => {
  card.addEventListener("click", () => switchPage(card.dataset.goto));
});

// ==========================================
// 5. 렌더링 함수들
// ==========================================
function renderAll() {
  renderHome();
  renderMandalart();
  renderAnnualCalendar();
  renderWeeklyTodos();
  renderMentalCalendar();
  loadMentalEditor(selectedMentalDate);
  renderOutingList();
  renderInventory();
}

// [페이지 0] 홈
function renderHome() {
  const lastText = state.lastUpdated ? ` · 마지막 수정: ${state.lastUpdated}` : " · 마지막 수정: 기록 없음";
  document.getElementById("home-today-text").textContent = `오늘: ${getTodayWithDay()}${lastText}`;
  document.getElementById("home-dday").textContent = get2027DDay();

  const { doneCount, totalCount, percent } = getMandalartStats();
  document.getElementById("home-mandalart-rate").textContent = `만다라트 ${percent}% (${doneCount}/${totalCount})`;

  const todayMood = state.mentalLogs[getTodayStr()];
  const moodEmojis = { 1: "😭 매우 힘듦", 2: "😞 가라앉음", 3: "😐 보통", 4: "🙂 괜찮음", 5: "😄 아주 좋음" };
  document.getElementById("home-mood-status").textContent = todayMood ? moodEmojis[todayMood.mood] : "미기록";

  const remainingTodos = state.weeklyTodos.filter(t => !t.done).length;
  document.getElementById("home-todo-count").textContent = `남은 할 일 ${remainingTodos}건`;

  const remainingOuting = state.outingItems.filter(i => !i.done).length;
  document.getElementById("home-outing-status").textContent = remainingOuting === 0 ? "모두 챙김!" : `남은 항목 ${remainingOuting}개`;

  const lowCount = state.inventory.filter(item => item.qty <= item.minQty).length;
  document.getElementById("home-low-stock").textContent = `${lowCount}개`;
}

// [페이지 1] 만다라트
function getMandalartStats() {
  let doneCount = 0;
  let totalCount = 64;
  state.mandalart.goals.forEach(g => {
    g.subs.forEach(s => { if (s.done) doneCount++; });
  });
  return { doneCount, totalCount, percent: Math.round((doneCount / totalCount) * 100) };
}

function renderMandalart() {
  const { doneCount, totalCount, percent } = getMandalartStats();
  document.getElementById("m-dday").textContent = get2027DDay();
  document.getElementById("m-done-count").textContent = `${doneCount} / ${totalCount}`;
  document.getElementById("m-total-rate").textContent = `${percent}%`;

  const centerInput = document.getElementById("m-center-goal");
  centerInput.value = state.mandalart.centerGoal;
  centerInput.oninput = (e) => {
    state.mandalart.centerGoal = e.target.value;
    renderMandalartPreview();
    saveData();
  };

  renderMandalartPreview();

  const area = document.getElementById("m-checklist-area");
  area.innerHTML = "";
  state.mandalart.goals.forEach((goal, gIdx) => {
    const gDone = goal.subs.filter(s => s.done).length;
    const div = document.createElement("div");
    div.className = "m-group";
    div.innerHTML = `
      <div class="row-between" style="margin-bottom:6px;">
        <input type="text" value="${goal.title}" data-gidx="${gIdx}" class="m-goal-title" style="font-weight:700;" />
        <span class="subtitle">${gDone}/8</span>
      </div>
    `;
    goal.subs.forEach((sub, sIdx) => {
      const row = document.createElement("div");
      row.className = `m-sub-item ${sub.done ? "done" : ""}`;
      row.innerHTML = `
        <input type="checkbox" ${sub.done ? "checked" : ""} />
        <input type="text" value="${sub.text}" placeholder="세부 실천 계획 ${sIdx + 1}" />
      `;
      row.querySelector('input[type="checkbox"]').addEventListener("change", (e) => {
        sub.done = e.target.checked;
        saveData();
        renderMandalart();
      });
      row.querySelector('input[type="text"]').addEventListener("input", (e) => {
        sub.text = e.target.value;
        saveData();
      });
      div.appendChild(row);
    });
    div.querySelector(".m-goal-title").addEventListener("input", (e) => {
      state.mandalart.goals[gIdx].title = e.target.value;
      renderMandalartPreview();
      saveData();
    });
    area.appendChild(div);
  });
}

function renderMandalartPreview() {
  const grid = document.getElementById("m-grid-preview");
  grid.innerHTML = "";
  const order = [0, 1, 2, 3, "CENTER", 4, 5, 6, 7];
  order.forEach(item => {
    const cell = document.createElement("div");
    if (item === "CENTER") {
      cell.className = "m-cell center";
      cell.textContent = state.mandalart.centerGoal || "핵심 목표";
    } else {
      const g = state.mandalart.goals[item];
      const done = g.subs.filter(s => s.done).length;
      cell.className = `m-cell ${done === 8 ? "done-all" : ""}`;
      cell.innerHTML = `<strong>${item + 1}. ${g.title}</strong><span>${done}/8 완료</span>`;
    }
    grid.appendChild(cell);
  });
}

// 공통 월요일 시작 달력 빌더
function buildCalendar(containerId, year, month, dayCallback) {
  const el = document.getElementById(containerId);
  el.innerHTML = "";
  const firstDay = new Date(year, month, 1).getDay(); // 0=일
  const offset = (firstDay + 6) % 7; // 월요일 시작으로 변환
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  for (let i = 0; i < offset; i++) {
    const empty = document.createElement("div");
    empty.className = "cal-day empty";
    el.appendChild(empty);
  }
  for (let d = 1; d <= daysInMonth; d++) {
    const dateStr = `${year}-${String(month + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    const btn = document.createElement("div");
    btn.className = "cal-day";
    btn.innerHTML = `<span>${d}</span>`;
    dayCallback(btn, dateStr);
    el.appendChild(btn);
  }
}

// [페이지 2] 연간기록
function renderAnnualCalendar() {
  document.getElementById("annual-month-label").textContent = `${currentYear}년 ${annualMonth + 1}월`;
  buildCalendar("annual-calendar", currentYear, annualMonth, (btn, dateStr) => {
    if (state.annualNotes[dateStr]) {
      btn.classList.add("has-note");
      btn.innerHTML += `<small>📝</small>`;
    }
    btn.addEventListener("click", () => {
      selectedAnnualDate = dateStr;
      document.getElementById("annual-selected-date").textContent = `${dateStr} 기록`;
      document.getElementById("annual-day-text").value = state.annualNotes[dateStr] || "";
      document.getElementById("annual-day-editor").classList.remove("hidden");
    });
  });
}
document.getElementById("annual-prev-month").onclick = () => { if (annualMonth > 0) { annualMonth--; renderAnnualCalendar(); } };
document.getElementById("annual-next-month").onclick = () => { if (annualMonth < 11) { annualMonth++; renderAnnualCalendar(); } };
document.getElementById("annual-day-save").onclick = () => {
  state.annualNotes[selectedAnnualDate] = document.getElementById("annual-day-text").value.trim();
  saveData();
  renderAnnualCalendar();
};

function renderWeeklyTodos() {
  const ul = document.getElementById("weekly-todo-list");
  ul.innerHTML = "";
  state.weeklyTodos.forEach((todo, idx) => {
    const li = document.createElement("li");
    li.className = `list-item ${todo.done ? "checked" : ""}`;
    li.innerHTML = `
      <label style="display:flex;align-items:center;gap:8px;flex:1;">
        <input type="checkbox" ${todo.done ? "checked" : ""} />
        <span>${todo.text}</span>
      </label>
      <button class="secondary-btn" style="padding:4px 8px;">삭제</button>
    `;
    li.querySelector("input").onchange = (e) => { todo.done = e.target.checked; saveData(); renderWeeklyTodos(); };
    li.querySelector("button").onclick = () => { state.weeklyTodos.splice(idx, 1); saveData(); renderWeeklyTodos(); };
    ul.appendChild(li);
  });
}
document.getElementById("weekly-todo-add").onclick = () => {
  const inp = document.getElementById("weekly-todo-input");
  if (!inp.value.trim()) return;
  state.weeklyTodos.push({ id: Date.now(), text: inp.value.trim(), done: false });
  inp.value = "";
  saveData();
  renderWeeklyTodos();
};

// [페이지 3] 일일 정신건강 추적표
function renderMentalCalendar() {
  document.getElementById("mental-month-label").textContent = `${currentYear}년 ${mentalMonth + 1}월`;
  const emoji = { 1: "😭", 2: "😞", 3: "😐", 4: "🙂", 5: "😄" };
  buildCalendar("mental-calendar", currentYear, mentalMonth, (btn, dateStr) => {
    const log = state.mentalLogs[dateStr];
    if (log?.mood) {
      btn.classList.add(`mood-${log.mood}`);
      btn.innerHTML += `<span>${emoji[log.mood]}</span>`;
    }
    btn.addEventListener("click", () => loadMentalEditor(dateStr));
  });
}
function loadMentalEditor(dateStr) {
  selectedMentalDate = dateStr;
  const log = state.mentalLogs[dateStr] || { mood: 3, meds: "", note: "" };
  selectedMood = log.mood;
  document.getElementById("mental-selected-date").textContent = `${dateStr} 기록`;
  document.getElementById("mental-meds").value = log.meds || "";
  document.getElementById("mental-note").value = log.note || "";
  document.querySelectorAll("#mood-selector button").forEach(b => {
    b.classList.toggle("selected", Number(b.dataset.mood) === selectedMood);
  });
}
document.querySelectorAll("#mood-selector button").forEach(btn => {
  btn.onclick = () => {
    selectedMood = Number(btn.dataset.mood);
    document.querySelectorAll("#mood-selector button").forEach(b => b.classList.remove("selected"));
    btn.classList.add("selected");
  };
});
document.getElementById("mental-prev-month").onclick = () => { if (mentalMonth > 0) { mentalMonth--; renderMentalCalendar(); } };
document.getElementById("mental-next-month").onclick = () => { if (mentalMonth < 11) { mentalMonth++; renderMentalCalendar(); } };
document.getElementById("mental-save-btn").onclick = () => {
  state.mentalLogs[selectedMentalDate] = {
    mood: selectedMood,
    meds: document.getElementById("mental-meds").value.trim(),
    note: document.getElementById("mental-note").value.trim()
  };
  saveData();
  renderMentalCalendar();
};
document.getElementById("mental-ai-btn").onclick = () => {
  const box = document.getElementById("mental-ai-result");
  box.classList.remove("hidden");
  box.textContent = "추후 Gemini API를 안전하게 연동하면 이 날짜의 기분·약 복용·일기 패턴을 요약해 줍니다.";
};

// [페이지 4] 외출 전 체크리스트
function renderOutingList() {
  const ul = document.getElementById("outing-list");
  ul.innerHTML = "";
  state.outingItems.forEach((item, idx) => {
    const li = document.createElement("li");
    li.className = `list-item ${item.done ? "checked" : ""}`;
    li.innerHTML = `
      <label style="display:flex;align-items:center;gap:8px;flex:1;">
        <input type="checkbox" ${item.done ? "checked" : ""} />
        <span>${item.text}</span>
      </label>
      <button class="secondary-btn" style="padding:4px 8px;">삭제</button>
    `;
    li.querySelector("input").onchange = (e) => { item.done = e.target.checked; saveData(); renderOutingList(); };
    li.querySelector("button").onclick = () => { state.outingItems.splice(idx, 1); saveData(); renderOutingList(); };
    ul.appendChild(li);
  });
}
document.getElementById("outing-add-btn").onclick = () => {
  const inp = document.getElementById("outing-input");
  if (!inp.value.trim()) return;
  state.outingItems.push({ id: Date.now(), text: inp.value.trim(), done: false });
  inp.value = "";
  saveData();
  renderOutingList();
};
document.getElementById("outing-uncheck-all").onclick = () => {
  state.outingItems.forEach(i => (i.done = false));
  saveData();
  renderOutingList();
};

// [페이지 5] 집 비품 & 재고 관리
function renderInventory() {
  const ul = document.getElementById("inventory-list");
  const alertBox = document.getElementById("inventory-alert-box");
  const alertList = document.getElementById("inventory-alert-list");
  ul.innerHTML = "";
  alertList.innerHTML = "";

  const lowItems = state.inventory.filter(item => item.qty <= item.minQty);
  if (lowItems.length > 0) {
    alertBox.classList.remove("hidden");
    alertList.textContent = lowItems.map(i => `${i.name} (현재 ${i.qty}개 / 최소 ${i.minQty}개)`).join(", ");
  } else {
    alertBox.classList.add("hidden");
  }

  state.inventory.forEach((item, idx) => {
    const isLow = item.qty <= item.minQty;
    const li = document.createElement("li");
    li.className = "list-item";
    li.innerHTML = `
      <div>
        <strong>${item.name}</strong>${isLow ? `<span class="badge-low">부족</span>` : ""}
        <div class="subtitle">${item.location} · 최소 유지 ${item.minQty}개</div>
      </div>
      <div class="qty-ctrl">
        <button class="secondary-btn minus">-</button>
        <strong>${item.qty}</strong>
        <button class="secondary-btn plus">+</button>
        <button class="secondary-btn del">삭제</button>
      </div>
    `;
    li.querySelector(".minus").onclick = () => { if (item.qty > 0) { item.qty--; saveData(); renderInventory(); } };
    li.querySelector(".plus").onclick = () => { item.qty++; saveData(); renderInventory(); };
    li.querySelector(".del").onclick = () => { state.inventory.splice(idx, 1); saveData(); renderInventory(); };
    ul.appendChild(li);
  });
}
document.getElementById("inv-add-btn").onclick = () => {
  const name = document.getElementById("inv-name").value.trim();
  const location = document.getElementById("inv-location").value.trim() || "미지정";
  const qty = Number(document.getElementById("inv-qty").value) || 0;
  const minQty = Number(document.getElementById("inv-min").value) || 0;
  if (!name) return;
  state.inventory.push({ id: Date.now(), name, location, qty, minQty });
  document.getElementById("inv-name").value = "";
  document.getElementById("inv-location").value = "";
  saveData();
  renderInventory();
};

// ==========================================
// 6. 공통: 5초 카운트다운 초기화 모달 + JSON 백업
// ==========================================
let resetTimer = null;
const resetModal = document.getElementById("reset-modal");
const yesBtn = document.getElementById("reset-yes-btn");

document.getElementById("open-reset-modal").onclick = () => {
  resetModal.classList.remove("hidden");
  let count = 5;
  yesBtn.disabled = true;
  yesBtn.textContent = `예 (${count})`;
  clearInterval(resetTimer);
  resetTimer = setInterval(() => {
    count--;
    if (count <= 0) {
      clearInterval(resetTimer);
      yesBtn.disabled = false;
      yesBtn.textContent = "예";
    } else {
      yesBtn.textContent = `예 (${count})`;
    }
  }, 1000);
};

document.getElementById("reset-no-btn").onclick = () => {
  clearInterval(resetTimer);
  resetModal.classList.add("hidden");
};

yesBtn.onclick = async () => {
  clearInterval(resetTimer);
  state = createDefaultData();
  await saveData();
  renderAll();
  resetModal.classList.add("hidden");
};

document.getElementById("backup-json-btn").onclick = () => {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `moaduda-backup-${getTodayStr()}.json`;
  a.click();
};

// 앱 시작
(async () => {
  await initStorage();
  renderAll();
})();