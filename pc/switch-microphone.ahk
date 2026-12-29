#Requires AutoHotkey v2.0
#NoTrayIcon
#SingleInstance Off
#Include audio.ahk
; Makes the next microphone from the given name parts the Windows default.
; With "same" as the only argument it sets every default to what it already is, as a harmless test.
; Exit codes: 0 = done, 3 = the other microphone isn't connected.
if (A_Args.Length = 1 && A_Args[1] = "same") {
    loop 3
        if (id := DefaultMicrophoneId(A_Index - 1))
            SetDefault(id, A_Index - 1)
    ExitApp 0
}
wanted := Mod(DefaultMicrophoneNumber(A_Args), A_Args.Length) + 1
for device in ActiveMicrophones() {
    if !InStr(DeviceName(device), A_Args[wanted])
        continue
    id := DeviceId(device)
    loop 3
        SetDefault(id, A_Index - 1)
    ExitApp 0
}
ExitApp 3

; Microsoft doesn't document this part. Common sound-switching tools use the same call.
SetDefault(id, role) {
    policy := ComObject("{870AF99C-171D-4F9E-AF0D-E63DF40C2BC9}", "{F8679F50-850A-41CF-9C72-430F290290C8}")
    ComCall(13, policy, "WStr", id, "Int", role)
}
