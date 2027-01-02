import sys, os, json, threading, subprocess, time, shutil
from pathlib import Path
from concurrent.futures import Future
from itertools import count
BASE = Path(__file__).resolve().parent
word_lock = threading.Lock()
def open_word():
    """Only the bundled template in the local Windows app, by explicit click."""
    if os.name!="nt": raise ValueError("MacではWord用テンプレートを保存して追加してください。")
    if not word_lock.acquire(blocking=False):
        raise ValueError("Wordの起動を待っています。")
    try:
        try:
            result = subprocess.run(
                [str(BASE / "word" / "OpenWord.exe")],
                cwd=BASE / "word",
                timeout=45,
                creationflags=subprocess.CREATE_NO_WINDOW,
            )
        except (OSError, subprocess.TimeoutExpired):
            raise ValueError("Wordの画面を確認してください。アプリ内の更新も使えます。") from None
        if result.returncode == 2:
            raise ValueError("Word連携フォルダに同梱のPaperRadar.dotmが必要です。")
        if result.returncode == 3:
            raise ValueError("デスクトップ版Wordが見つかりません。アプリで更新できます。")
        if result.returncode:
            raise ValueError("テンプレートを読み込めませんでした。アプリで更新できます。")
        return {"loaded": True}
    finally:
        word_lock.release()

root = Path(os.environ["LOCALAPPDATA"])
home = Path(os.environ.get("FOLIO_RADAR_HOME", root / "FolioRadar"))
os.environ["RADAR_HOME"] = str(home)
import papers, local_ai, illustration, discover, related
old = root / "ResearchDeskJP" / "papers.json"
if not papers.FILE.exists():
    if old.exists() and os.environ.get("FOLIO_IMPORT_LEGACY")=="1":
        papers.store(json.loads(old.read_text("utf-8")))
    else:
        papers.store(papers.load())

output = threading.Lock()
def activity(running):
    with output:
        print(json.dumps([0,200,running]),flush=True)
discover.activity = activity

# The main thread keeps accepting library actions while inference runs.
inferences = {}
serial = count(1)


def infer(payload):
    key = next(serial)
    result = inferences[key] = Future()
    try:
        with output:
            print(json.dumps([-1, key, payload], ensure_ascii=False), flush=True)
        response = result.result(timeout=195)
        if "error" in response:
            raise ValueError(response["error"])
        return response["text"]
    except TimeoutError:
        raise ValueError("ローカルAIの応答がありません。モデル設定を確認してください。") from None
    finally:
        inferences.pop(key, None)


local_ai.transport = infer


def run(task):
    ident, name, data = task
    try:
        if name == "open-word" and data == {"action":"open"}:
            result = open_word()
        elif name == "papers":
            result = discover.action(data)
        elif name == "related":
            result = related.action(data)
        elif name == "ask":
            result = local_ai.answer(data)
        elif name == "illustration":
            result = illustration.generate(data)
        else:
            raise ValueError("対象外の操作です。")
        reply = [ident, 200, result]
    except Exception as exc:
        reply = [ident, 400, {"error": str(exc)[:300] or "処理できませんでした。"}]
    with output:
        print(json.dumps(reply,ensure_ascii=False), flush=True)

def maintenance():
    check = 0
    while True:
        time.sleep(15)
        local_ai.idle()
        if time.monotonic() < check:
            continue
        check = time.monotonic()+60
        try:
            with papers.LOCK:
                d = papers.load()
            if d.get("background"): discover.start(False)
            if d.get("auto") and d.get("background") and not d["last"].startswith(time.strftime("%Y-%m-%d")):
                check += 3600
                papers.refresh()
        except Exception:
            pass

threading.Thread(target=maintenance, daemon=True).start()
try:
    for line in sys.stdin:
        task = json.loads(line)
        if task[0] == -1:
            future = inferences.get(task[1])
            if future and not future.done():
                future.set_result(task[2])
        else:
            threading.Thread(target=run,args=(task,),daemon=True).start()
finally:
    discover.STOP.set()
    local_ai.stop()

