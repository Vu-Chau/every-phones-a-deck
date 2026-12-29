#Requires AutoHotkey v2.0
#SingleInstance Force
; The startup app. It lives in the folder where the releases are, next to:
;   current.txt   the version that should run; tools/release.js writes it
;   good.txt      the last version that really started
;   releases\     one folder for each version
;   data\         the layout, settings, paired phones, program icons and the log
; It starts the deck, starts it again when it stops, changes to a new release by itself, and goes
; back to the last good version when a new one doesn't start.
Persistent
SetWorkingDir A_ScriptDir
node := FileExist("data\node.txt") ? Trim(FileRead("data\node.txt", "UTF-8"), " `t`r`n") : A_ProgramFiles "\nodejs\node.exe"
port := EnvGet("DECK_PORT") || "8484"
quiet := EnvGet("DECK_QUIET") != ""      ; for the tests: no messages on the screen
patience := 15000                        ; how long a version may take to answer, in ms
version := "", pid := 0, since := 0, answered := false, quickStops := 0, paused := false
ownTime := FileGetTime(A_ScriptFullPath)

EnvSet "DECK_DATA", A_ScriptDir "\data"
EnvSet "DECK_PORT", port
DirCreate "data"
if FileExist("deck.ico")
    TraySetIcon "deck.ico"
A_IconTip := "Phone deck"
A_TrayMenu.Delete
A_TrayMenu.Add "Phone deck", (*) => 0
A_TrayMenu.Disable "Phone deck"
A_TrayMenu.Add
A_TrayMenu.Add "Change the buttons", (*) => ChangeButtons()
A_TrayMenu.Default := "Change the buttons"
A_TrayMenu.ClickCount := 1                ; one click on the icon opens it
A_TrayMenu.Add "Restart the deck", (*) => Restart()
A_TrayMenu.Add "Pause the deck", (*) => TogglePause()
A_TrayMenu.Add "Open the log", (*) => Run('notepad.exe "' A_ScriptDir '\data\deck.log"')
A_TrayMenu.Add
A_TrayMenu.Add "Close until the next sign-in", (*) => ExitApp()
OnExit((*) => (StopDeck(), 0))
Check()
SetTimer Check, 1000

Check() {
    global answered, quickStops
    if (FileGetTime(A_ScriptFullPath) != ownTime)
        Reload                               ; the startup app itself was updated
    if paused
        return
    wanted := ReadVersion("current.txt")
    if (wanted = "")
        return
    if (wanted != version) {                 ; first start, or a new release
        StopDeck()
        quickStops := 0
        return StartDeck(wanted)
    }
    if !ProcessExist(pid) {
        quickStops := (A_TickCount - since < 10000) ? quickStops + 1 : 0
        if (quickStops >= 3)
            return GoBack()
        return StartDeck(version)
    }
    if answered
        return
    if (Answer() = version) {
        answered := true
        WriteVersion("good.txt", version)
        A_TrayMenu.Rename "1&", "Phone deck " version
        A_IconTip := "Phone deck " version
    } else if (A_TickCount - since > patience)
        GoBack()
}

StartDeck(which) {
    global version := which, pid := 0, since := A_TickCount, answered := false
    folder := A_ScriptDir "\releases\" which
    EnvSet "DECK_VERSION", which
    try
        Run '"' node '" src\start.js', folder, "Hide", &pid
}

StopDeck() {
    global pid
    if (pid && ProcessExist(pid)) {
        ProcessClose pid
        ProcessWaitClose pid, 5
    }
    pid := 0
}

; The version didn't start. Take the last good one, or wait for a new release when there is none.
GoBack() {
    global quickStops := 0, paused
    StopDeck()
    good := ReadVersion("good.txt")
    if (good != "" && good != version && DirExist("releases\" good)) {
        Tell("Version " version " didn't start, so " good " is running again.")
        WriteVersion("current.txt", good)
        return StartDeck(good)
    }
    Tell("The deck doesn't start. It tries again when there is a new release or you choose Restart.")
    SetTimer WaitForRelease, 1000
    paused := true
}

WaitForRelease() {
    if paused && (ReadVersion("current.txt") = version)
        return
    SetTimer WaitForRelease, 0
    Restart()
}

; The app to choose what each button does: a page of the deck, in a window of its own.
ChangeButtons() {
    Run "msedge.exe --app=http://localhost:" (port + 2) "/"
}

Restart() {
    global paused := false, version := ""
    A_TrayMenu.Uncheck "Pause the deck"
    StopDeck()
    Check()
}

TogglePause() {
    global paused
    if paused
        return Restart()
    paused := true
    A_TrayMenu.Check "Pause the deck"
    StopDeck()
}

Answer() {
    try {
        request := ComObject("WinHttp.WinHttpRequest.5.1")
        request.SetTimeouts(500, 500, 500, 500)
        request.Open("GET", "http://127.0.0.1:" port "/version")   ; localhost is slower here
        request.Send()
        return request.Status = 200 ? request.ResponseText : ""
    }
    return ""
}

ReadVersion(file) {
    try
        return Trim(FileRead(file, "UTF-8"), " `t`r`n")
    return ""
}

WriteVersion(file, text) {
    try {
        note := FileOpen(file, "w", "UTF-8-RAW")
        note.Write(text)
        note.Close()
    }
}

Tell(text) {
    if !quiet
        TrayTip text, "Phone deck"
}
