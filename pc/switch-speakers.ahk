#Requires AutoHotkey v2.0
#NoTrayIcon
#SingleInstance Off
#Include audio.ahk
; Makes the speakers with the given Windows id the default, for normal use and for calls.
; Exit codes: 0 = done, 3 = they aren't connected.
for device in ActiveSpeakers() {
    if (DeviceId(device) != A_Args[1])
        continue
    loop 3
        SetDefault(A_Args[1], A_Index - 1)
    ExitApp 0
}
ExitApp 3
