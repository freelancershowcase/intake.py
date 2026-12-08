import sys, io, json, traceback


def run_player_code(code, setup, inspect):
    """Run the player's script in a fresh namespace.

    Returns JSON with what it printed, the first error (type, message, line)
    and the repr of any variables the level wants to inspect.
    """
    g = {"__name__": "__main__"}
    if setup:
        exec(setup, g)
    out = io.StringIO()
    old = sys.stdout
    sys.stdout = out
    err = None
    try:
        exec(compile(code, "script.py", "exec"), g)
    except SyntaxError as e:
        err = {"type": type(e).__name__, "message": e.msg, "line": e.lineno}
    except Exception as e:
        line = None
        for frame in traceback.extract_tb(e.__traceback__):
            if frame.filename == "script.py":
                line = frame.lineno
        err = {"type": type(e).__name__, "message": str(e), "line": line}
    finally:
        sys.stdout = old
    values = {}
    for name in inspect or []:
        if name in g:
            values[name] = repr(g[name])
    return json.dumps({"stdout": out.getvalue(), "error": err, "values": values})
