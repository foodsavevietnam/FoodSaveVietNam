#!/usr/bin/env python3
"""board_status.py: đọc .sprint/task_board.json rồi cho bạn thấy sprint đang ở đâu.

Không gọi model, không tốn token. Chỉ đọc file.

  python System/sprint/board_status.py            in band 1 dòng và bảng task ra terminal
  python System/sprint/board_status.py --write    ghi .sprint/board.html và .sprint/STATUS.md
  python System/sprint/board_status.py --watch    lặp mỗi 3 giây (Ctrl+C để dừng)

Script điều phối gọi `--write` sau mỗi lần cập nhật board, nên các file luôn mới.
"""
import argparse, html, json, os, sys, time
from datetime import datetime, timezone

ROOT = os.environ.get("SPRINT_DIR") or os.path.join(os.environ.get("CLAUDE_PROJECT_DIR", "."), ".sprint")
BOARD = os.path.join(ROOT, "task_board.json")

# Trạng thái trong đặc tả (mục 5) -> khóa chuẩn, nhãn hiển thị
STATES = [
    ("dang_chay", "đang chạy"), ("cho_review", "chờ review"), ("cho", "chờ"),
    ("dat", "đạt"), ("fail", "fail"), ("can_lam_lai", "cần làm lại"),
    ("chua_dat", "chưa đạt (đã đóng)"), ("bi_chan", "bị chặn"),
]
ALIASES = {
    "chờ": "cho", "cho": "cho", "đang chạy": "dang_chay", "dang_chay": "dang_chay",
    "chờ review": "cho_review", "cho_review": "cho_review", "đạt": "dat", "dat": "dat",
    "fail": "fail", "cần làm lại": "can_lam_lai", "can_lam_lai": "can_lam_lai",
    "chưa đạt (đã đóng)": "chua_dat", "chua_dat": "chua_dat",
    "bị chặn": "bi_chan", "bi_chan": "bi_chan",
}
LABEL = dict(STATES)
FLAG = {"fail", "chua_dat", "bi_chan", "can_lam_lai"}


def key(t):
    return ALIASES.get(str(t.get("trang_thai", "")).strip().lower(), "cho")


def load():
    with open(BOARD, encoding="utf-8") as f:
        return json.load(f)


def elapsed(t):
    s = t.get("started_at")
    if not s or key(t) not in ("dang_chay", "cho_review"):
        return ""
    try:
        d = datetime.now(timezone.utc) - datetime.fromisoformat(s.replace("Z", "+00:00"))
        m = int(d.total_seconds() // 60)
        return f"{m // 60}h{m % 60:02d}m" if m >= 60 else f"{m}m{int(d.total_seconds() % 60):02d}s"
    except ValueError:
        return ""


def stats(b):
    tasks = b.get("tasks", [])
    c = {k: 0 for k, _ in STATES}
    for t in tasks:
        c[key(t)] += 1
    cost = sum(float(t.get("chi_phi_thuc_te") or 0) for t in tasks)
    tin = sum(int(t.get("tokens_in") or 0) for t in tasks)
    tout = sum(int(t.get("tokens_out") or 0) for t in tasks)
    cap = float((b.get("budget") or {}).get("tran_chi_phi") or 0)
    return dict(tasks=tasks, c=c, n=len(tasks), cost=cost, tin=tin, tout=tout, cap=cap,
                waves=len({t.get("wave") for t in tasks}),
                retries=sum(int(t.get("retry_count") or 0) for t in tasks))


def money(b, s):
    bud = b.get("budget") or {}
    cap_usd, cap_tok = float(bud.get("tran_chi_phi") or 0), float(bud.get("tran_token") or 0)
    tok = s["tin"] + s["tout"]
    cap_give = int(bud.get("tran_so_lan_giao") or 0)
    if cap_give and not tok:
        used = int(b.get("so_lan_giao") or 0)
        return f"{used}/{cap_give} lần giao ({used / cap_give:.0%})"
    if cap_usd and s["cost"] > 0:
        return f"${s['cost']:.2f}/${cap_usd:.2f} ({s['cost'] / cap_usd:.0%})"
    if cap_tok:
        return f"{tok / 1000:.0f}k/{cap_tok / 1000:.0f}k token ({tok / cap_tok:.0%})"
    return f"{tok / 1000:.0f}k token"


def band(b, s):
    parts = [f"Sprint {b.get('sprint_id', '?')}", f"{s['n']} task / {s['waves']} wave",
             f"đạt {s['c']['dat']}/{s['n']}"]
    for k in ("dang_chay", "cho_review", "cho", "fail", "can_lam_lai", "chua_dat", "bi_chan"):
        if s["c"][k]:
            parts.append(f"{LABEL[k]} {s['c'][k]}")
    parts.append(money(b, s))
    parts.append(f"Brief {b.get('brief_version', 'v1')} ({b.get('brief_revisions', 0)}/{b.get('max_brief_revisions', 2)} lần sửa)")
    if b.get("che_do") == "tiet_kiem":
        parts.append("CHẾ ĐỘ TIẾT KIỆM")
    elif b.get("che_do") == "dung":
        parts.append("DỪNG: HẾT NGÂN SÁCH")
    return " · ".join(parts)


def table_text(s):
    rows = [("ID", "Task", "Wave", "Trạng thái", "Worker", "Tier", "Thử lại", "Thời gian")]
    for t in sorted(s["tasks"], key=lambda t: (t.get("wave", 0), str(t.get("task_id")))):
        rows.append((str(t.get("task_id")), str(t.get("ten", ""))[:34], str(t.get("wave", "")),
                     LABEL[key(t)], str(t.get("worker", "")), str(t.get("model_tier", "")),
                     str(t.get("retry_count", 0)), elapsed(t)))
    w = [max(len(r[i]) for r in rows) for i in range(len(rows[0]))]
    return "\n".join("  ".join(c.ljust(w[i]) for i, c in enumerate(r)) for r in rows)


def md(b, s):
    out = [f"# Sprint {b.get('sprint_id', '?')}", "", f"**{band(b, s)}**", "",
           f"Token vào {s['tin']:,} · ra {s['tout']:,} · lần giao lại {s['retries']}", ""]
    run = [t for t in s["tasks"] if key(t) in ("dang_chay", "cho_review")]
    out += ["## Đang chạy", ""] + ([f"- {t['task_id']} {t.get('ten', '')} ({LABEL[key(t)]}, {t.get('worker', '')}, {elapsed(t)})" for t in run] or ["- không có"])
    flags = [t for t in s["tasks"] if key(t) in FLAG]
    out += ["", "## Cần chú ý", ""] + ([f"- {t['task_id']} {t.get('ten', '')}: {LABEL[key(t)]}. {t.get('ghi_chu', '')}" for t in flags] or ["- không có"])
    out += ["", "## Tất cả task", "", "| ID | Task | Wave | Trạng thái | Worker | Tier | Thử lại |", "|---|---|---|---|---|---|---|"]
    for t in sorted(s["tasks"], key=lambda t: (t.get("wave", 0), str(t.get("task_id")))):
        out.append(f"| {t['task_id']} | {t.get('ten', '')} | {t.get('wave', '')} | {LABEL[key(t)]} | {t.get('worker', '')} | {t.get('model_tier', '')} | {t.get('retry_count', 0)} |")
    return "\n".join(out) + "\n"


CSS = """:root{--bg:#fff;--fg:#1d1d1f;--mut:#6b6b70;--card:#f5f5f7;--line:#e2e2e6;--dat:#2e9e5b;--run:#2f6fed;--wait:#9a9aa2;--fail:#d6453d;--warn:#d9902b}
@media(prefers-color-scheme:dark){:root{--bg:#161618;--fg:#f2f2f4;--mut:#9b9ba3;--card:#222226;--line:#34343a}}
body{margin:0;padding:20px;background:var(--bg);color:var(--fg);font:14px/1.5 system-ui,sans-serif}
h1{font-size:18px;margin:0 0 4px}.sub{color:var(--mut);margin-bottom:16px}
.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px;margin-bottom:16px}
.card{background:var(--card);border-radius:8px;padding:10px 12px}.card b{display:block;font-size:22px}.card span{color:var(--mut);font-size:12px}
.bar{display:flex;height:10px;border-radius:5px;overflow:hidden;background:var(--line);margin-bottom:18px}
h2{font-size:14px;margin:18px 0 6px}table{border-collapse:collapse;width:100%}
th,td{text-align:left;padding:6px 8px;border-bottom:1px solid var(--line)}th{color:var(--mut);font-weight:500;font-size:12px}
.tag{padding:1px 8px;border-radius:10px;font-size:12px;color:#fff}
.t-dat{background:var(--dat)}.t-dang_chay,.t-cho_review{background:var(--run)}.t-cho{background:var(--wait)}
.t-fail,.t-chua_dat,.t-bi_chan{background:var(--fail)}.t-can_lam_lai{background:var(--warn)}
.wrap{overflow-x:auto}
.g{max-width:none}.edge{fill:none;stroke-width:1.6}.edge.ok{stroke:var(--dat)}.edge.run{stroke:var(--run)}.edge.bad{stroke:var(--fail)}.edge.idle{stroke:var(--wait);opacity:.7}
.ah.ok{fill:var(--dat)}.ah.run{fill:var(--run)}.ah.bad{fill:var(--fail)}.ah.idle{fill:var(--wait)}
.flow{stroke-dasharray:7 5;animation:fl .8s linear infinite}@keyframes fl{to{stroke-dashoffset:-12}}
.wl{fill:var(--mut);font-size:12px}.nid{fill:var(--fg);font-size:12px;font-weight:600}.nm{fill:var(--mut);font-size:11px}
.io{fill:var(--card);stroke:var(--mut);stroke-width:1.4}.io.fin{stroke:var(--dat);fill:rgba(46,158,91,.14)}
.cyl{fill:var(--card);stroke:var(--wait);stroke-width:1.6}.lip{fill:none;stroke:var(--wait);stroke-width:1.6}
.s-dat .cyl{fill:rgba(46,158,91,.16);stroke:var(--dat)}.s-dat .lip{stroke:var(--dat)}
.s-dang_chay .cyl,.s-cho_review .cyl{fill:rgba(47,111,237,.16);stroke:var(--run)}.s-dang_chay .lip,.s-cho_review .lip{stroke:var(--run)}
.s-dang_chay{animation:pl 1.4s ease-in-out infinite}@keyframes pl{50%{opacity:.65}}
.s-fail .cyl,.s-chua_dat .cyl,.s-bi_chan .cyl{fill:rgba(214,69,61,.16);stroke:var(--fail)}.s-fail .lip,.s-chua_dat .lip,.s-bi_chan .lip{stroke:var(--fail)}
.s-can_lam_lai .cyl{fill:rgba(217,144,43,.16);stroke:var(--warn)}.s-can_lam_lai .lip{stroke:var(--warn)}
.lg{display:flex;gap:8px;flex-wrap:wrap;margin-top:8px}
"""
COLOR = {"dat": "var(--dat)", "dang_chay": "var(--run)", "cho_review": "var(--run)", "cho": "var(--wait)",
         "fail": "var(--fail)", "chua_dat": "var(--fail)", "bi_chan": "var(--fail)", "can_lam_lai": "var(--warn)"}

# ---------- Sơ đồ task (Brief -> task theo wave -> Kết quả) ----------
NW, NH, RY, COLW, ROWH, TOP = 168, 66, 9, 236, 90, 46
EDGE = {"dat": "ok", "dang_chay": "run", "cho_review": "run", "fail": "bad", "chua_dat": "bad", "bi_chan": "bad"}


def layers(tasks):
    """wave của task; thiếu thì tính theo độ sâu phụ thuộc."""
    by = {str(t["task_id"]): t for t in tasks}
    memo = {}
    def depth(i, seen=()):
        if i in memo: return memo[i]
        deps = [d for d in map(str, by[i].get("depends_on") or []) if d in by and d not in seen]
        memo[i] = 1 + max((depth(d, seen + (i,)) for d in deps), default=0)
        return memo[i]
    return {i: int(by[i].get("wave") or depth(i)) for i in by}


def cut(text, n):
    return text if len(text) <= n else text[: n - 1] + "…"


def graph(b, s):
    e = html.escape
    tasks = s["tasks"]
    if not tasks:
        return ""
    wv = layers(tasks)
    waves = sorted(set(wv.values()))
    col = {w: i + 1 for i, w in enumerate(waves)}
    rows = {w: [t for t in tasks if wv[str(t["task_id"])] == w] for w in waves}
    nrow = max(len(r) for r in rows.values())
    H = TOP + nrow * ROWH + 20
    W = 24 + (len(waves) + 2) * COLW - (COLW - NW) + 24
    pos = {}
    for w in waves:
        r = rows[w]
        y0 = TOP + (nrow - len(r)) * ROWH / 2
        for k, t in enumerate(r):
            pos[str(t["task_id"])] = (24 + col[w] * COLW, y0 + k * ROWH)
    src = (24, TOP + (nrow - 1) * ROWH / 2)
    dst = (24 + (len(waves) + 1) * COLW, TOP + (nrow - 1) * ROWH / 2)
    st = {str(t["task_id"]): key(t) for t in tasks}
    kids = {i: [] for i in pos}
    for t in tasks:
        for d in map(str, t.get("depends_on") or []):
            if d in kids: kids[d].append(str(t["task_id"]))

    def curve(a, bb, cls, anim):
        x1, y1 = a[0] + NW, a[1] + NH / 2
        x2, y2 = bb[0], bb[1] + NH / 2
        m = (x1 + x2) / 2
        return (f'<path class="edge {cls}{" flow" if anim else ""}" d="M{x1:.0f},{y1:.0f} C{m:.0f},{y1:.0f} {m:.0f},{y2:.0f} {x2 - 2:.0f},{y2:.0f}" marker-end="url(#ar-{cls})"/>')

    edges = []
    for t in tasks:
        i = str(t["task_id"])
        deps = [d for d in map(str, t.get("depends_on") or []) if d in pos]
        for d in deps:
            edges.append(curve(pos[d], pos[i], EDGE.get(st[d], "idle"), st[i] == "dang_chay"))
        if not deps:
            edges.append(curve(src, pos[i], "ok", st[i] == "dang_chay"))
        if not kids[i]:
            edges.append(curve(pos[i], dst, EDGE.get(st[i], "idle"), False))
    out = []
    # Nhãn wave
    out.append(f'<text class="wl" x="{src[0] + NW / 2}" y="22" text-anchor="middle">Đầu vào</text>')
    for w in waves:
        out.append(f'<text class="wl" x="{24 + col[w] * COLW + NW / 2}" y="22" text-anchor="middle">Wave {w}</text>')
    out.append(f'<text class="wl" x="{dst[0] + NW / 2}" y="22" text-anchor="middle">Đầu ra</text>')
    # Nút nguồn và đích
    out.append(f'<g><rect class="io" x="{src[0]}" y="{src[1]}" width="{NW}" height="{NH}" rx="8"/>'
               f'<text class="nid" x="{src[0] + NW / 2}" y="{src[1] + 28}" text-anchor="middle">Brief {e(str(b.get("brief_version", "v1")))}</text>'
               f'<text class="nm" x="{src[0] + NW / 2}" y="{src[1] + 46}" text-anchor="middle">{s["n"]} task đã chia</text></g>')
    done = s["c"]["dat"] == s["n"]
    out.append(f'<g><rect class="io {"fin" if done else ""}" x="{dst[0]}" y="{dst[1]}" width="{NW}" height="{NH}" rx="8"/>'
               f'<text class="nid" x="{dst[0] + NW / 2}" y="{dst[1] + 28}" text-anchor="middle">Kết quả cuối</text>'
               f'<text class="nm" x="{dst[0] + NW / 2}" y="{dst[1] + 46}" text-anchor="middle">{"đã duyệt tổng" if done else f"{s["c"]["dat"]}/{s["n"]} task đạt"}</text></g>')
    # Nút task (hình trụ như sơ đồ chunk)
    for t in tasks:
        i = str(t["task_id"]); x, y = pos[i]; k = st[i]
        tip = (f'{i} {t.get("ten", "")}\nTrạng thái: {LABEL[k]}\nWorker: {t.get("worker", "")} ({t.get("model_tier", "")})\n'
               f'Thử lại: {t.get("retry_count", 0)}  Brief: {t.get("brief_version", "")}\n{elapsed(t)} {t.get("ghi_chu", "")}')
        d = (f"M{x},{y + RY} a{NW / 2},{RY} 0 0 1 {NW},0 v{NH - 2 * RY} a{NW / 2},{RY} 0 0 1 -{NW},0 z")
        lip = f"M{x},{y + RY} a{NW / 2},{RY} 0 0 0 {NW},0"
        sub = elapsed(t) or LABEL[k]
        out.append(f'<g class="node s-{k}"><title>{e(tip)}</title><path class="cyl" d="{d}"/><path class="lip" d="{lip}"/>'
                   f'<text class="nid" x="{x + NW / 2}" y="{y + 31}" text-anchor="middle">{e(i)} · {e(sub)}</text>'
                   f'<text class="nm" x="{x + NW / 2}" y="{y + 48}" text-anchor="middle">{e(cut(str(t.get("ten", "")), 24))}</text></g>')
    marks = "".join(f'<marker id="ar-{c}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" class="ah {c}"/></marker>' for c in ("ok", "run", "bad", "idle"))
    return (f'<h2>Sơ đồ task</h2><div class="wrap"><svg class="g" width="{W:.0f}" height="{H:.0f}" viewBox="0 0 {W:.0f} {H:.0f}" xmlns="http://www.w3.org/2000/svg">'
            f'<defs>{marks}</defs>{"".join(edges)}{"".join(out)}</svg></div>'
            '<div class="lg"><span class="tag t-cho">chờ</span><span class="tag t-dang_chay">đang chạy</span><span class="tag t-dat">đạt</span>'
            '<span class="tag t-can_lam_lai">cần làm lại</span><span class="tag t-fail">fail / bị chặn</span></div>')


def page(b, s, refresh=3):
    e = html.escape
    cards = [("Đã chia", s["n"]), ("Đạt", f"{s['c']['dat']}/{s['n']}"),
             ("Đang chạy", s["c"]["dang_chay"] + s["c"]["cho_review"]), ("Chờ", s["c"]["cho"]),
             ("Cần chú ý", sum(s["c"][k] for k in FLAG)),
             ("Ngân sách", money(b, s))]
    segs = "".join(f'<div style="width:{100 * s["c"][k] / max(s["n"], 1):.2f}%;background:{COLOR[k]}" title="{e(LABEL[k])}: {s["c"][k]}"></div>' for k, _ in STATES if s["c"][k])
    def rows(ts):
        return "".join(f'<tr><td>{e(str(t.get("task_id")))}</td><td>{e(str(t.get("ten", "")))}</td><td>{e(str(t.get("wave", "")))}</td>'
                       f'<td><span class="tag t-{key(t)}">{e(LABEL[key(t)])}</span></td><td>{e(str(t.get("worker", "")))}</td>'
                       f'<td>{e(str(t.get("model_tier", "")))}</td><td>{e(str(t.get("retry_count", 0)))}</td><td>{e(elapsed(t))}</td>'
                       f'<td>{e(str(t.get("ghi_chu", "")))}</td></tr>' for t in ts)
    head = "<tr><th>ID</th><th>Task</th><th>Wave</th><th>Trạng thái</th><th>Worker</th><th>Tier</th><th>Thử lại</th><th>Thời gian</th><th>Ghi chú</th></tr>"
    run = [t for t in s["tasks"] if key(t) in ("dang_chay", "cho_review")]
    flg = [t for t in s["tasks"] if key(t) in FLAG]
    allt = sorted(s["tasks"], key=lambda t: (t.get("wave", 0), str(t.get("task_id"))))
    sec = lambda title, ts: f"<h2>{title}</h2>" + (f'<div class="wrap"><table>{head}{rows(ts)}</table></div>' if ts else '<div class="sub">Không có</div>')
    return (f'<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta http-equiv="refresh" content="{refresh}">'
            f'<meta name="viewport" content="width=device-width,initial-scale=1"><title>Sprint {e(str(b.get("sprint_id", "")))}</title><style>{CSS}</style></head><body>'
            f'<h1>Sprint {e(str(b.get("sprint_id", "?")))}</h1><div class="sub">{e(band(b, s))}<br>Token vào {s["tin"]:,} · ra {s["tout"]:,} · cập nhật {datetime.now().strftime("%H:%M:%S")}</div>'
            f'<div class="cards">{"".join(f"<div class=card><b>{e(str(v))}</b><span>{k}</span></div>" for k, v in cards)}</div>'
            f'<div class="bar">{segs}</div>{graph(b, s)}{sec("Đang chạy", run)}{sec("Cần chú ý", flg)}{sec("Tất cả task", allt)}</body></html>')


def write(b, s):
    os.makedirs(ROOT, exist_ok=True)
    for name, text in (("board.html", page(b, s)), ("STATUS.md", md(b, s))):
        tmp = os.path.join(ROOT, name + ".tmp")
        with open(tmp, "w", encoding="utf-8") as f:
            f.write(text)
        os.replace(tmp, os.path.join(ROOT, name))


def once(do_write):
    b = load(); s = stats(b)
    print(band(b, s)); print(); print(table_text(s))
    if do_write:
        write(b, s)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--write", action="store_true"); ap.add_argument("--watch", action="store_true")
    a = ap.parse_args()
    if not os.path.exists(BOARD):
        sys.exit(f"Chưa có {BOARD}. Orchestrator tạo file này ở bước 2 của quy trình.")
    if not a.watch:
        return once(a.write)
    try:
        while True:
            os.system("cls" if os.name == "nt" else "clear")
            once(True); time.sleep(3)
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
