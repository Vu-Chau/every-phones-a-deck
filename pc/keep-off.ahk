#Requires AutoHotkey v2.0
#NoTrayIcon
#SingleInstance Off
#Include screen.ahk
; Turns the PC's screen off and keeps it off, until the deck ends this script or someone presses Esc.
; Windows has no setting for that, so it takes two things:
; - Each time Windows turns the screen on, it goes off again right away. Windows does that for the mouse and
;   the keyboard even when nothing of them gets through. Most screens need longer than that to light up.
; - Nothing from the mouse and the keyboard gets through, so nobody types or clicks by accident. What programs
;   send still works, such as the deck's own media keys.
; It looks at a key only to see whether it is Esc, and keeps or writes down nothing about it.
; It never leaves someone without a mouse and a keyboard: it stops when the deck (its process id is the first
; argument) is gone, when the screen stays on for three seconds, and when the PC sleeps.
Persistent
deckPid := A_Args.Length ? Integer(A_Args[1]) : 0
isOff := false, litSince := A_TickCount
hooks := [], taken := Map()                  ; the keys and buttons that went down while nothing gets through
onInput := CallbackCreate(Take, "F", 3)

OnMessage 0x218, OnPower                     ; WM_POWERBROADCAST
OnMessage 0x312, (*) => TurnOn()             ; WM_HOTKEY
guid := Buffer(16)
DllCall("ole32\CLSIDFromString", "Str", "{6FE69556-704A-47A0-8F24-C28D936FDA47}", "Ptr", guid)   ; GUID_CONSOLE_DISPLAY_STATE
DllCall("RegisterPowerSettingNotification", "Ptr", A_ScriptHwnd, "Ptr", guid, "UInt", 0, "Ptr")
; Windows doesn't show our hooks the keys for a program that runs as administrator. This way, Esc works there too.
DllCall("RegisterHotKey", "Ptr", A_ScriptHwnd, "Int", 1, "UInt", 0, "UInt", 0x1B)
TakeInput()
ScreenOff()
SetTimer Check, 250

Check() {
    if (!ProcessExist(deckPid) || !isOff && A_TickCount - litSince > 3000)
        ExitApp
}

OnPower(what, info, *) {
    global isOff, litSince
    if (what = 0x4 || what = 0x7 || what = 0x12)     ; the PC goes to sleep, or wakes up
        ExitApp
    if (what != 0x8013)                              ; PBT_POWERSETTINGCHANGE
        return
    if (NumGet(info, 20, "UInt") = 0)
        return isOff := true
    if !isOff                                        ; Windows first says how it was before
        return
    isOff := false, litSince := A_TickCount
    if IsLocked()
        ExitApp
    TakeInput()
    ScreenOff()
}

; On the lock screen, and when Windows asks for permission, no other program sees the keys. So Esc would do
; nothing there, and the mouse and the keyboard have to turn the screen on as usual.
IsLocked() {
    if ProcessExist("LogonUI.exe")
        return true
    desktop := DllCall("OpenInputDesktop", "UInt", 0, "Int", 0, "UInt", 1, "Ptr")
    if desktop
        DllCall("CloseDesktop", "Ptr", desktop)
    return !desktop
}

; Also called again later, because Windows drops a hook that was too slow once.
TakeInput() {
    global hooks
    old := hooks, hooks := []
    for kind in [13, 14]                             ; WH_KEYBOARD_LL, WH_MOUSE_LL
        hooks.Push(DllCall("SetWindowsHookEx", "Int", kind, "Ptr", onInput, "Ptr", DllCall("GetModuleHandle", "Ptr", 0, "Ptr"), "UInt", 0, "Ptr"))
    for hook in old
        DllCall("UnhookWindowsHookEx", "Ptr", hook)
}

; Returns 1 for what doesn't get through. A key that was already down may come up, or it would seem stuck.
Take(code, what, info) {
    isKey := what < 0x200
    sent := NumGet(info, isKey ? 8 : 12, "UInt") & (isKey ? 0x10 : 0x01)     ; by a program
    if (code < 0 || sent)
        return DllCall("CallNextHookEx", "Ptr", 0, "Int", code, "Ptr", what, "Ptr", info, "Ptr")
    which := isKey ? NumGet(info, "UInt") : "mouse" (what - 0x201) // 3        ; the same for down and up
    switch what {
        case 0x100, 0x104, 0x201, 0x204, 0x207, 0x20B:                       ; down
            taken[which] := true
        case 0x101, 0x105, 0x202, 0x205, 0x208, 0x20C:                       ; up
            if !taken.Has(which)
                return DllCall("CallNextHookEx", "Ptr", 0, "Int", code, "Ptr", what, "Ptr", info, "Ptr")
            taken.Delete(which)
            if (isKey && which = 0x1B)
                DllCall("PostMessage", "Ptr", A_ScriptHwnd, "UInt", 0x312, "Ptr", 1, "Ptr", 0)
    }
    return 1
}

TurnOn() {
    for hook in hooks
        DllCall("UnhookWindowsHookEx", "Ptr", hook)
    WakeScreen()
    ExitApp
}
