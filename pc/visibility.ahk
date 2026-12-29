#Requires AutoHotkey v2.0
#Include audio.ahk
; Hides a microphone from Windows for a moment and makes sure it comes back. Before hiding, its id
; is noted in a file and a second script starts that shows it again a few seconds later, even when
; the first script is ended halfway. The deck does the same once more each time it starts.

Marker() => (Practice ? Practice : A_ScriptDir "\..\secrets") "\hidden-microphone.txt"

HideMicrophone(id) {
    note := FileOpen(Marker(), "w", "UTF-8-RAW")
    note.Write(id)
    note.Close()
    Run('"' A_AhkPath '" "' A_ScriptDir '\show-microphone.ahk" 5000', , "Hide", &guard := 0)
    if !ProcessExist(guard)
        return false
    SetVisible(id, 0)
    return true
}

; True when no microphone is left hidden
ShowAgain() {
    if !FileExist(Marker())
        return true
    loop 10 {
        try {
            id := Trim(FileRead(Marker(), "UTF-8"))
            SetVisible(id, 1)
            if !IsHidden(id) {
                FileDelete(Marker())
                return true
            }
        }
        if !FileExist(Marker())
            return true   ; the other script was faster
        Sleep 200
    }
    return false
}

; Microsoft doesn't document this part either.
SetVisible(id, visible) {
    if Practice
        return FileAppend((visible ? "show " : "hide ") id "`n", Practice "\log.txt")
    policy := ComObject("{870AF99C-171D-4F9E-AF0D-E63DF40C2BC9}", "{F8679F50-850A-41CF-9C72-430F290290C8}")
    ComCall(14, policy, "WStr", id, "Int", visible)
}

IsHidden(id) {
    if Practice
        return false
    ComCall(5, AudioDevices(), "WStr", id, "Ptr*", &d := 0)
    ComCall(6, ComValue(13, d), "UInt*", &state := 0)
    return state = 2   ; 2 = turned off
}
