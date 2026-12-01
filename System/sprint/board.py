#!/usr/bin/env python3
"""board.py: lớp script của flow sprint (không gọi model, không tốn token).

Orchestrator, Worker, Reviewer và hook đều đi qua file này để đọc/ghi task board,
nên trạng thái luôn nằm trong .sprint/task_board.json chứ không nằm trong trí nhớ của agent.

Orchestrator : load, tick, retry, close, unblock, brief-revise, ack, log, confirm-add, report, status
Worker       : show, submit
Reviewer     : show, brief-version, review
Tùy chọn     : usage (nhập tay số token nếu bạn muốn đo ngân sách theo token)

Bản cho OpenAI Codex: không có hook cộng token tự động, nên ngân sách mặc định đo bằng số lần giao
(worker + reviewer) và thời gian; token chỉ tính khi bạn nhập bằng `usage`.
"""
import argparse, copy, json, os, re, shutil, sys, time
from datetime import datetime, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import board_status as bs  # noqa: E402

ROOT = bs.ROOT
TERMINAL = {"dat", "chua_dat", "bi_chan"}
TIERS = ["nho_nhanh", "trung_binh", "manh"]
AGENT = {"nho_nhanh": "worker_nho", "trung_binh": "worker_trung", "manh": "worker_manh"}
PRIO = {"cot_loi": 0, "quan_trong": 1, "phu": 2}
DEFAULT_CFG = {
    "tran_chi_phi": None, "tran_token": None, "tran_so_lan_giao": 40, "tran_thoi_gian_phut": 180,
    "max_retries": 2, "max_brief_revisions": 2, "max_song_song": 4,
    "muc_uu_tien_mac_dinh": "can_bang", "nguong_tiet_kiem": 0.8, "nguong_dung": 1.0,
    "tier_model": {"nho_nhanh": "gpt-6-luna", "trung_binh": "gpt-6.1-sol", "manh": "gpt-6.1-sol"},
    "reviewer_model": "gpt-6.1-sol",
    "don_gia_trieu_token": {"gpt-6-luna": {"in": None, "out": None}, "gpt-6.1-sol": {"in": None, "out": None}},
    "viec_can_xac_nhan": ["chi tiền", "gửi thư hoặc tin nhắn ra ngoài", "xóa dữ liệu",
                          "đẩy code lên remote", "mọi hành động tác động ra ngoài"],
}


# ---------------------------------------------------------------- tiện ích
def P(*a):
    return os.path.join(ROOT, *a)


def now():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def die(msg, code=1):
    print(msg, file=sys.stderr)
    sys.exit(code)


def jload(path, default=None):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except FileNotFoundError:
        if default is not None:
            return default
        die(f"Không thấy {path}")
    except json.JSONDecodeError as e:
        die(f"{path} không phải JSON hợp lệ: {e}")


def jsave(path, obj):
    os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, indent=2)
    os.replace(tmp, path)


class Lock:
    """Khóa file đơn giản, dùng được trên Windows, macOS, Linux (nhiều subagent ghi board cùng lúc)."""
    def __enter__(self):
        os.makedirs(ROOT, exist_ok=True)
        self.path = P(".lock")
        end = time.time() + 20
        while True:
            try:
                self.fd = os.open(self.path, os.O_CREAT | os.O_EXCL | os.O_WRONLY)
                return self
            except FileExistsError:
                try:
                    if time.time() - os.path.getmtime(self.path) > 30:
                        os.remove(self.path)
                        continue
                except OSError:
                    pass
                if time.time() > end:
                    die("Board đang bị khóa quá lâu. Xóa .sprint/.lock nếu không có lệnh nào đang chạy.")
                time.sleep(0.05)

    def __exit__(self, *exc):
        os.close(self.fd)
        try:
            os.remove(self.path)
        except OSError:
            pass


def safe_copy(src, dst):
    """Copy, bỏ qua khi nguồn và đích là cùng một file."""
    os.makedirs(os.path.dirname(dst) or ".", exist_ok=True)
    try:
        if os.path.exists(dst) and os.path.samefile(src, dst):
            return
    except OSError:
        pass
    shutil.copy(src, dst)


def cfg():
    c = copy.deepcopy(DEFAULT_CFG)
    user = jload(P("config.json"), default={})
    for k, v in user.items():
        if isinstance(v, dict) and isinstance(c.get(k), dict):
            c[k].update(v)
        else:
            c[k] = v
    return c


def load_board():
    return jload(P("task_board.json"))


def save_board(b):
    b["cap_nhat"] = now()
    jsave(P("task_board.json"), b)
    try:
        bs.write(b, bs.stats(b))
    except Exception as e:  # render không được làm hỏng board
        print(f"(cảnh báo: không ghi được board.html: {e})", file=sys.stderr)


def T(b, i):
    for t in b["tasks"]:
        if t["task_id"] == i:
            return t
    die(f"Không có task {i}")


def deps(t):
    return [str(d) for d in (t.get("depends_on") or [])]


def children(b, i):
    return [t for t in b["tasks"] if i in deps(t)]


def descendants(b, i):
    seen, stack = [], [i]
    while stack:
        cur = stack.pop()
        for c in children(b, cur):
            if c["task_id"] not in seen:
                seen.append(c["task_id"])
                stack.append(c["task_id"])
    return seen


def vnum(v):
    m = re.search(r"(\d+)", str(v or ""))
    return int(m.group(1)) if m else 0


def log(b, loai, noi_dung, task=None, cho_orchestrator=False):
    b.setdefault("nhat_ky", []).append({
        "id": len(b.get("nhat_ky", [])) + 1, "luc": now(), "loai": loai, "task": task,
        "noi_dung": noi_dung, "cho_orchestrator": cho_orchestrator, "acked": not cho_orchestrator})


def eff_retries(b, t):
    m = int(t.get("max_retries") if t.get("max_retries") is not None else b["budget"]["max_retries"])
    ov = b.get("max_retries_override")
    return min(m, ov) if ov is not None else m


def save_card(t_id, mutate):
    path = P("cards", t_id + ".json")
    c = jload(path, default={})
    if c:
        mutate(c)
        jsave(path, c)


# ---------------------------------------------------------------- ngân sách
def usage_ratio(b):
    bud = b["budget"]
    tasks = b["tasks"]
    cost = sum(float(t.get("chi_phi_thuc_te") or 0) for t in tasks)
    tok = sum(int(t.get("tokens_in") or 0) + int(t.get("tokens_out") or 0) for t in tasks)
    r = 0.0
    if bud.get("tran_chi_phi") and cost > 0:
        r = cost / float(bud["tran_chi_phi"])
    elif bud.get("tran_token"):
        r = tok / float(bud["tran_token"])
    if bud.get("tran_so_lan_giao"):
        r = max(r, int(b.get("so_lan_giao") or 0) / float(bud["tran_so_lan_giao"]))
    if bud.get("tran_thoi_gian_phut"):
        try:
            mins = (datetime.now(timezone.utc) - datetime.fromisoformat(b["tao_luc"])).total_seconds() / 60
            r = max(r, mins / float(bud["tran_thoi_gian_phut"]))
        except (KeyError, ValueError):
            pass
    return r


def block_dependents(b, tid, why):
    for d in descendants(b, tid):
        t = T(b, d)
        if t["trang_thai"] in ("cho", "can_lam_lai"):
            t["trang_thai"] = "bi_chan"
            t["ghi_chu"] = why
            log(b, "bi_chan", f"{d} bị chặn: {why}", d, cho_orchestrator=True)


def check_budget(b):
    r = usage_ratio(b)
    bud = b["budget"]
    mode = "dung" if r >= bud["nguong_dung"] else "tiet_kiem" if r >= bud["nguong_tiet_kiem"] else "normal"
    cur = b.get("che_do", "normal")
    order = {"normal": 0, "tiet_kiem": 1, "dung": 2}
    if order[mode] > order[cur]:
        b["che_do"] = mode
        if mode == "tiet_kiem":
            cut, down = [], []
            b["max_retries_override"] = 1
            for t in b["tasks"]:
                if t["trang_thai"] in ("cho", "can_lam_lai"):
                    if t.get("muc_do_uu_tien") == "phu":
                        t["trang_thai"], t["ghi_chu"] = "chua_dat", "cắt vì chạm ngưỡng tiết kiệm"
                        cut.append(t["task_id"])
                    elif t.get("muc_do_uu_tien") != "cot_loi" and TIERS.index(t["model_tier"]) > 0:
                        t["model_tier"] = TIERS[TIERS.index(t["model_tier"]) - 1]
                        save_card(t["task_id"], lambda c, tier=t["model_tier"]: c.update(model_tier=tier))
                        down.append(t["task_id"])
            for c in cut:
                block_dependents(b, c, f"phụ thuộc {c} đã bị cắt vì ngân sách")
            log(b, "cat_ngan_sach", f"Chạm {r:.0%} ngân sách: chế độ tiết kiệm. Giảm max_retries xuống 1; "
                f"hạ tier {down or 'không task nào'}; cắt task phụ {cut or 'không task nào'}. "
                "Việc gộp task (nếu cần) do Orchestrator quyết định.", cho_orchestrator=True)
        else:
            left = []
            for t in b["tasks"]:
                if t["trang_thai"] in ("cho", "can_lam_lai"):
                    t["trang_thai"], t["ghi_chu"] = "chua_dat", "chưa làm: hết ngân sách"
                    left.append(t["task_id"])
            for c in left:
                block_dependents(b, c, f"phụ thuộc {c} chưa làm vì hết ngân sách")
            log(b, "chua_lam", f"Chạm {r:.0%} ngân sách: không bắt đầu task mới. Chưa làm: {left or 'không có'}.",
                cho_orchestrator=True)
    return b.get("che_do", "normal")


def add_usage(b, tid, tin, tout, agent_type=None, model=None):
    t = T(b, tid)
    t["tokens_in"] = int(t.get("tokens_in") or 0) + int(tin)
    t["tokens_out"] = int(t.get("tokens_out") or 0) + int(tout)
    c = b["budget"]
    if model is None:
        model = c["reviewer_model"] if agent_type == "reviewer" else None
        for tier, ag in AGENT.items():
            if ag == agent_type:
                model = c["tier_model"][tier]
    price = (c.get("don_gia_trieu_token") or {}).get(model or "", {})
    if price.get("in") is not None and price.get("out") is not None:
        t["chi_phi_thuc_te"] = round(float(t.get("chi_phi_thuc_te") or 0)
                                     + tin / 1e6 * price["in"] + tout / 1e6 * price["out"], 4)
    check_budget(b)


# ---------------------------------------------------------------- lan truyền
def mark_rework(b, ids, why):
    done = []
    for i in ids:
        t = T(b, i)
        if t["trang_thai"] in ("dat", "dang_chay", "cho_review", "fail"):
            t["trang_thai"] = "can_lam_lai"
            t["ghi_chu"] = why
            t["review_claimed"] = False
            done.append(i)
    return done


def propagate_output(b, tid, changed):
    changed = {x for x in (changed or "").split(",") if x}
    hit = []
    for d in children(b, tid):
        if d["trang_thai"] in ("dat", "dang_chay", "cho_review", "fail"):
            used = (d.get("inputs_used") or {}).get(tid)
            if not changed or not used or set(used) & changed:
                hit.append(d["task_id"])
    allids = []
    for i in hit:
        for x in [i] + descendants(b, i):
            if x not in allids:
                allids.append(x)
    marked = mark_rework(b, allids, f"upstream {tid} đổi output ({','.join(sorted(changed)) or 'không rõ trường'})")
    if marked:
        log(b, "lan_truyen", f"{tid} có output mới, làm lại: {marked}")
    return marked


# ---------------------------------------------------------------- lệnh
def cmd_init(a):
    for d in ("cards", "outputs", "logs", "brief", "drafts"):
        os.makedirs(P(d), exist_ok=True)
    if not os.path.exists(P("config.json")):
        jsave(P("config.json"), DEFAULT_CFG)
        print(f"Đã tạo {P('config.json')}. Sửa trần chi phí, trần thời gian và danh sách việc cần xác nhận ở đó.")
    else:
        print("Đã có config.json, giữ nguyên.")


def validate_plan(plan, brief):
    err = []
    tasks = plan.get("tasks") or []
    ids = [t.get("task_id") for t in tasks]
    if not tasks:
        err.append("plan.json không có task nào")
    if len(set(ids)) != len(ids):
        err.append("task_id bị trùng")
    ht = {x.get("id") for x in (brief.get("hop_dong") or {}).get("tieu_chi_hoan_thanh", [])}
    fields = set((brief.get("dien_giai") or {}).keys()) | set((brief.get("hop_dong") or {}).keys())
    for t in tasks:
        i = t.get("task_id")
        for k in ("ten", "model_tier", "output_format", "acceptance_criteria", "muc_do_uu_tien", "phuc_vu"):
            if not t.get(k):
                err.append(f"{i}: thiếu {k}")
        if t.get("model_tier") not in TIERS:
            err.append(f"{i}: model_tier phải là một trong {TIERS}")
        if t.get("muc_do_uu_tien") not in PRIO:
            err.append(f"{i}: muc_do_uu_tien phải là cot_loi, quan_trong hoặc phu")
        for p in t.get("phuc_vu") or []:
            if ht and p not in ht:
                err.append(f"{i}: phuc_vu {p} không có trong hop_dong.tieu_chi_hoan_thanh (task thừa thì bỏ)")
        for d in t.get("depends_on") or []:
            if d not in ids:
                err.append(f"{i}: depends_on {d} không tồn tại")
        for f in t.get("brief_fields_used") or []:
            if f not in fields:
                err.append(f"{i}: brief_fields_used {f} không có trong Brief")
        for c in t.get("acceptance_criteria") or []:
            if not c.get("id") or "blocking" not in c:
                err.append(f"{i}: mỗi tiêu chí cần id và blocking")
    # vòng phụ thuộc
    state = {}

    def visit(n, path):
        if state.get(n) == 1:
            err.append("Vòng phụ thuộc: " + " -> ".join(path + [n]))
            return
        if state.get(n) == 2:
            return
        state[n] = 1
        for d in next((t.get("depends_on") or [] for t in tasks if t.get("task_id") == n), []):
            visit(d, path + [n])
        state[n] = 2
    for i in ids:
        visit(i, [])
    return err


def cmd_load(a):
    with Lock():
        plan = jload(P("plan.json"))
        brief = jload(P("brief", "brief_v1.json"))
        for k in ("hop_dong", "dien_giai"):
            if not isinstance(brief.get(k), dict) or not brief[k]:
                die(f"brief_v1.json cần có phần {k} (object, không rỗng)")
        err = validate_plan(plan, brief)
        if err:
            die("plan.json chưa hợp lệ:\n- " + "\n- ".join(err))
        c = cfg()
        safe_copy(P("brief", "brief_v1.json"), P("brief", "current.json"))
        b = {"sprint_id": plan.get("sprint_id", "S-001"), "tao_luc": now(), "brief_version": "v1",
             "brief_revisions": 0, "max_brief_revisions": c["max_brief_revisions"], "che_do": "normal", "so_lan_giao": 0,
             "budget": {k: c[k] for k in ("tran_chi_phi", "tran_token", "tran_so_lan_giao", "tran_thoi_gian_phut", "max_retries",
                                          "max_song_song", "nguong_tiet_kiem", "nguong_dung", "tier_model",
                                          "reviewer_model", "don_gia_trieu_token")},
             "tasks": [], "nhat_ky": [], "cho_xac_nhan": []}
        # wave: lấy theo plan, thiếu thì tính theo độ sâu
        byid = {t["task_id"]: t for t in plan["tasks"]}
        memo = {}

        def depth(i):
            if i not in memo:
                memo[i] = 1 + max((depth(d) for d in byid[i].get("depends_on") or []), default=0)
            return memo[i]
        for t in plan["tasks"]:
            card = dict(t)
            card["wave"] = int(t.get("wave") or depth(t["task_id"]))
            card["brief_version"] = "v1"
            card["max_retries"] = t.get("max_retries", c["max_retries"])
            jsave(P("cards", t["task_id"] + ".json"), card)
            b["tasks"].append({
                "task_id": t["task_id"], "ten": t["ten"], "wave": card["wave"],
                "muc_do_uu_tien": t["muc_do_uu_tien"], "depends_on": t.get("depends_on") or [],
                "inputs_used": t.get("inputs_used") or {}, "brief_fields_used": t.get("brief_fields_used") or [],
                "worker": t.get("chuyen_mon") or AGENT[t["model_tier"]], "model_tier": t["model_tier"],
                "max_retries": card["max_retries"], "trang_thai": "cho", "retry_count": 0,
                "output_version": None, "brief_version": "v1", "output_ref": None, "ghi_chu": "",
                "tokens_in": 0, "tokens_out": 0, "chi_phi_thuc_te": 0, "started_at": None})
        log(b, "brief", "Brief v1 và kế hoạch đã nạp")
        save_board(b)
        print(f"Đã nạp {len(b['tasks'])} task. " + bs.band(b, bs.stats(b)))


def cmd_tick(a):
    with Lock():
        b = load_board()
        mode = check_budget(b)
        out = {"che_do": mode, "giao_worker": [], "giao_reviewer": [], "can_quyet_dinh": []}
        for t in b["tasks"]:
            if t["trang_thai"] == "cho_review" and not t.get("review_claimed"):
                t["review_claimed"] = True
                b["so_lan_giao"] = int(b.get("so_lan_giao") or 0) + 1
                out["giao_reviewer"].append({"task_id": t["task_id"], "agent": "reviewer"})
        running = sum(1 for t in b["tasks"] if t["trang_thai"] == "dang_chay")
        if mode != "dung":
            ready = [t for t in b["tasks"] if t["trang_thai"] in ("cho", "can_lam_lai")
                     and all(T(b, d)["trang_thai"] == "dat" for d in deps(t))]
            ready.sort(key=lambda t: (PRIO[t["muc_do_uu_tien"]], t["wave"], t["task_id"]))
            for t in ready[:max(0, int(b["budget"]["max_song_song"]) - running)]:
                t["trang_thai"], t["started_at"], t["brief_version"] = "dang_chay", now(), b["brief_version"]
                save_card(t["task_id"], lambda c, v=b["brief_version"]: c.update(brief_version=v))
                b["so_lan_giao"] = int(b.get("so_lan_giao") or 0) + 1
                out["giao_worker"].append({"task_id": t["task_id"], "agent": AGENT[t["model_tier"]]})
        for t in b["tasks"]:
            if t["trang_thai"] == "fail":
                out["can_quyet_dinh"].append({"task_id": t["task_id"], "loai": "fail",
                                              "muc_do": t.get("muc_do_fail"), "chi_tiet": t.get("fail_detail"),
                                              "ghi_chu": t.get("ghi_chu")})
        for e in b.get("nhat_ky", []):
            if e.get("cho_orchestrator") and not e.get("acked"):
                out["can_quyet_dinh"].append({"loai": e["loai"], "nhat_ky_id": e["id"], "task": e.get("task"),
                                              "noi_dung": e["noi_dung"]})
        st = [t["trang_thai"] for t in b["tasks"]]
        busy = any(s in ("dang_chay", "cho_review") for s in st) or out["giao_worker"] or out["giao_reviewer"]
        if out["can_quyet_dinh"]:
            out["hanh_dong"] = "QUYET_DINH"
            out["huong_dan"] = "Xử lý các mục can_quyet_dinh theo hướng mặc định (mục 7 và 9), rồi chạy tick lại."
        elif out["giao_worker"] or out["giao_reviewer"]:
            out["hanh_dong"] = "GIAO"
            out["huong_dan"] = "Chỉ thực hiện, không cần suy luận thêm: giao song song, chờ xong rồi chạy tick."
        elif busy:
            out["hanh_dong"] = "CHO"
            out["huong_dan"] = "Còn task đang chạy. Chờ thông báo hoàn thành rồi chạy tick."
        elif all(s in TERMINAL for s in st):
            out["hanh_dong"] = "XONG"
            out["huong_dan"] = "Duyệt tổng, chạy report, trả kết quả cuối."
        else:
            out["hanh_dong"] = "KET"
            out["huong_dan"] = ("Có task chưa chạy được mà không có gì đang chạy (xem board). "
                                "Kiểm tra phụ thuộc, dùng unblock hoặc close có lý do.")
        save_board(b)
        print(json.dumps(out, ensure_ascii=False, indent=1))


def cmd_show(a):
    b = load_board()
    t = T(b, a.task_id)
    card = jload(P("cards", a.task_id + ".json"), default={})
    out = {"card": card, "trang_thai": t["trang_thai"], "output_version": t["output_version"],
           "output_ref": t["output_ref"], "retry_count": t["retry_count"], "ghi_chu": t["ghi_chu"],
           "fail_detail": t.get("fail_detail"), "brief_hien_hanh": b["brief_version"],
           "brief_file": P("brief", "current.json")}
    print(json.dumps(out, ensure_ascii=False, indent=1))


def cmd_brief_version(a):
    print(load_board()["brief_version"])


def cmd_submit(a):
    with Lock():
        b = load_board()
        t = T(b, a.task_id)
        if t["trang_thai"] != "dang_chay":
            die(f"LOI: {a.task_id} đang ở trạng thái '{t['trang_thai']}', không phải đang chạy. Có thể Brief hoặc upstream "
                "đã đổi và task bị đánh dấu làm lại. Bỏ output này, không nộp.")
        if t["brief_version"] != b["brief_version"]:
            die("LOI: Brief đã lên phiên bản mới. Bỏ output này, không nộp.")
        if not os.path.exists(a.file):
            die(f"Không thấy file output {a.file}")
        n = vnum(t["output_version"]) + 1
        ext = os.path.splitext(a.file)[1] or ".md"
        dest = P("outputs", a.task_id, f"v{n}{ext}")
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        if os.path.abspath(a.file) != os.path.abspath(dest):
            safe_copy(a.file, dest)
        t.update(output_version=f"v{n}", output_ref=dest, trang_thai="cho_review", review_claimed=False)
        if n > 1:
            propagate_output(b, a.task_id, a.changed_fields)
        save_board(b)
        print(f"OK: {a.task_id} v{n} đã nộp, chờ review.")


def cmd_review(a):
    with Lock():
        b = load_board()
        t = T(b, a.task_id)
        if a.brief_version != b["brief_version"]:
            die(f"tu_choi_brief_cu: bạn đang chấm theo Brief {a.brief_version}, Brief hiện hành là {b['brief_version']}. "
                "Không chấm.")
        if t["trang_thai"] != "cho_review":
            die(f"LOI: {a.task_id} không ở trạng thái chờ review (hiện là '{t['trang_thai']}'). Không chấm.")
        card = jload(P("cards", a.task_id + ".json"), default={})
        v = t["output_version"]
        os.makedirs(P("logs", a.task_id), exist_ok=True)
        t["review_claimed"] = False
        if a.ket_luan == "pass":
            ev = jload(a.evidence) if a.evidence else die("pass cần --evidence (file JSON bằng chứng chấm)")
            got = {c.get("id"): c.get("ket_luan") for c in ev.get("criteria", [])}
            for c in card.get("acceptance_criteria", []):
                if c["id"] not in got:
                    die(f"Evidence thiếu tiêu chí {c['id']}. Chấm đủ mọi tiêu chí rồi gọi lại.")
                if c.get("blocking") and got[c["id"]] != "dat":
                    die(f"Tiêu chí blocking {c['id']} là '{got[c['id']]}', không thể pass. Dùng fail.")
            safe_copy(a.evidence, P("logs", a.task_id, f"pass_{v}.json"))
            t["trang_thai"], t["ghi_chu"] = "dat", ""
            save_board(b)
            print(f"OK: {a.task_id} {v} đạt.")
            return
        if not a.detail:
            die("fail cần --detail (file JSON: tieu_chi_fail, goi_y_sua, muc_do)")
        if a.muc_do not in ("sua_nhe", "lam_lai", "brief_sai"):
            die("--muc-do phải là sua_nhe, lam_lai hoặc brief_sai")
        d = jload(a.detail)
        k = len([x for x in os.listdir(P("logs", a.task_id)) if x.startswith(f"fail_{v}")]) + 1
        dest = P("logs", a.task_id, f"fail_{v}_{k}.json")
        safe_copy(a.detail, dest)
        failed = {x.get("id") for x in d.get("tieu_chi_fail", []) if isinstance(x, dict)}
        prev = set(t.get("tieu_chi_fail_truoc") or [])
        t.update(trang_thai="fail", muc_do_fail=a.muc_do, fail_detail=dest, tieu_chi_fail_truoc=sorted(failed),
                 ghi_chu=f"fail {','.join(sorted(failed))} (mức {a.muc_do})")
        if failed & prev:
            t["ghi_chu"] += f". Cùng tiêu chí {','.join(sorted(failed & prev))} fail 2 lần liên tiếp: nghi lỗi ở Brief hoặc task card"
        save_board(b)
        print(f"OK: {a.task_id} {v} fail, chuyển Orchestrator quyết định.")


def cmd_retry(a):
    with Lock():
        b = load_board()
        t = T(b, a.task_id)
        if t["trang_thai"] != "fail":
            die(f"{a.task_id} đang '{t['trang_thai']}', chỉ giao lại (retry) task fail. Task 'cần làm lại' do upstream "
                "hoặc Brief đổi sẽ tự được giao ở lần tick tiếp theo.")
        if a.tier:
            if a.tier not in TIERS:
                die(f"--tier phải là một trong {TIERS}")
            t["model_tier"] = a.tier
            save_card(a.task_id, lambda c: c.update(model_tier=a.tier))
        if a.note:
            save_card(a.task_id, lambda c: c.setdefault("ghi_chu_giao_lai", []).append(a.note))
        t["retry_count"] = int(t["retry_count"]) + 1
        if t["retry_count"] > eff_retries(b, t):
            t["trang_thai"] = "chua_dat"
            t["ghi_chu"] = f"hết lần thử ({eff_retries(b, t)}); giữ output tốt nhất {t['output_version']}. {t['ghi_chu']}"
            log(b, "chua_dat", f"{a.task_id} hết số lần thử. Còn lỗi: {t['ghi_chu']}", a.task_id)
            block_dependents(b, a.task_id, f"phụ thuộc {a.task_id} chưa đạt (đã đóng)")
            save_board(b)
            print(f"{a.task_id} hết lần thử: đã đóng ở 'chưa đạt', task phía sau bị chặn.")
            return
        t["trang_thai"], t["review_claimed"] = "cho", False
        log(b, "giao_lai", f"{a.task_id} giao lại lần {t['retry_count']}" + (f", tier {a.tier}" if a.tier else ""), a.task_id)
        save_board(b)
        print(f"OK: {a.task_id} sẽ được giao lại (lần {t['retry_count']}).")


def cmd_close(a):
    with Lock():
        b = load_board()
        t = T(b, a.task_id)
        t["trang_thai"], t["ghi_chu"] = "chua_dat", a.reason
        log(b, "chua_dat", f"{a.task_id} đóng thủ công: {a.reason}", a.task_id)
        block_dependents(b, a.task_id, f"phụ thuộc {a.task_id} chưa đạt (đã đóng)")
        save_board(b)
        print("OK")


def cmd_unblock(a):
    with Lock():
        b = load_board()
        t = T(b, a.task_id)
        if t["trang_thai"] != "bi_chan":
            die(f"{a.task_id} không bị chặn.")
        t["trang_thai"], t["ghi_chu"] = "cho", ""
        log(b, "mo_chan", f"{a.task_id} được mở chặn: {a.reason}", a.task_id)
        save_board(b)
        print("OK")


def cmd_brief_revise(a):
    with Lock():
        b = load_board()
        old = jload(P("brief", "current.json"))
        new = jload(a.file)
        if new.get("hop_dong") != old.get("hop_dong"):
            die("KHONG_DUOC: file mới đổi phần hop_dong. Hợp đồng đóng băng trong sprint. Giữ nguyên hop_dong, "
                "chọn cách hiểu bảo thủ trong dien_giai, ghi `board.py log hop_dong ...`.")
        if b["brief_revisions"] >= b["max_brief_revisions"]:
            die(f"HET_LUOT: đã sửa Brief {b['brief_revisions']}/{b['max_brief_revisions']} lần. Xử lý như lỗi trong phần "
                "Hợp đồng: chọn cách hiểu bảo thủ, giảm phạm vi, ghi `board.py log hop_dong ...`.")
        od, nd = old.get("dien_giai", {}), new.get("dien_giai", {})
        changed = sorted(k for k in set(od) | set(nd) if od.get(k) != nd.get(k))
        if a.changed:
            changed = sorted(set(changed) | {x for x in a.changed.split(",") if x})
        if not changed:
            die("Không có trường dien_giai nào thay đổi, không cần sửa Brief.")
        ver = f"v{vnum(b['brief_version']) + 1}"
        safe_copy(a.file, P("brief", f"brief_{ver}.json"))
        safe_copy(a.file, P("brief", "current.json"))
        b["brief_version"], b["brief_revisions"] = ver, b["brief_revisions"] + 1
        hit = [t["task_id"] for t in b["tasks"] if set(t.get("brief_fields_used") or []) & set(changed)
               and t["trang_thai"] in ("dat", "dang_chay", "cho_review", "fail")]
        allids = []
        for i in hit:
            for x in [i] + descendants(b, i):
                if x not in allids:
                    allids.append(x)
        marked = mark_rework(b, allids, f"Brief {ver} đổi {','.join(changed)}")
        for t in b["tasks"]:
            if t["task_id"] not in marked:
                t["brief_version"] = ver
                save_card(t["task_id"], lambda c: c.update(brief_version=ver))
        log(b, "brief_sua", f"Brief {ver} (lần sửa {b['brief_revisions']}/{b['max_brief_revisions']}). Lý do: {a.reason}. "
            f"Trường đổi: {changed}. Làm lại: {marked or 'không task nào'}.")
        save_board(b)
        print(f"OK: Brief {ver}. Trường đổi: {changed}. Làm lại: {marked}. Giữ nguyên: "
              f"{[t['task_id'] for t in b['tasks'] if t['task_id'] not in marked]}")


def cmd_ack(a):
    with Lock():
        b = load_board()
        for e in b.get("nhat_ky", []):
            if str(e["id"]) in a.ids.split(","):
                e["acked"] = True
        save_board(b)
        print("OK")


def cmd_log(a):
    with Lock():
        b = load_board()
        log(b, a.loai, a.noi_dung, a.task)
        save_board(b)
        print("OK")


def cmd_confirm_add(a):
    with Lock():
        b = load_board()
        b.setdefault("cho_xac_nhan", []).append({"mo_ta": a.mo_ta, "luc": now(), "task": a.task})
        log(b, "cho_xac_nhan", a.mo_ta, a.task)
        save_board(b)
        print("OK: đã ghi vào danh sách chờ bạn xác nhận.")


def cmd_usage(a):
    with Lock():
        b = load_board()
        T(b, a.task_id)
        add_usage(b, a.task_id, a.tin, a.tout, model=a.model)
        save_board(b)
        print("OK")


def cmd_status(a):
    b = load_board()
    s = bs.stats(b)
    print(bs.band(b, s))
    print()
    print(bs.table_text(s))


def cmd_report(a):
    b = load_board()
    s = bs.stats(b)
    by = lambda *ks: [e for e in b.get("nhat_ky", []) if e["loai"] in ks]
    out = [f"# Báo cáo sprint {b['sprint_id']}", "", bs.band(b, s), "", "## Quyết định tự động", ""]
    sec = [("Brief đã sửa và lý do", ("brief_sua",)),
           ("Điểm mâu thuẫn trong Hợp đồng và cách hiểu đã chọn", ("hop_dong",)),
           ("Task và tiêu chí chưa đạt", ("chua_dat",)),
           ("Việc đã cắt vì ngân sách", ("cat_ngan_sach",)),
           ("Phần chưa làm", ("chua_lam",)),
           ("Task bị chặn", ("bi_chan",)),
           ("Giao lại và làm lại", ("giao_lai", "lan_truyen"))]
    for title, ks in sec:
        out += [f"### {title}"] + ([f"- {e['noi_dung']}" for e in by(*ks)] or ["- không có"]) + [""]
    out += ["### Danh sách chờ bạn xác nhận"] + ([f"- {c['mo_ta']}" for c in b.get("cho_xac_nhan", [])] or ["- không có"])
    out += ["", "## Task", "", "| ID | Task | Trạng thái | Thử lại | Ghi chú |", "|---|---|---|---|---|"]
    for t in b["tasks"]:
        out.append(f"| {t['task_id']} | {t['ten']} | {bs.LABEL[bs.key(t)]} | {t['retry_count']} | {t.get('ghi_chu', '')} |")
    text = "\n".join(out) + "\n"
    with open(P("REPORT.md"), "w", encoding="utf-8") as f:
        f.write(text)
    print(text)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sp = ap.add_subparsers(dest="cmd", required=True)

    def add(name, fn, *args, **kw):
        p = sp.add_parser(name, **kw)
        for spec, opts in args:
            p.add_argument(spec, **opts)
        p.set_defaults(fn=fn)
    add("init", cmd_init)
    add("load", cmd_load)
    add("tick", cmd_tick)
    add("status", cmd_status)
    add("report", cmd_report)
    add("brief-version", cmd_brief_version)
    add("show", cmd_show, ("task_id", {}))
    add("submit", cmd_submit, ("task_id", {}), ("--file", {"required": True}), ("--changed-fields", {"default": ""}))
    add("review", cmd_review, ("task_id", {}), ("ket_luan", {"choices": ["pass", "fail"]}),
        ("--brief-version", {"required": True}), ("--evidence", {}), ("--detail", {}), ("--muc-do", {}))
    add("retry", cmd_retry, ("task_id", {}), ("--tier", {}), ("--note", {}))
    add("close", cmd_close, ("task_id", {}), ("--reason", {"required": True}))
    add("unblock", cmd_unblock, ("task_id", {}), ("--reason", {"required": True}))
    add("brief-revise", cmd_brief_revise, ("--file", {"required": True}), ("--reason", {"required": True}),
        ("--changed", {"default": ""}))
    add("usage", cmd_usage, ("task_id", {}), ("--tin", {"type": int, "default": 0}),
        ("--tout", {"type": int, "default": 0}), ("--model", {}))
    add("ack", cmd_ack, ("ids", {}))
    add("log", cmd_log, ("loai", {}), ("noi_dung", {}), ("--task", {}))
    add("confirm-add", cmd_confirm_add, ("mo_ta", {}), ("--task", {}))
    a = ap.parse_args()
    a.fn(a)


if __name__ == "__main__":
    main()
