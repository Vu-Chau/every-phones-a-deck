#Requires AutoHotkey v2.0
#NoTrayIcon
#SingleInstance Off
; Only looks: writes "mics on", "mics muted" or "mics none" each time the microphones change,
; and "screen on" or "screen off" each time Windows turns the screen on or off.
; Stops by itself when the deck (its process id is the first argument) is gone.
Persistent
deckPid := A_Args.Length ? Integer(A_Args[1]) : 0
last := ""
Look()
SetTimer(Look, 400)

; Windows reports the screen itself, and once right away with how it is now.
guid := Buffer(16)
DllCall("ole32\CLSIDFromString", "Str", "{6FE69556-704A-47A0-8F24-C28D936FDA47}", "Ptr", guid)   ; GUID_CONSOLE_DISPLAY_STATE
OnMessage(0x218, OnPower)   ; WM_POWERBROADCAST
DllCall("RegisterPowerSettingNotification", "Ptr", A_ScriptHwnd, "Ptr", guid, "UInt", 0, "Ptr")

OnPower(wParam, lParam, *) {
    static lastScreen := ""
    if (wParam != 0x8013)                        ; PBT_POWERSETTINGCHANGE
        return
    screen := NumGet(lParam, 20, "UInt") = 0 ? "off" : "on"   ; 0 = off, 1 = on, 2 = dimmed
    if (screen = lastScreen)
        return
    lastScreen := screen
    Report("screen " screen)
}

Report(line) {
    try
        FileAppend(line "`n", "*")
    catch
        ExitApp
}

Look() {
    global last
    if !ProcessExist(deckPid)
        ExitApp
    try
        state := MicrophoneState()
    catch
        return   ; a device was just plugged in or out, look again next time
    if (state = last)
        return
    last := state
    Report("mics " state)
}

MicrophoneState() {
    devices := ComObject("{BCDE0395-E52F-467C-8E3D-C4579291692E}", "{A95664D2-9614-4F35-A746-DE8DB63617E6}")
    ComCall(3, devices, "Int", 1, "UInt", 1, "Ptr*", &p := 0)       ; 1 = recording, 1 = active
    found := ComValue(13, p)
    ComCall(3, found, "UInt*", &count := 0)
    if !count
        return "none"
    iid := Buffer(16)
    DllCall("ole32\CLSIDFromString", "Str", "{5CDF2C82-841E-4546-9722-0CF74078229A}", "Ptr", iid)
    loop count {
        ComCall(4, found, "UInt", A_Index - 1, "Ptr*", &d := 0)
        device := ComValue(13, d)
        ComCall(3, device, "Ptr", iid, "UInt", 23, "Ptr", 0, "Ptr*", &v := 0)
        volume := ComValue(13, v)
        ComCall(15, volume, "Int*", &isMuted := 0)
        if !isMuted
            return "on"
    }
    return "muted"
}
