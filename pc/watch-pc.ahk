#Requires AutoHotkey v2.0
#NoTrayIcon
#SingleInstance Off
#Include audio.ahk
#Include programs.ahk
#Include unikey.ahk
; Only looks: writes "mics on", "mics muted" or "mics none" each time the microphones change,
; "default 1" when the first of the given microphones is the Windows default (0 = none of them),
; "sound 40" (percent) or "sound muted", "volume 40" or "volume 40 muted" for the level in both cases, and "screen on" or "screen off" each time Windows turns the screen on or off.
; "speakers" has the id of the default ones, then the id and the name of each that is connected, with tabs.
; It also writes "dota open" or "dota closed", and the same for the other programs in programs.ahk. An app
; can also be "missing" when it isn't on this PC. For UniKey it writes "unikey on" (Vietnamese),
; "unikey off" (English), "unikey unknown" or "unikey closed".
; Stops by itself when the deck (its process id is the first argument) is gone.
Persistent
deckPid := A_Args.Length ? Integer(A_Args[1]) : 0
names := A_Args.Clone()          ; the rest are parts of microphone names
if names.Length
    names.RemoveAt(1)
last := "", lastDefault := -1, lastSound := "", lastVolume := ""
Look()
SetTimer(Look, 400)
LookAtPrograms()
SetTimer(LookAtPrograms, 700)
LookAtUniKey()
SetTimer(LookAtUniKey, 300)
LookAtSpeakers()
SetTimer(LookAtSpeakers, 600)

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
        FileAppend(line "`n", "*", "UTF-8-RAW")
    catch
        ExitApp
}

Look() {
    global last, lastDefault, lastSound, lastVolume
    if !ProcessExist(deckPid)
        ExitApp
    try {
        state := MicrophoneState()
        number := names.Length ? DefaultMicrophoneNumber(names) : 0
    } catch
        return   ; a device was just plugged in or out, look again next time
    if (state != last)
        Report("mics " (last := state))
    if (number != lastDefault)
        Report("default " (lastDefault := number))
    try
        level := Round(SoundGetVolume()), muted := SoundGetMute()
    catch
        return   ; no speakers right now
    sound := muted ? "muted" : level, volume := level (muted ? " muted" : "")
    if (sound != lastSound)
        Report("sound " (lastSound := sound))
    if (volume != lastVolume)
        Report("volume " (lastVolume := volume))
}

LookAtPrograms() {
    static last := Map()
    for name in Programs {
        app := Programs[name].HasProp("website") ? Programs[name].website : ""
        state := WindowOf(name) ? "open" : (app && !AppsNamed(app).Length) ? "missing" : "closed"
        if (last.Get(name, "") = state)
            continue
        last[name] := state
        Report(name " " state)
    }
}

LookAtSpeakers() {
    static last := "", names := Map()
    try {
        line := DefaultDeviceId(0, 0)
        for device in ActiveSpeakers() {
            id := DeviceId(device)
            if !names.Has(id)
                names[id] := StrReplace(DeviceName(device), "`t", " ")
            line .= "`t" id "`t" names[id]
        }
    } catch
        return   ; some were just plugged in or out, look again next time
    if (line != last)
        Report("speakers " (last := line))
}

LookAtUniKey() {
    static last := ""
    state := UniKeyState()
    if (state != last)
        Report("unikey " (last := state))
}

MicrophoneState() {
    mics := ActiveMicrophones()
    if !mics.Length
        return "none"
    for mic in mics
        if !IsMuted(mic)
            return "on"
    return "muted"
}
