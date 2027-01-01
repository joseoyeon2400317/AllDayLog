import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getFirestore, doc, getDoc, setDoc } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

// ==========================================
// 1. Firebase 설정 (기존 본인 프로젝트 값으로 채워 넣으세요!)
// ==========================================
const firebaseConfig = {
  apiKey: "AIzaSyDA6XSXA702yVcgcANdVl1I_gBIA3NBN2g",
  authDomain: "alldaylog.firebaseapp.com",
  projectId: "alldaylog",
  storageBucket: "alldaylog.firebasestorage.app",
  messagingSenderId: "181783193044",
  appId: "1:181783193044:web:f097ce4967aa91ca906241",
  measurementId: "G-N6F1Q209M1"
};



const DOC_REF_PATH = ["users", "personal_2027"];
let db = null;
let useFirebase = Boolean(firebaseConfig.apiKey && firebaseConfig.projectId);

// ==========================================
// 2. 기본 데이터 구조
// ==========================================
function createDefaultData() {
  return {
    lastUpdated: "",

    schedules: {}, // { "2027-01-05": [{ id, time: "14:30", title: "병원 예약" }] }
    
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
    annualNotes: {},
    weeklyTodos: [],
    mentalLogs: {}, // { "2026-12-28": { moodScore: 0, meds: [], event: "", sideEffects: "", emotion: "" } }
    outingItems: [
      { id: 1, text: "지갑", done: false },
      { id: 2, text: "열쇠", done: false },
      { id: 3, text: "보조배터리", done: false }
    ],
    inventory: [
      { id: 1, name: "화장지", location: "화장실 수납장", qty: 2, minQty: 3 }
    ],
    bodycare: {
      timers: [
        { id: "nail", name: "손톱", startAt: Date.now(), running: true, bestMs: 0, dailyNotes: {} },
        { id: "toenail", name: "발톱", startAt: Date.now(), running: true, bestMs: 0, dailyNotes: {} },
        { id: "armpit", name: "겨드랑이 털", startAt: Date.now(), running: true, bestMs: 0, dailyNotes: {} },
        { id: "pubic", name: "음모", startAt: Date.now(), running: true, bestMs: 0, dailyNotes: {} }
      ],
      grooming: [
        { id: "eyebrow", name: "눈썹 정리", lastDate: "" },
        { id: "philtrum", name: "인중 정리", lastDate: "" }
      ],
      dietLogs: []
    }

    
  };
}

let state = createDefaultData();
let currentYear = 2027;
let annualMonth = 0;
let mentalMonth = 0;
let scheduleMonth = 0;
let selectedScheduleDate = getTodayStr();
let selectedAnnualDate = "2027-01-01";
let selectedMentalDate = getTodayStr();
let currentTempMeds = [];

function getTodayStr() {
  const d = new Date();
  return formatDateYMD(d);
}

function formatDateYMD(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function getDayOfWeek(dateObj) {
  return ["일", "월", "화", "수", "목", "금", "토"][dateObj.getDay()];
}

function getTodayWithDay() {
  const d = new Date();
  return `${formatDateYMD(d)}(${getDayOfWeek(d)})`;
}

function getNowTimestamp() {
  const d = new Date();
  return `${getTodayWithDay()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function getNowTimeHHMM() {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function get2027DDay() {
  const now = new Date();
  const end = new Date("2027-12-31T23:59:59");
  const diff = Math.ceil((end - now) / (1000 * 60 * 60 * 24));
  return diff >= 0 ? `D-${diff}` : "종료";
}

function formatDuration(ms) {
  const totalMin = Math.max(0, Math.floor(ms / 60000));
  const days = Math.floor(totalMin / 1440);
  const hours = Math.floor((totalMin % 1440) / 60);
  const mins = totalMin % 60;
  return `${days}일 ${hours}시간 ${mins}분`;
}

// -10 ~ +10 점수 -> 이모지 & 컬러 구간 계산
function getMoodInfo(score) {
  const s = Number(score);
  if (s <= -7) return { emoji: "😭", label: "매우 힘듦", cls: "mood-1" };
  if (s <= -3) return { emoji: "😞", label: "가라앉음", cls: "mood-2" };
  if (s <= 2) return { emoji: "😐", label: "보통", cls: "mood-3" };
  if (s <= 6) return { emoji: "🙂", label: "괜찮음", cls: "mood-4" };
  return { emoji: "😄", label: "아주 좋음", cls: "mood-5" };
}

function mergeWithDefaults(loaded) {
  const def = createDefaultData();
  const merged = { ...def, ...loaded };
  merged.bodycare = {
    timers: loaded?.bodycare?.timers || def.bodycare.timers,
    grooming: loaded?.bodycare?.grooming || def.bodycare.grooming,
    dietLogs: loaded?.bodycare?.dietLogs || []
    
  };
  merged.schedules = loaded?.schedules || {};
  return merged;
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
        state = mergeWithDefaults(snap.data());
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
  const saved = localStorage.getItem("alldaylog_data") || localStorage.getItem("moaduda_data");
  if (saved) state = mergeWithDefaults(JSON.parse(saved));
  badge.textContent = "로컬 저장 모드";
}

async function saveData() {
  state.lastUpdated = getNowTimestamp();
  localStorage.setItem("alldaylog_data", JSON.stringify(state));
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
// 4. 네비게이션
// ==========================================
function switchPage(pageName) {
  document.querySelectorAll(".page").forEach(p => p.classList.remove("active"));
  document.querySelectorAll(".nav-btn").forEach(b => b.classList.remove("active"));
  document.getElementById(`page-${pageName}`)?.classList.add("active");
  document.querySelector(`.nav-btn[data-page="${pageName}"]`)?.classList.add("active");
  if (pageName === "home") renderHome();
  if (pageName === "mental") { renderMentalCalendar(); drawMoodChart(); }
  if (pageName === "bodycare") { renderBodycare(); }
  if (pageName === "schedule") {
  renderScheduleCalendar();
  renderScheduleDayList();
}
}

document.querySelectorAll(".nav-btn").forEach(btn => {
  btn.addEventListener("click", () => switchPage(btn.dataset.page));
});
document.querySelectorAll(".summary-card[data-goto]").forEach(card => {
  card.addEventListener("click", () => switchPage(card.dataset.goto));
});

// ==========================================
// 5. 전체 렌더링
// ==========================================
function renderAll() {
  renderHome();
  renderMandalart();
  renderAnnualCalendar();
  renderWeeklyTodos();
  renderMentalCalendar();
  loadMentalEditor(selectedMentalDate);
  drawMoodChart();
  renderOutingList();
  renderInventory();
  renderBodycare();
  renderScheduleCalendar();
  renderScheduleDayList();
}

// [페이지 0] 홈
function renderHome() {
  const lastText = state.lastUpdated ? ` · 마지막 수정: ${state.lastUpdated}` : " · 마지막 수정: 기록 없음";
  document.getElementById("home-today-text").textContent = `오늘: ${getTodayWithDay()}${lastText}`;
  document.getElementById("home-dday").textContent = get2027DDay();

  const { doneCount, totalCount, percent } = getMandalartStats();
  document.getElementById("home-mandalart-rate").textContent = `만다라트 ${percent}% (${doneCount}/${totalCount})`;

  const todayMood = state.mentalLogs[getTodayStr()];
  if (todayMood && todayMood.moodScore !== undefined) {
    const info = getMoodInfo(todayMood.moodScore);
    const sign = todayMood.moodScore > 0 ? `+${todayMood.moodScore}` : todayMood.moodScore;
    document.getElementById("home-mood-status").textContent = `${info.emoji} ${sign}점`;
  } else {
    document.getElementById("home-mood-status").textContent = "미기록";
  }

  const remainingTodos = state.weeklyTodos.filter(t => !t.done).length;
  document.getElementById("home-todo-count").textContent = `남은 할 일 ${remainingTodos}건`;

  const remainingOuting = state.outingItems.filter(i => !i.done).length;
  document.getElementById("home-outing-status").textContent = remainingOuting === 0 ? "모두 챙김!" : `남은 항목 ${remainingOuting}개`;

  const lowCount = state.inventory.filter(item => item.qty <= item.minQty).length;
  document.getElementById("home-low-stock").textContent = `${lowCount}개`;

  const runningTimers = state.bodycare.timers.filter(t => t.running).length;
  document.getElementById("home-bodycare-status").textContent = `타이머 ${runningTimers}개 진행 중`;

  const todaySchedules = state.schedules?.[getTodayStr()] || [];
  document.getElementById("home-schedule-status").textContent = `${todaySchedules.length}건`;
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

// 공통 꺾은선 그래프 렌더러 (Canvas)
function drawLineChart(canvasId, points, minY, maxY, strokeColor, unitText) {
  const canvas = document.getElementById(canvasId);
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const w = canvas.parentElement.clientWidth || 320;
  const h = 190;
  canvas.width = w;
  canvas.height = h;
  ctx.clearRect(0, 0, w, h);

  const padL = 38, padR = 16, padT = 20, padB = 28;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  if (points.length === 0) {
    ctx.fillStyle = "#6e6e68";
    ctx.font = "13px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("기록된 데이터가 아직 없습니다.", w / 2, h / 2);
    return;
  }

  // 가이드라인
  ctx.strokeStyle = "#e0e0da";
  ctx.lineWidth = 1;
  ctx.fillStyle = "#6e6e68";
  ctx.font = "11px sans-serif";
  ctx.textAlign = "right";
  const steps = 4;
  for (let i = 0; i <= steps; i++) {
    const val = minY + ((maxY - minY) / steps) * i;
    const y = padT + plotH - (i / steps) * plotH;
    ctx.beginPath();
    ctx.moveTo(padL, y);
    ctx.lineTo(w - padR, y);
    ctx.stroke();
    ctx.fillText(Number.isInteger(val) ? `${val}` : val.toFixed(1), padL - 6, y + 4);
  }

  const getX = (idx) => points.length === 1 ? padL + plotW / 2 : padL + (idx / (points.length - 1)) * plotW;
  const getY = (val) => padT + plotH - ((val - minY) / (maxY - minY || 1)) * plotH;

  // 선 그리기
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  points.forEach((p, i) => {
    const x = getX(i);
    const y = getY(p.value);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();

  // 점과 라벨
  ctx.fillStyle = strokeColor;
  ctx.textAlign = "center";
  points.forEach((p, i) => {
    const x = getX(i);
    const y = getY(p.value);
    ctx.beginPath();
    ctx.arc(x, y, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#222220";
    ctx.font = "10px sans-serif";
    ctx.fillText(`${p.value}${unitText}`, x, y - 8);
    if (points.length <= 10 || i === 0 || i === points.length - 1 || i % Math.ceil(points.length / 6) === 0) {
      ctx.fillStyle = "#6e6e68";
      ctx.fillText(p.label, x, h - 8);
    }
    ctx.fillStyle = strokeColor;
  });
}

// 공통 월요일 시작 달력 빌더 (이전/다음 달 날짜를 흐리게 표시)
function buildCalendar(containerId, year, month, showAdjacentDays, dayCallback) {
  const el = document.getElementById(containerId);
  el.innerHTML = "";
  const firstDay = new Date(year, month, 1).getDay();
  const offset = (firstDay + 6) % 7; // 월요일 시작
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  // 이전 달 날짜 채우기
  if (showAdjacentDays) {
    const prevMonthLast = new Date(year, month, 0).getDate();
    for (let i = offset - 1; i >= 0; i--) {
      const d = new Date(year, month - 1, prevMonthLast - i);
      const dateStr = formatDateYMD(d);
      const btn = document.createElement("div");
      btn.className = "cal-day other-month";
      btn.innerHTML = `<span>${d.getDate()}</span>`;
      dayCallback(btn, dateStr, true);
      el.appendChild(btn);
    }
  } else {
    for (let i = 0; i < offset; i++) {
      const empty = document.createElement("div");
      empty.className = "cal-day empty";
      el.appendChild(empty);
    }
  }

  // 이번 달 날짜
  for (let d = 1; d <= daysInMonth; d++) {
    const dateStr = `${year}-${String(month + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    const btn = document.createElement("div");
    btn.className = "cal-day";
    btn.innerHTML = `<span>${d}</span>`;
    dayCallback(btn, dateStr, false);
    el.appendChild(btn);
  }
}

// [페이지 2] 연간기록 (업적 리스트 개별 추가/삭제)
function getAnnualNoteList(dateStr) {
  const raw = state.annualNotes[dateStr];
  if (!raw) return [];
  // 기존 단일 문자열 기록이 있으면 배열로 자동 변환 (데이터 보존)
  if (typeof raw === "string") {
    return [{ id: `legacy_${dateStr}`, text: raw }];
  }
  return Array.isArray(raw) ? raw : [];
}

function renderAnnualDayList() {
  const ul = document.getElementById("annual-day-list");
  if (!ul) return;
  ul.innerHTML = "";

  const notes = getAnnualNoteList(selectedAnnualDate);
  if (notes.length === 0) {
    ul.innerHTML = `<li class="subtitle" style="font-size:0.88rem;">아직 기록된 업적이 없습니다.</li>`;
    return;
  }

  notes.forEach((item, idx) => {
    const li = document.createElement("li");
    li.className = "list-item";
    li.innerHTML = `
      <span>- ${item.text}</span>
      <button type="button" class="secondary-btn" style="padding:4px 8px;">삭제</button>
    `;
    li.querySelector("button").onclick = () => {
      const list = [...getAnnualNoteList(selectedAnnualDate)];
      list.splice(idx, 1);
      if (list.length === 0) {
        delete state.annualNotes[selectedAnnualDate];
      } else {
        state.annualNotes[selectedAnnualDate] = list;
      }
      saveData();
      renderAnnualCalendar();
      renderAnnualDayList();
    };
    ul.appendChild(li);
  });
}

function renderAnnualCalendar() {
  document.getElementById("annual-month-label").textContent = `${currentYear}년 ${annualMonth + 1}월`;
  buildCalendar("annual-calendar", currentYear, annualMonth, false, (btn, dateStr) => {
    if (dateStr === selectedAnnualDate) btn.classList.add("selected");
    const notes = getAnnualNoteList(dateStr);
    if (notes.length > 0) {
      btn.classList.add("has-note");
      btn.innerHTML += `<small>📝 ${notes.length}</small>`;
    }
    btn.addEventListener("click", () => {
      selectedAnnualDate = dateStr;
      renderAnnualCalendar();
      document.getElementById("annual-selected-date").textContent = `${dateStr} 기록`;
      document.getElementById("annual-day-editor").classList.remove("hidden");
      renderAnnualDayList();
    });
  });
}

document.getElementById("annual-prev-month").onclick = () => {
  if (annualMonth > 0) { annualMonth--; renderAnnualCalendar(); }
};
document.getElementById("annual-next-month").onclick = () => {
  if (annualMonth < 11) { annualMonth++; renderAnnualCalendar(); }
};

function addAnnualNote() {
  const inp = document.getElementById("annual-day-input");
  const text = inp.value.trim();
  if (!text) return;

  const list = [...getAnnualNoteList(selectedAnnualDate)];
  list.push({ id: Date.now(), text });
  state.annualNotes[selectedAnnualDate] = list;

  inp.value = "";
  saveData();
  renderAnnualCalendar();
  renderAnnualDayList();
}

document.getElementById("annual-day-add").onclick = addAnnualNote;
document.getElementById("annual-day-input").addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    addAnnualNote();
  }
});

function renderWeeklyTodos() {
  const ul = document.getElementById("weekly-todo-list");
  ul.innerHTML = "";
  state.weeklyTodos.forEach((todo, idx) => {
    const li = document.createElement("li");
    li.className = `list-item ${todo.done ? "checked" : ""}`;
    li.innerHTML = `
      <label>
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
  buildCalendar("mental-calendar", currentYear, mentalMonth, true, (btn, dateStr) => {
    const log = state.mentalLogs[dateStr];
    if (log && log.moodScore !== undefined) {
      const info = getMoodInfo(log.moodScore);
      btn.classList.add(info.cls);
      const sign = log.moodScore > 0 ? `+${log.moodScore}` : log.moodScore;
      btn.innerHTML += `<span style="font-size:0.78rem;">${info.emoji} ${sign}</span>`;
    }
    if (dateStr === selectedMentalDate) btn.classList.add("selected");
    btn.addEventListener("click", () => {
      loadMentalEditor(dateStr);
      renderMentalCalendar();
    });
  });
}

function updateMoodSliderUI(val) {
  const info = getMoodInfo(val);
  const sign = Number(val) > 0 ? `+${val}` : val;
  document.getElementById("mood-score-display").textContent = `${info.emoji} ${sign}점 (${info.label})`;
}

document.getElementById("mood-score-slider").addEventListener("input", (e) => {
  updateMoodSliderUI(e.target.value);
});

function renderMedLogs() {
  const ul = document.getElementById("med-log-list");
  ul.innerHTML = "";
  if (currentTempMeds.length === 0) {
    ul.innerHTML = `<li class="subtitle" style="font-size:0.85rem;">추가된 복용 기록이 없습니다.</li>`;
    return;
  }
  currentTempMeds.forEach((m, idx) => {
    const li = document.createElement("li");
    li.className = "list-item";
    li.innerHTML = `
      <div>
        <strong>${m.category}</strong> · ${m.dose || "용량 미입력"}
        <div class="subtitle">복용 시간: ${m.time || "미입력"}</div>
      </div>
      <button type="button" class="secondary-btn" style="padding:4px 8px;">삭제</button>
    `;
    li.querySelector("button").onclick = () => {
      currentTempMeds.splice(idx, 1);
      renderMedLogs();
    };
    ul.appendChild(li);
  });
}

document.getElementById("med-time-now").onclick = () => {
  document.getElementById("med-time").value = getNowTimeHHMM();
};

document.getElementById("med-add-btn").onclick = () => {
  const category = document.getElementById("med-category").value;
  const dose = document.getElementById("med-dose").value.trim();
  const time = document.getElementById("med-time").value;
  currentTempMeds.push({ category, dose, time });
  document.getElementById("med-dose").value = "";
  renderMedLogs();
};

function loadMentalEditor(dateStr) {
  selectedMentalDate = dateStr;
  const log = state.mentalLogs[dateStr] || { moodScore: 0, meds: [], event: "", sideEffects: "", emotion: "" };
  const score = log.moodScore !== undefined ? log.moodScore : 0;
  document.getElementById("mental-selected-date").textContent = `${dateStr} 기록`;
  document.getElementById("mood-score-slider").value = score;
  updateMoodSliderUI(score);

  currentTempMeds = Array.isArray(log.meds) ? [...log.meds] : [];
  renderMedLogs();

  document.getElementById("mental-event").value = log.event || "";
  document.getElementById("mental-side-effects").value = log.sideEffects || "";
  document.getElementById("mental-emotion").value = log.emotion || "";
}

document.getElementById("mental-prev-month").onclick = () => { if (mentalMonth > 0) { mentalMonth--; renderMentalCalendar(); } };
document.getElementById("mental-next-month").onclick = () => { if (mentalMonth < 11) { mentalMonth++; renderMentalCalendar(); } };

document.getElementById("mental-save-btn").onclick = () => {
  state.mentalLogs[selectedMentalDate] = {
    moodScore: Number(document.getElementById("mood-score-slider").value),
    meds: [...currentTempMeds],
    event: document.getElementById("mental-event").value.trim(),
    sideEffects: document.getElementById("mental-side-effects").value.trim(),
    emotion: document.getElementById("mental-emotion").value.trim()
  };
  saveData();
  renderMentalCalendar();
  drawMoodChart();
  alert(`${selectedMentalDate} 기록이 저장됐어요.`);
};

function drawMoodChart() {
  const entries = Object.entries(state.mentalLogs)
    .filter(([, v]) => v && v.moodScore !== undefined)
    .sort((a, b) => a[0].localeCompare(b[0]))
    .slice(-14)
    .map(([date, v]) => ({ label: date.slice(5), value: Number(v.moodScore) }));
  drawLineChart("mood-chart-canvas", entries, -10, 10, "#3b5b4f", "");
}

document.getElementById("mental-ai-btn").onclick = () => {
  const box = document.getElementById("mental-ai-result");
  box.classList.remove("hidden");
  box.textContent = "추후 Gemini API를 안전하게 연동하면 이 날짜의 기분 점수·약 복용·부작용·감정 패턴을 요약해 줍니다.";
};

// [페이지 4] 외출 전 체크리스트 (순서 변경 ▲▼)
function renderOutingList() {
  const ul = document.getElementById("outing-list");
  ul.innerHTML = "";
  state.outingItems.forEach((item, idx) => {
    const li = document.createElement("li");
    li.className = `list-item ${item.done ? "checked" : ""}`;
    li.innerHTML = `
      <label>
        <input type="checkbox" ${item.done ? "checked" : ""} />
        <span>${item.text}</span>
      </label>
      <div class="item-actions">
        <button class="order-btn up" ${idx === 0 ? "disabled" : ""}>▲</button>
        <button class="order-btn down" ${idx === state.outingItems.length - 1 ? "disabled" : ""}>▼</button>
        <button class="secondary-btn del" style="padding:4px 8px;">삭제</button>
      </div>
    `;
    li.querySelector("input").onchange = (e) => { item.done = e.target.checked; saveData(); renderOutingList(); };
    li.querySelector(".up").onclick = () => {
      if (idx > 0) {
        [state.outingItems[idx - 1], state.outingItems[idx]] = [state.outingItems[idx], state.outingItems[idx - 1]];
        saveData();
        renderOutingList();
      }
    };
    li.querySelector(".down").onclick = () => {
      if (idx < state.outingItems.length - 1) {
        [state.outingItems[idx], state.outingItems[idx + 1]] = [state.outingItems[idx + 1], state.outingItems[idx]];
        saveData();
        renderOutingList();
      }
    };
    li.querySelector(".del").onclick = () => { state.outingItems.splice(idx, 1); saveData(); renderOutingList(); };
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

// [페이지 5] 집 비품 & 재고 관리 (순서 변경 ▲▼)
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
        <button class="order-btn up" ${idx === 0 ? "disabled" : ""}>▲</button>
        <button class="order-btn down" ${idx === state.inventory.length - 1 ? "disabled" : ""}>▼</button>
        <button class="secondary-btn minus">-</button>
        <strong>${item.qty}</strong>
        <button class="secondary-btn plus">+</button>
        <button class="secondary-btn del">삭제</button>
      </div>
    `;
    li.querySelector(".up").onclick = () => {
      if (idx > 0) {
        [state.inventory[idx - 1], state.inventory[idx]] = [state.inventory[idx], state.inventory[idx - 1]];
        saveData();
        renderInventory();
      }
    };
    li.querySelector(".down").onclick = () => {
      if (idx < state.inventory.length - 1) {
        [state.inventory[idx], state.inventory[idx + 1]] = [state.inventory[idx + 1], state.inventory[idx]];
        saveData();
        renderInventory();
      }
    };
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

// [페이지 6] 바디케어
function renderBodycare() {
  renderTimers();
  renderGrooming();
  renderDietLogs();
  drawWeightChart();
  const dateInp = document.getElementById("diet-date");
  if (!dateInp.value) dateInp.value = getTodayStr();
}

function renderTimers() {
  const container = document.getElementById("bodycare-timers");
  container.innerHTML = "";
  const today = getTodayStr();

  state.bodycare.timers.forEach((timer, idx) => {
    const elapsedMs = timer.running && timer.startAt ? Date.now() - timer.startAt : 0;
    const elapsedText = timer.running ? `D+ ${formatDuration(elapsedMs)}째` : "중지됨 (다시 시작 대기)";
    const bestText = timer.bestMs > 0 ? `최고 기록: ${formatDuration(timer.bestMs)}` : "최고 기록: 없음";
    const todayNote = timer.dailyNotes?.[today] || "";

    const card = document.createElement("div");
    card.className = "timer-card";
    card.innerHTML = `
      <div class="timer-header">
        <strong>${timer.name}</strong>
        <button class="secondary-btn del-timer" style="padding:4px 8px;font-size:0.75rem;">삭제</button>
      </div>
      <div class="timer-elapsed">${elapsedText}</div>
      <div class="timer-best">${bestText}</div>
      <div class="timer-note-row">
        <input type="text" class="timer-note-input" placeholder="오늘 상태 메모 (선택)" value="${todayNote}" />
        <button class="secondary-btn save-note-btn" style="padding:6px 10px;">저장</button>
      </div>
      <div class="btn-row" style="margin-top:0;">
        ${timer.running
          ? `<button class="danger-outline-btn fail-btn" style="width:100%;">실패 (초기화)</button>`
          : `<button class="primary-btn start-btn" style="width:100%;">다시 시작하기</button>`
        }
      </div>
    `;

    card.querySelector(".save-note-btn").onclick = () => {
      if (!timer.dailyNotes) timer.dailyNotes = {};
      timer.dailyNotes[today] = card.querySelector(".timer-note-input").value.trim();
      saveData();
      alert(`${timer.name} 오늘 상태 메모가 저장됐어요.`);
    };

    if (timer.running) {
      card.querySelector(".fail-btn").onclick = () => {
        if (!confirm(`"${timer.name}" 타이머를 초기화(실패 처리)할까요?\n현재까지 버틴 시간이 최고 기록보다 길면 자동 저장됩니다.`)) return;
        const currentElapsed = Date.now() - timer.startAt;
        if (currentElapsed > (timer.bestMs || 0)) timer.bestMs = currentElapsed;
        timer.running = false;
        timer.startAt = null;
        saveData();
        renderTimers();
      };
    } else {
      card.querySelector(".start-btn").onclick = () => {
        timer.running = true;
        timer.startAt = Date.now();
        saveData();
        renderTimers();
      };
    }

    card.querySelector(".del-timer").onclick = () => {
      if (!confirm(`"${timer.name}" 항목을 삭제할까요?`)) return;
      state.bodycare.timers.splice(idx, 1);
      saveData();
      renderTimers();
    };

    container.appendChild(card);
  });
}

document.getElementById("timer-add-btn").onclick = () => {
  const inp = document.getElementById("timer-add-input");
  const name = inp.value.trim();
  if (!name) return;
  state.bodycare.timers.push({ id: `t_${Date.now()}`, name, startAt: Date.now(), running: true, bestMs: 0, dailyNotes: {} });
  inp.value = "";
  saveData();
  renderTimers();
};

// 주기적 정리 기록 (추가/삭제/초기화 지원)
function renderGrooming() {
  const container = document.getElementById("bodycare-grooming");
  container.innerHTML = "";
  const today = new Date(getTodayStr());

  state.bodycare.grooming.forEach((item, idx) => {
    let statusText = "아직 기록 없음";
    if (item.lastDate) {
      const last = new Date(item.lastDate);
      const diffDays = Math.floor((today - last) / (1000 * 60 * 60 * 24));
      statusText = `마지막 정리: ${item.lastDate} (${diffDays === 0 ? "오늘" : `${diffDays}일 전`})`;
    }
    const row = document.createElement("div");
    row.className = "grooming-item";
    row.innerHTML = `
      <div>
        <strong>${item.name}</strong>
        <div class="subtitle">${statusText}</div>
      </div>
      <div class="btn-row" style="margin-top:0;">
        <button class="primary-btn done-btn">오늘 정리함</button>
        <button class="secondary-btn reset-btn">초기화</button>
        <button class="secondary-btn del-btn">삭제</button>
      </div>
    `;
    row.querySelector(".done-btn").onclick = () => {
      item.lastDate = getTodayStr();
      saveData();
      renderGrooming();
    };
    row.querySelector(".reset-btn").onclick = () => {
      if (!confirm(`"${item.name}"의 마지막 정리 기록을 초기화할까요?`)) return;
      item.lastDate = "";
      saveData();
      renderGrooming();
    };
    row.querySelector(".del-btn").onclick = () => {
      if (!confirm(`"${item.name}" 항목을 삭제할까요?`)) return;
      state.bodycare.grooming.splice(idx, 1);
      saveData();
      renderGrooming();
    };
    container.appendChild(row);
  });
}

document.getElementById("grooming-add-btn").onclick = () => {
  const inp = document.getElementById("grooming-add-input");
  const name = inp.value.trim();
  if (!name) return;
  state.bodycare.grooming.push({ id: `g_${Date.now()}`, name, lastDate: "" });
  inp.value = "";
  saveData();
  renderGrooming();
};

function drawWeightChart() {
  const pts = [...state.bodycare.dietLogs]
    .filter(e => e.weight !== "" && !isNaN(Number(e.weight)))
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-14)
    .map(e => ({ label: e.date.slice(5), value: Number(e.weight) }));

  if (pts.length === 0) {
    drawLineChart("weight-chart-canvas", [], 40, 70, "#3b5b4f", "kg");
    return;
  }
  const vals = pts.map(p => p.value);
  const minW = Math.floor(Math.min(...vals) - 1);
  const maxW = Math.ceil(Math.max(...vals) + 1);
  drawLineChart("weight-chart-canvas", pts, minW, maxW, "#3b5b4f", "kg");
}

function renderDietLogs() {
  const list = document.getElementById("diet-timeline");
  list.innerHTML = "";
  const sorted = [...state.bodycare.dietLogs].sort((a, b) => b.date.localeCompare(a.date));
  if (sorted.length === 0) {
    list.innerHTML = `<p class="subtitle">아직 등록된 체중/눈바디 기록이 없습니다.</p>`;
    return;
  }
  sorted.forEach(entry => {
    const div = document.createElement("div");
    div.className = "diet-entry";
    const weightText = entry.weight ? ` · ${entry.weight}kg` : "";
    div.innerHTML = `
      <div style="flex:1;">
        <div class="diet-entry-meta">${entry.date}${weightText}</div>
        <div class="diet-entry-memo">${entry.memo || "(메모 없음)"}</div>
      </div>
      <button class="secondary-btn" style="padding:4px 8px;">삭제</button>
    `;
    div.querySelector("button").onclick = () => {
      const idx = state.bodycare.dietLogs.findIndex(e => e.date === entry.date && e.weight === entry.weight && e.memo === entry.memo);
      if (idx > -1) {
        state.bodycare.dietLogs.splice(idx, 1);
        saveData();
        renderDietLogs();
        drawWeightChart();
      }
    };
    list.appendChild(div);
  });
}

document.getElementById("diet-save-btn").onclick = () => {
  const date = document.getElementById("diet-date").value || getTodayStr();
  const weight = document.getElementById("diet-weight").value.trim();
  const memo = document.getElementById("diet-memo").value.trim();
  if (!weight && !memo) {
    alert("체중이나 눈바디 메모 중 하나는 입력해 주세요.");
    return;
  }
  const existing = state.bodycare.dietLogs.findIndex(e => e.date === date);
  if (existing > -1) {
    state.bodycare.dietLogs[existing] = { date, weight, memo };
  } else {
    state.bodycare.dietLogs.push({ date, weight, memo });
  }
  document.getElementById("diet-weight").value = "";
  document.getElementById("diet-memo").value = "";
  saveData();
  renderDietLogs();
  drawWeightChart();
};

setInterval(() => {
  if (document.getElementById("page-bodycare")?.classList.contains("active")) {
    renderTimers();
  }
}, 60000);

window.addEventListener("resize", () => {
  if (document.getElementById("page-mental")?.classList.contains("active")) drawMoodChart();
  if (document.getElementById("page-bodycare")?.classList.contains("active")) drawWeightChart();
});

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
  a.download = `AllDayLog-backup-${getTodayStr()}.json`;
  a.click();
};

// ==========================================
// [페이지 7] 일정관리
// ==========================================
function sortSchedules(arr) {
  return [...arr].sort((a, b) => {
    if (!a.time && !b.time) return 0;
    if (!a.time) return -1; // 종일(시간 미입력)을 맨 위로
    if (!b.time) return 1;
    return a.time.localeCompare(b.time);
  });
}

function renderScheduleCalendar() {
  document.getElementById("schedule-month-label").textContent = `${currentYear}년 ${scheduleMonth + 1}월`;
  buildCalendar("schedule-calendar", currentYear, scheduleMonth, true, (btn, dateStr) => {
    const events = state.schedules?.[dateStr] || [];
    if (events.length > 0) {
      const sorted = sortSchedules(events);
      const wrap = document.createElement("div");
      wrap.className = "cal-events";
      sorted.slice(0, 2).forEach(ev => {
        const pill = document.createElement("div");
        pill.className = "cal-event-pill";
        pill.textContent = ev.time ? `${ev.time} ${ev.title}` : ev.title;
        wrap.appendChild(pill);
      });
      if (sorted.length > 2) {
        const more = document.createElement("div");
        more.className = "cal-event-more";
        more.textContent = `+${sorted.length - 2}건 더`;
        wrap.appendChild(more);
      }
      btn.appendChild(wrap);
    }
    if (dateStr === selectedScheduleDate) btn.classList.add("selected");
    btn.addEventListener("click", () => {
      selectedScheduleDate = dateStr;
      renderScheduleCalendar();
      renderScheduleDayList();
    });
  });
}

function renderScheduleDayList() {
  document.getElementById("schedule-selected-date").textContent = `${selectedScheduleDate} 일정`;
  const ul = document.getElementById("schedule-day-list");
  ul.innerHTML = "";
  const events = sortSchedules(state.schedules?.[selectedScheduleDate] || []);
  if (events.length === 0) {
    ul.innerHTML = `<li class="subtitle" style="font-size:0.88rem;">등록된 일정이 없습니다.</li>`;
    return;
  }
  events.forEach(ev => {
    const li = document.createElement("li");
    li.className = "list-item";
    li.innerHTML = `
      <div>
        <strong>${ev.title}</strong>
        <div class="subtitle">${ev.time ? `시간: ${ev.time}` : "시간 미지정 (종일)"}</div>
      </div>
      <button type="button" class="secondary-btn" style="padding:4px 8px;">삭제</button>
    `;
    li.querySelector("button").onclick = () => {
      const list = state.schedules[selectedScheduleDate] || [];
      const idx = list.findIndex(item => item.id === ev.id);
      if (idx > -1) {
        list.splice(idx, 1);
        if (list.length === 0) delete state.schedules[selectedScheduleDate];
        saveData();
        renderScheduleCalendar();
        renderScheduleDayList();
      }
    };
    ul.appendChild(li);
  });
}

document.getElementById("schedule-prev-month").onclick = () => {
  if (scheduleMonth > 0) { scheduleMonth--; renderScheduleCalendar(); }
};
document.getElementById("schedule-next-month").onclick = () => {
  if (scheduleMonth < 11) { scheduleMonth++; renderScheduleCalendar(); }
};
document.getElementById("schedule-add-btn").onclick = () => {
  const titleInp = document.getElementById("schedule-title");
  const timeInp = document.getElementById("schedule-time");
  const title = titleInp.value.trim();
  const time = timeInp.value;
  if (!title) {
    alert("일정 내용을 입력해 주세요.");
    return;
  }
  if (!state.schedules[selectedScheduleDate]) {
    state.schedules[selectedScheduleDate] = [];
  }
  state.schedules[selectedScheduleDate].push({
    id: Date.now(),
    time,
    title
  });
  titleInp.value = "";
  timeInp.value = "";
  saveData();
  renderScheduleCalendar();
  renderScheduleDayList();
};

// 앱 시작
(async () => {
  await initStorage();
  renderAll();
})();