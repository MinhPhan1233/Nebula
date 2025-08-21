import React, { useEffect, useMemo, useRef, useState } from "react";

/**
 * LỊCH TÍM NEBULA – Calendar App
 * - Tông màu gradient tím chuyên nghiệp + hiệu ứng sao hiện đại (Canvas)
 * - Các tính năng:
 *   • Chế độ xem: Tháng / Tuần / Ngày
 *   • Thêm/Sửa/Xoá sự kiện, kéo thả để đổi ngày (basic drag & drop)
 *   • Sự kiện lặp: hàng ngày / hàng tuần / hàng tháng (đơn giản)
 *   • Tìm kiếm nhanh, lọc theo tag/màu, vị trí
 *   • Nhắc việc (Notification API) + đánh dấu sự kiện sắp diễn ra
 *   • Đồng bộ LocalStorage, Import/Export JSON
 *   • Phím tắt: N (New), T (Today), / (Search), ←/→ (Điều hướng)
 *   • Bộ chọn múi giờ hiển thị (giản lược – dùng offset giả lập)
 *   • Giao diện responsive, card kính mờ, đổ bóng mềm
 */

// ==== Utils ====
const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const addMinutes = (d, n) => new Date(d.getTime() + n * 60000);
const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
const toISODate = (d) => d.toISOString();
const pad = (n) => (n < 10 ? `0${n}` : `${n}`);
const fmtTime = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const clone = (obj) => JSON.parse(JSON.stringify(obj));

// Simple random id
const uid = () => Math.random().toString(36).slice(2, 10);

// Colors
const COLORS = [
  "#A78BFA", // violet-400
  "#8B5CF6", // violet-500
  "#7C3AED", // violet-600
  "#C084FC", // fuchsia-400
  "#E879F9", // fuchsia-400/500
  "#22D3EE", // cyan-400
  "#34D399", // emerald-400
  "#FBBF24", // amber-400
  "#F87171", // red-400
];

const TAGS = ["Công việc", "Cá nhân", "Học tập", "Sức khoẻ", "Gia đình", "Khác"];

// Recurring helpers (very simple expand within a range)
function expandRecurring(event, rangeStart, rangeEnd) {
  const instances = [];
  const baseStart = new Date(event.start);
  const baseEnd = new Date(event.end);
  const rule = event.recurring; // { type: 'none'|'daily'|'weekly'|'monthly', until?: ISOString, count?: number }
  if (!rule || rule.type === "none") return [event];

  let currentCount = 0;
  let cursorStart = new Date(baseStart);
  let cursorEnd = new Date(baseEnd);
  let until = rule.until ? new Date(rule.until) : null;

  while (true) {
    if (cursorStart > rangeEnd) break;
    if ((!until || cursorStart <= until) && (!rule.count || currentCount < rule.count)) {
      // include if overlaps range
      if (cursorEnd >= rangeStart && cursorStart <= rangeEnd) {
        const inst = clone(event);
        inst._instanceId = uid();
        inst.start = new Date(cursorStart);
        inst.end = new Date(cursorEnd);
        instances.push(inst);
      }
      currentCount++;
    } else {
      break;
    }
    // advance by rule
    if (rule.type === "daily") {
      cursorStart = addDays(cursorStart, 1);
      cursorEnd = addDays(cursorEnd, 1);
    } else if (rule.type === "weekly") {
      cursorStart = addDays(cursorStart, 7);
      cursorEnd = addDays(cursorEnd, 7);
    } else if (rule.type === "monthly") {
      const s = new Date(cursorStart);
      const e = new Date(cursorEnd);
      s.setMonth(s.getMonth() + 1);
      e.setMonth(e.getMonth() + 1);
      cursorStart = s;
      cursorEnd = e;
    } else break;
  }
  return instances;
}

// Build weeks for month view
function getMonthMatrix(date) {
  const first = new Date(date.getFullYear(), date.getMonth(), 1);
  const start = addDays(first, -((first.getDay() + 6) % 7)); // Monday-first
  const weeks = [];
  for (let w = 0; w < 6; w++) {
    const days = [];
    for (let d = 0; d < 7; d++) days.push(addDays(start, w * 7 + d));
    weeks.push(days);
  }
  return weeks;
}

// Timezone offsets (display only)
const TIMEZONES = [
  { label: "UTC-07 Los Angeles", offset: -420 },
  { label: "UTC+00 London", offset: 0 },
  { label: "UTC+01 Berlin", offset: 60 },
  { label: "UTC+07 Việt Nam", offset: 420 },
  { label: "UTC+08 Singapore", offset: 480 },
  { label: "UTC+09 Tokyo", offset: 540 },
];

function applyOffset(date, offsetMin) {
  const localOffset = date.getTimezoneOffset();
  const diff = offsetMin - localOffset; // minutes
  return new Date(date.getTime() + diff * 60000);
}

// ==== Starfield Canvas Background ====
function Starfield() {
  const ref = useRef(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext("2d");
    let w = (c.width = c.offsetWidth);
    let h = (c.height = c.offsetHeight);

    const stars = Array.from({ length: 160 }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      z: Math.random() * 0.7 + 0.3,
      r: Math.random() * 1.2 + 0.3,
      vx: (Math.random() - 0.5) * 0.05,
      vy: (Math.random() - 0.5) * 0.05,
    }));

    let raf;
    const render = () => {
      ctx.clearRect(0, 0, w, h);
      // subtle radial vignette
      const grad = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.max(w, h));
      grad.addColorStop(0, "rgba(255,255,255,0.05)");
      grad.addColorStop(1, "rgba(0,0,0,0.1)");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      for (const s of stars) {
        s.x += s.vx * s.z * 2;
        s.y += s.vy * s.z * 2;
        if (s.x < 0) s.x = w; if (s.x > w) s.x = 0; if (s.y < 0) s.y = h; if (s.y > h) s.y = 0;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r * s.z, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255,255,255,${0.5 + 0.5 * s.z})`;
        ctx.fill();
      }
      raf = requestAnimationFrame(render);
    };
    const onResize = () => { w = c.width = c.offsetWidth; h = c.height = c.offsetHeight; };
    window.addEventListener("resize", onResize);
    render();
    return () => { cancelAnimationFrame(raf); window.removeEventListener("resize", onResize); };
  }, []);
  return (
    <canvas
      ref={ref}
      className="pointer-events-none absolute inset-0 w-full h-full opacity-60 mix-blend-screen"
      aria-hidden
    />
  );
}

// ==== Storage ====
const STORAGE_KEY = "nebula-calendar-events-v1";
const loadEvents = () => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw).map((e) => ({ ...e, start: new Date(e.start), end: new Date(e.end) }));
    return parsed;
  } catch { return []; }
};
const saveEvents = (events) => localStorage.setItem(STORAGE_KEY, JSON.stringify(events));

// ==== Components ====
function TopBar({ view, setView, onPrev, onNext, onToday, onNew, date, search, setSearch, tz, setTz }) {
  const title = useMemo(() => {
    const m = date.toLocaleString("vi-VN", { month: "long", year: "numeric" });
    return m.charAt(0).toUpperCase() + m.slice(1);
  }, [date]);

  return (
    <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/10 p-3 backdrop-blur-xl shadow-lg">
      <div className="flex items-center gap-2">
        <button onClick={onPrev} className="rounded-xl bg-white/10 px-3 py-2 text-sm text-white hover:bg-white/20">←</button>
        <button onClick={onToday} className="rounded-xl bg-white/10 px-3 py-2 text-sm text-white hover:bg-white/20">Hôm nay</button>
        <button onClick={onNext} className="rounded-xl bg-white/10 px-3 py-2 text-sm text-white hover:bg-white/20">→</button>
        <div className="ml-3 text-lg font-semibold text-white drop-shadow">{title}</div>
      </div>
      <div className="flex-1" />
      <div className="flex items-center gap-2">
        <input
          placeholder="Tìm kiếm (/)..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-56 rounded-xl border border-white/10 bg-white/10 px-3 py-2 text-sm text-white placeholder-white/60 outline-none focus:ring-2 focus:ring-fuchsia-300/60"
        />
        <select
          value={tz}
          onChange={(e) => setTz(parseInt(e.target.value))}
          className="rounded-xl border border-white/10 bg-white/10 px-3 py-2 text-sm text-white outline-none"
        >
          {TIMEZONES.map((t) => (
            <option className="bg-violet-800" value={t.offset} key={t.offset}>{t.label}</option>
          ))}
        </select>
        <div className="flex items-center rounded-xl bg-white/10 p-1">
          {(["month", "week", "day"]).map((v) => (
            <button key={v} onClick={() => setView(v)} className={`px-3 py-2 text-sm rounded-lg ${view===v? "bg-white/30 text-white" : "text-white/80 hover:text-white"}`}>{v.toUpperCase()}</button>
          ))}
        </div>
        <button onClick={onNew} className="rounded-xl bg-gradient-to-r from-fuchsia-400 to-violet-600 px-4 py-2 text-sm font-semibold text-white shadow-lg hover:opacity-90">+ Sự kiện</button>
      </div>
    </div>
  );
}

function Sidebar({ miniMonth, setDate, filters, setFilters, onImport, onExport, stats }) {
  const weeks = getMonthMatrix(miniMonth);
  const today = new Date();
  return (
    <div className="relative z-10 space-y-4 rounded-2xl border border-white/10 bg-white/10 p-4 backdrop-blur-xl shadow-lg">
      <div>
        <div className="mb-2 text-sm font-semibold text-white/90">Lịch nhỏ</div>
        <div className="grid grid-cols-7 gap-1 text-center text-xs text-white/80">
          {["T2","T3","T4","T5","T6","T7","CN"].map((d)=> <div key={d} className="py-1">{d}</div>)}
          {weeks.flat().map((d, i) => {
            const isCur = d.getMonth() === miniMonth.getMonth();
            const isToday = sameDay(d, today);
            return (
              <button
                key={i}
                onClick={() => setDate(d)}
                className={`rounded-lg py-1 ${isCur? "text-white" : "text-white/40"} ${isToday? "bg-white/20" : "hover:bg-white/10"}`}
              >{d.getDate()}</button>
            );
          })}
        </div>
      </div>

      <div className="h-px bg-white/10" />

      <div>
        <div className="mb-2 text-sm font-semibold text-white/90">Bộ lọc</div>
        <div className="space-y-2">
          <input
            placeholder="Tag (vd: Công việc)"
            value={filters.tag||""}
            onChange={(e)=>setFilters((f)=>({...f, tag: e.target.value}))}
            className="w-full rounded-xl border border-white/10 bg-white/10 px-3 py-2 text-xs text-white placeholder-white/60 outline-none"
          />
          <input
            placeholder="Địa điểm"
            value={filters.location||""}
            onChange={(e)=>setFilters((f)=>({...f, location: e.target.value}))}
            className="w-full rounded-xl border border-white/10 bg-white/10 px-3 py-2 text-xs text-white placeholder-white/60 outline-none"
          />
          <select
            value={filters.color||""}
            onChange={(e)=>setFilters((f)=>({...f, color: e.target.value}))}
            className="w-full rounded-xl border border-white/10 bg-white/10 px-3 py-2 text-xs text-white outline-none"
          >
            <option className="bg-violet-800" value="">Màu bất kỳ</option>
            {COLORS.map((c)=> <option className="bg-violet-800" value={c} key={c}>{c}</option>)}
          </select>
          <button onClick={()=>setFilters({})} className="w-full rounded-xl bg-white/10 px-3 py-2 text-xs text-white hover:bg-white/20">Xoá lọc</button>
        </div>
      </div>

      <div className="h-px bg-white/10" />

      <div className="space-y-2">
        <div className="text-sm font-semibold text-white/90">Dữ liệu</div>
        <div className="flex gap-2">
          <button onClick={onExport} className="flex-1 rounded-xl bg-white/10 px-3 py-2 text-xs text-white hover:bg-white/20">Export JSON</button>
          <label className="flex-1 cursor-pointer rounded-xl bg-white/10 px-3 py-2 text-center text-xs text-white hover:bg-white/20">
            Import JSON
            <input type="file" accept="application/json" className="hidden" onChange={onImport} />
          </label>
        </div>
        <div className="rounded-xl bg-white/5 p-3 text-xs text-white/80">
          <div>Tổng sự kiện: <b className="text-white">{stats.total}</b></div>
          <div>Trong tháng: <b className="text-white">{stats.month}</b></div>
          <div>Sắp diễn ra (24h): <b className="text-white">{stats.upcoming}</b></div>
        </div>
      </div>
    </div>
  );
}

function EventModal({ open, onClose, onSave, initial }) {
  const [form, setForm] = useState(() => initial || {
    id: uid(),
    title: "",
    start: startOfDay(new Date()),
    end: addMinutes(startOfDay(new Date()), 60),
    allDay: false,
    color: COLORS[1],
    tag: "",
    location: "",
    notes: "",
    recurring: { type: "none", until: "", count: 0 },
  });

  useEffect(()=>{ if (initial) setForm({ ...initial }); }, [initial]);
  if (!open) return null;

  const save = () => {
    if (!form.title.trim()) return alert("Vui lòng nhập tiêu đề");
    if (new Date(form.end) <= new Date(form.start)) return alert("Thời gian kết thúc phải sau bắt đầu");
    onSave(form); onClose();
  };

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4">
      <div className="w-full max-w-2xl rounded-2xl border border-white/10 bg-gradient-to-br from-violet-700/60 to-fuchsia-600/60 p-4 text-white backdrop-blur-xl shadow-2xl">
        <div className="mb-3 flex items-center justify-between">
          <div className="text-lg font-semibold">{initial? "Sửa sự kiện" : "Thêm sự kiện"}</div>
          <button onClick={onClose} className="rounded-lg bg-white/10 px-2 py-1 hover:bg-white/20">✕</button>
        </div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <label className="space-y-1">
            <div className="text-xs text-white/80">Tiêu đề</div>
            <input value={form.title} onChange={(e)=>setForm({...form, title:e.target.value})} className="w-full rounded-xl border border-white/10 bg-white/10 px-3 py-2 outline-none" />
          </label>
          <label className="space-y-1">
            <div className="text-xs text-white/80">Tag</div>
            <input value={form.tag} onChange={(e)=>setForm({...form, tag:e.target.value})} list="tag-list" className="w-full rounded-xl border border-white/10 bg-white/10 px-3 py-2 outline-none" />
            <datalist id="tag-list">{TAGS.map(t=> <option key={t} value={t} />)}</datalist>
          </label>
          <label className="space-y-1">
            <div className="text-xs text-white/80">Bắt đầu</div>
            <input type="datetime-local" value={toLocalInput(form.start)} onChange={(e)=>setForm({...form, start:new Date(e.target.value)})} className="w-full rounded-xl border border-white/10 bg-white/10 px-3 py-2 outline-none" />
          </label>
          <label className="space-y-1">
            <div className="text-xs text-white/80">Kết thúc</div>
            <input type="datetime-local" value={toLocalInput(form.end)} onChange={(e)=>setForm({...form, end:new Date(e.target.value)})} className="w-full rounded-xl border border-white/10 bg-white/10 px-3 py-2 outline-none" />
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={form.allDay} onChange={(e)=>setForm({...form, allDay:e.target.checked})} />
            <span className="text-sm">Cả ngày</span>
          </label>
          <label className="space-y-1">
            <div className="text-xs text-white/80">Màu</div>
            <select value={form.color} onChange={(e)=>setForm({...form, color:e.target.value})} className="w-full rounded-xl border border-white/10 bg-white/10 px-3 py-2 outline-none">
              {COLORS.map(c=> <option className="bg-violet-900" key={c} value={c}>{c}</option>)}
            </select>
          </label>
          <label className="space-y-1 md:col-span-2">
            <div className="text-xs text-white/80">Địa điểm</div>
            <input value={form.location} onChange={(e)=>setForm({...form, location:e.target.value})} className="w-full rounded-xl border border-white/10 bg-white/10 px-3 py-2 outline-none" />
          </label>
          <label className="space-y-1 md:col-span-2">
            <div className="text-xs text-white/80">Ghi chú</div>
            <textarea value={form.notes} onChange={(e)=>setForm({...form, notes:e.target.value})} rows={3} className="w-full rounded-xl border border-white/10 bg-white/10 px-3 py-2 outline-none" />
          </label>
          <div className="md:col-span-2 grid grid-cols-1 md:grid-cols-3 gap-3">
            <label className="space-y-1">
              <div className="text-xs text-white/80">Lặp</div>
              <select value={form.recurring?.type||"none"} onChange={(e)=>setForm({...form, recurring:{...form.recurring, type:e.target.value}})} className="w-full rounded-xl border border-white/10 bg-white/10 px-3 py-2 outline-none">
                <option value="none">Không</option>
                <option value="daily">Hàng ngày</option>
                <option value="weekly">Hàng tuần</option>
                <option value="monthly">Hàng tháng</option>
              </select>
            </label>
            <label className="space-y-1">
              <div className="text-xs text-white/80">Đến ngày (tuỳ chọn)</div>
              <input type="date" value={form.recurring?.until? toLocalDate(form.recurring.until):""} onChange={(e)=>setForm({...form, recurring:{...form.recurring, until:e.target.value? new Date(e.target.value):""}})} className="w-full rounded-xl border border-white/10 bg-white/10 px-3 py-2 outline-none" />
            </label>
            <label className="space-y-1">
              <div className="text-xs text-white/80">Số lần (tuỳ chọn)</div>
              <input type="number" min={0} value={form.recurring?.count||0} onChange={(e)=>setForm({...form, recurring:{...form.recurring, count:parseInt(e.target.value)||0}})} className="w-full rounded-xl border border-white/10 bg-white/10 px-3 py-2 outline-none" />
            </label>
          </div>
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <button onClick={onClose} className="rounded-xl bg-white/10 px-4 py-2 hover:bg-white/20">Huỷ</button>
          <button onClick={save} className="rounded-xl bg-gradient-to-r from-fuchsia-400 to-violet-600 px-4 py-2 font-semibold text-white shadow-lg">Lưu</button>
        </div>
      </div>
    </div>
  );
}

function toLocalInput(date) {
  const d = new Date(date);
  const yyyy = d.getFullYear();
  const mm = pad(d.getMonth() + 1);
  const dd = pad(d.getDate());
  const hh = pad(d.getHours());
  const mi = pad(d.getMinutes());
  return `${yyyy}-${mm}-${dd}T${hh}:${mi}`;
}
function toLocalDate(date) {
  const d = new Date(date);
  const yyyy = d.getFullYear();
  const mm = pad(d.getMonth() + 1);
  const dd = pad(d.getDate());
  return `${yyyy}-${mm}-${dd}`;
}

function EventBadge({ e, tzOffset, onEdit, onDelete, compact }) {
  const start = applyOffset(new Date(e.start), tzOffset);
  const end = applyOffset(new Date(e.end), tzOffset);
  const soon = Date.now() + 24*60*60*1000 >= new Date(e.start).getTime();
  return (
    <div
      draggable
      onDragStart={(ev)=>{ev.dataTransfer.setData("text/plain", JSON.stringify({ id: e.id }));}}
      className="group flex items-center gap-2 rounded-lg px-2 py-1 text-xs text-white shadow-sm"
      style={{ background: e.color, opacity: soon? 1 : 0.95 }}
    >
      <span className="truncate font-semibold">{e.title}</span>
      {!e.allDay && !compact && <span className="ml-auto rounded bg-black/20 px-1">{fmtTime(start)}–{fmtTime(end)}</span>}
      {e.tag && !compact && <span className="rounded bg-black/20 px-1">#{e.tag}</span>}
      <div className="ml-auto hidden gap-1 group-hover:flex">
        <button onClick={()=>onEdit(e)} className="rounded bg-white/20 px-1">Sửa</button>
        <button onClick={()=>onDelete(e)} className="rounded bg-black/30 px-1">Xoá</button>
      </div>
    </div>
  );
}

function MonthView({ date, events, onCellDrop, tzOffset, onEdit, onDelete }) {
  const weeks = getMonthMatrix(date);
  const month = date.getMonth();
  return (
    <div className="grid grid-cols-7 gap-2">
      {["T2","T3","T4","T5","T6","T7","CN"].map((d)=> <div key={d} className="px-2 text-sm font-semibold text-white/80">{d}</div>)}
      {weeks.flat().map((d,i)=>{
        const dayEvents = events.filter((e)=> sameDay(new Date(e.start), d));
        const faded = d.getMonth() !== month;
        return (
          <div key={i}
               onDragOver={(e)=>e.preventDefault()}
               onDrop={(ev)=>{ const data = JSON.parse(ev.dataTransfer.getData("text/plain")); onCellDrop(data.id, d); }}
               className={`min-h-[120px] rounded-2xl border border-white/10 bg-white/5 p-2 ${faded? "opacity-50" : ""}`}
          >
            <div className="mb-1 flex items-center justify-between text-xs text-white/70">
              <span>{d.getDate()}</span>
            </div>
            <div className="space-y-1">
              {dayEvents.map((e)=> <EventBadge key={(e._instanceId||e.id)} e={e} tzOffset={tzOffset} onEdit={onEdit} onDelete={onDelete} compact />)}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function WeekView({ date, events, onCellDrop, tzOffset, onEdit, onDelete }) {
  const start = addDays(date, -((date.getDay()+6)%7)); // Monday
  const days = Array.from({length:7}, (_,i)=> addDays(start,i));
  const hours = Array.from({length:24}, (_,i)=> i);
  return (
    <div className="grid grid-cols-[60px_repeat(7,1fr)] gap-2">
      <div></div>
      {days.map((d,i)=> <div key={i} className="text-center text-sm font-semibold text-white/80">{d.toLocaleDateString("vi-VN",{weekday:"short"})} {d.getDate()}</div>)}
      {hours.map((h)=> (
        <React.Fragment key={h}>
          <div className="text-right pr-1 text-xs text-white/60">{pad(h)}:00</div>
          {days.map((d,di)=>{
            const cellStart = new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, 0, 0);
            const cellEvents = events.filter((e)=> sameDay(new Date(e.start), d) && new Date(e.start).getHours() === h);
            return (
              <div key={di}
                   onDragOver={(e)=>e.preventDefault()}
                   onDrop={(ev)=>{ const data = JSON.parse(ev.dataTransfer.getData("text/plain")); onCellDrop(data.id, cellStart); }}
                   className="min-h-[48px] rounded-xl border border-white/10 bg-white/5 p-1"
              >
                <div className="space-y-1">
                  {cellEvents.map((e)=> <EventBadge key={(e._instanceId||e.id)} e={e} tzOffset={tzOffset} onEdit={onEdit} onDelete={onDelete} />)}
                </div>
              </div>
            );
          })}
        </React.Fragment>
      ))}
    </div>
  );
}

function DayView({ date, events, onCellDrop, tzOffset, onEdit, onDelete }) {
  const hours = Array.from({length:24}, (_,i)=> i);
  return (
    <div className="grid grid-cols-[60px_1fr] gap-2">
      <div></div>
      <div className="text-center text-sm font-semibold text-white/80">{date.toLocaleDateString("vi-VN",{weekday:"long"})}</div>
      {hours.map((h)=>{
        const cellStart = new Date(date.getFullYear(), date.getMonth(), date.getDate(), h, 0, 0);
        const cellEvents = events.filter((e)=> sameDay(new Date(e.start), date) && new Date(e.start).getHours() === h);
        return (
          <React.Fragment key={h}>
            <div className="text-right pr-1 text-xs text-white/60">{pad(h)}:00</div>
            <div
              onDragOver={(e)=>e.preventDefault()}
              onDrop={(ev)=>{ const data = JSON.parse(ev.dataTransfer.getData("text/plain")); onCellDrop(data.id, cellStart); }}
              className="min-h-[48px] rounded-xl border border-white/10 bg-white/5 p-1"
            >
              <div className="space-y-1">
                {cellEvents.map((e)=> <EventBadge key={(e._instanceId||e.id)} e={e} tzOffset={tzOffset} onEdit={onEdit} onDelete={onDelete} />)}
              </div>
            </div>
          </React.Fragment>
        );
      })}
    </div>
  );
}

export default function App() {
  const [date, setDate] = useState(new Date());
  const [view, setView] = useState("month");
  const [tz, setTz] = useState(420); // VN default
  const [events, setEvents] = useState(loadEvents());
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState({});

  // Save to storage
  useEffect(()=> saveEvents(events), [events]);

  // Notifications for upcoming events (within 15m)
  useEffect(()=>{
    if (Notification && Notification.permission === "default") {
      Notification.requestPermission();
    }
    const t = setInterval(()=>{
      const now = Date.now();
      const soon = events.filter(e => new Date(e.start).getTime() - now <= 15*60*1000 && new Date(e.start).getTime() - now > 0);
      soon.forEach((e)=>{
        if (Notification && Notification.permission === "granted") {
          new Notification("Nhắc lịch: " + e.title, { body: new Date(e.start).toLocaleString("vi-VN") });
        }
      });
    }, 60*1000);
    return ()=> clearInterval(t);
  }, [events]);

  // Keyboard shortcuts
  useEffect(()=>{
    const onKey = (e) => {
      if (e.key === "N" || e.key === "n") { e.preventDefault(); setEditing(null); setModalOpen(true); }
      if (e.key === "T" || e.key === "t") { e.preventDefault(); setDate(new Date()); }
      if (e.key === "/") { e.preventDefault(); const el = document.querySelector("input[placeholder='Tìm kiếm (/)...']"); el?.focus(); }
      if (e.key === "ArrowLeft") setDate((d)=> addDays(d, view==='month'? -30 : view==='week'? -7 : -1));
      if (e.key === "ArrowRight") setDate((d)=> addDays(d, view==='month'? +30 : view==='week'? +7 : +1));
    };
    window.addEventListener("keydown", onKey);
    return ()=> window.removeEventListener("keydown", onKey);
  }, [view]);

  // Navigation handlers
  const onPrev = () => setDate((d)=> addDays(d, view==='month'? -30 : view==='week'? -7 : -1));
  const onNext = () => setDate((d)=> addDays(d, view==='month'? +30 : view==='week'? +7 : +1));
  const onToday = () => setDate(new Date());

  // CRUD
  const createEvent = () => { setEditing(null); setModalOpen(true); };
  const saveEvent = (evt) => {
    setEvents((arr)=>{
      const exists = arr.some((e)=> e.id === evt.id);
      const next = exists? arr.map((e)=> e.id===evt.id? evt : e) : [...arr, evt];
      return next.sort((a,b)=> new Date(a.start) - new Date(b.start));
    });
  };
  const editEvent = (e) => { setEditing(e); setModalOpen(true); };
  const deleteEvent = (e) => {
    if (confirm("Xoá sự kiện này?")) setEvents((arr)=> arr.filter((x)=> x.id !== e.id));
  };

  // Drag drop move event to a new start datetime (keeping duration)
  const onCellDrop = (id, newStart) => {
    setEvents((arr)=> arr.map((e)=>{
      if (e.id !== id) return e;
      const dur = new Date(e.end).getTime() - new Date(e.start).getTime();
      const ns = new Date(newStart);
      return { ...e, start: ns, end: new Date(ns.getTime()+dur) };
    }));
  };

  // Compute visible events (expand recurring only for visible range)
  const range = useMemo(()=>{
    if (view === "month") {
      const weeks = getMonthMatrix(date);
      const start = weeks[0][0];
      const end = weeks[5][6];
      return { start, end };
    } else if (view === "week") {
      const start = addDays(date, -((date.getDay()+6)%7));
      const end = addDays(start, 6);
      return { start, end };
    } else {
      const start = startOfDay(date);
      const end = addDays(start, 1);
      return { start, end };
    }
  }, [date, view]);

  const visible = useMemo(()=>{
    const expanded = events.flatMap((e)=> expandRecurring(e, range.start, range.end));
    return expanded.filter((e)=>{
      const matchesSearch = !search || JSON.stringify(e).toLowerCase().includes(search.toLowerCase());
      const matchesTag = !filters.tag || (e.tag||"").toLowerCase().includes(filters.tag.toLowerCase());
      const matchesLoc = !filters.location || (e.location||"").toLowerCase().includes(filters.location.toLowerCase());
      const matchesColor = !filters.color || e.color === filters.color;
      return matchesSearch && matchesTag && matchesLoc && matchesColor;
    });
  }, [events, range, search, filters]);

  // Stats
  const stats = useMemo(()=>{
    const total = events.length;
    const monthStart = new Date(date.getFullYear(), date.getMonth(), 1);
    const monthEnd = new Date(date.getFullYear(), date.getMonth()+1, 0, 23, 59, 59);
    const month = events.filter(e => new Date(e.start) >= monthStart && new Date(e.start) <= monthEnd).length;
    const upcoming = events.filter(e => new Date(e.start).getTime() - Date.now() <= 24*60*60*1000 && new Date(e.start) > new Date()).length;
    return { total, month, upcoming };
  }, [events, date]);

  // Export / Import
  const onExport = () => {
    const blob = new Blob([JSON.stringify(events, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = "nebula-calendar.json"; a.click();
    URL.revokeObjectURL(url);
  };
  const onImport = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(reader.result);
        const parsed = data.map((ev)=> ({ ...ev, start: new Date(ev.start), end: new Date(ev.end) }));
        setEvents(parsed);
      } catch(err) { alert("File không hợp lệ"); }
    };
    reader.readAsText(file);
  };

  const tzOffset = tz; // minutes

  return (
    <div className="relative min-h-screen w-full overflow-hidden bg-gradient-to-br from-[#1f1147] via-[#2d0b52] to-[#4c0d7b] p-4">
      <Starfield />

      <div className="mx-auto max-w-7xl space-y-4">
        <TopBar
          view={view}
          setView={setView}
          onPrev={onPrev}
          onNext={onNext}
          onToday={onToday}
          onNew={createEvent}
          date={date}
          search={search}
          setSearch={setSearch}
          tz={tz}
          setTz={setTz}
        />

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[300px_1fr]">
          <Sidebar
            miniMonth={date}
            setDate={setDate}
            filters={filters}
            setFilters={setFilters}
            onExport={onExport}
            onImport={onImport}
            stats={stats}
          />

          <div className="relative z-10 rounded-2xl border border-white/10 bg-white/10 p-4 backdrop-blur-xl shadow-xl">
            {view === "month" && (
              <MonthView
                date={date}
                events={visible}
                onCellDrop={onCellDrop}
                tzOffset={tzOffset}
                onEdit={editEvent}
                onDelete={deleteEvent}
              />
            )}
            {view === "week" && (
              <WeekView
                date={date}
                events={visible}
                onCellDrop={onCellDrop}
                tzOffset={tzOffset}
                onEdit={editEvent}
                onDelete={deleteEvent}
              />
            )}
            {view === "day" && (
              <DayView
                date={date}
                events={visible}
                onCellDrop={onCellDrop}
                tzOffset={tzOffset}
                onEdit={editEvent}
                onDelete={deleteEvent}
              />
            )}
          </div>
        </div>
      </div>

      <EventModal
        open={modalOpen}
        onClose={()=>setModalOpen(false)}
        onSave={saveEvent}
        initial={editing}
      />

      {/* Footer tips */}
      <div className="pointer-events-none fixed inset-x-0 bottom-2 z-10 mx-auto w-fit rounded-full border border-white/10 bg-white/10 px-4 py-2 text-[11px] text-white/80 shadow backdrop-blur-md">
        Phím tắt: <b>N</b> = New, <b>T</b> = Today, <b>/</b> = Search, <b>←/→</b> = Điều hướng • Kéo thả sự kiện để đổi ngày/giờ • Nhắc lịch trong 15 phút trước khi bắt đầu
      </div>

      {/* Decorative gradient orbs */}
      <div className="pointer-events-none absolute -top-32 -left-32 h-64 w-64 rounded-full bg-fuchsia-500/30 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 -right-24 h-64 w-64 rounded-full bg-violet-500/30 blur-3xl" />
    </div>
  );
}
