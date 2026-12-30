#Requires AutoHotkey v2.0
#NoTrayIcon
#SingleInstance Off
#Include audio.ahk
#Include unikey.ahk
#Include volume.ahk
; Small actions. Exit codes: 0 = done, 2 = not on the list, 3 = there is nothing to do it with,
; 4 = Windows doesn't allow it.
switch A_Args.Length ? A_Args[1] : "" {
    case "mics": ToggleMicrophones()
    case "screen-off": SendMessage(0x0112, 0xF170, 2, , "Program Manager")   ; SC_MONITORPOWER
    case "screen-on": WakeScreen()
    case "previous": Send "{Media_Prev}"
    case "play": Send "{Media_Play_Pause}"
    case "next": Send "{Media_Next}"
    case "quieter": ExitApp StepVolume(-5)
    case "louder": ExitApp StepVolume(5)
    case "sound": ExitApp ToggleSound()
    case "volume": ExitApp A_Args.Length = 2 ? SetVolume(A_Args[2]) : 2
    case "desktop": ExitApp ToggleDesktop() ? 0 : 3
    case "screenshot": Run "ms-screenclip:"
    case "all-windows": ComObject("Shell.Application").WindowSwitcher()
    case "minimize": ExitApp MinimizeFront() ? 0 : 3
    case "lock": DllCall("LockWorkStation")
    case "unikey": ExitApp SwitchUniKey()
    case "start-unikey": ExitApp StartUniKey()
    case "last-window": ExitApp GoToLastWindow() ? 0 : 3
    case "shut-down": ExitApp ShutDownWith("/s /hybrid") && ShutDownWith("/s") ? 4 : 0     ; hybrid = like the start menu
    case "restart": ExitApp ShutDownWith("/r") ? 4 : 0
    case "sleep": ExitApp SleepSoon() ? 0 : 3
    case "sleep-now": SleepNow()
    default: ExitApp 2
}

; Without /f, so a program with unsaved work can still hold it up, and Windows asks. Returns 0 when it works.
ShutDownWith(how) => RunWait('"' A_WinDir '\System32\shutdown.exe" ' how " /t 0", , "Hide")

; Going to sleep only comes back when the PC wakes up. So another copy of this script does it, a moment
; later, and the phone gets its answer first.
SleepSoon() {
    if !(DllCall("PowrProf\IsPwrSuspendAllowed", "char") || AlwaysConnected())
        return false
    Run '"' A_AhkPath '" "' A_ScriptFullPath '" sleep-now'
    return true
}

SleepNow() {
    Sleep 700
    if AlwaysConnected()
        SendMessage(0x0112, 0xF170, 2, , "Program Manager")     ; such a PC sleeps when its screen goes off
    else
        DllCall("PowrProf\SetSuspendState", "char", 0, "char", 0, "char", 0)
}

; Newer laptops have "Modern Standby" instead of the usual sleep: the field AoAc in what the PC can do.
AlwaysConnected() {
    can := Buffer(76, 0)
    return DllCall("PowrProf\GetPwrCapabilities", "ptr", can, "char") && NumGet(can, 20, "uchar")
}

; Like Alt+Tab, but without pressing keys: the window that was used before this one.
GoToLastWindow() {
    current := WinExist("A")
    for window in WinGetList() {                ; from front to back
        if (window = current || WinGetTitle(window) = "" || WinGetClass(window) = "Progman" || WinGetMinMax(window) = -1)
            continue
        if (WinGetExStyle(window) & 0x88)       ; always on top, or a small tool window
            continue
        WinActivate window
        return true
    }
    return false
}

; The taskbar's own message for this. Windows also has a command for it (ToggleDesktop), but that often
; does nothing. Win+D is the second choice, because Remote Desktop can send it to the other PC.
ToggleDesktop() {
    before := DesktopInFront()
    PostMessage 0x111, 407, 0, , "ahk_class Shell_TrayWnd"
    if DesktopChanged(before)
        return true
    Send "#d"
    return DesktopChanged(before)
}

DesktopChanged(before) {
    loop 20 {
        Sleep 50
        if (DesktopInFront() != before)
            return true
    }
    return false
}

DesktopInFront() {
    try
        return WinGetClass("A") ~= "^(Progman|WorkerW)$" ? true : false
    return false                                ; between two windows there is none in front
}

MinimizeFront() {
    if !WinExist("A") || WinGetClass() ~= "^(Progman|WorkerW|Shell_TrayWnd)$"
        return false
    WinMinimize
    return true
}

; Mutes every microphone, or turns them all back on when none was left on.
ToggleMicrophones() {
    microphones := ActiveMicrophones(), mute := false
    for microphone in microphones
        mute := mute || !IsMuted(microphone)
    for microphone in microphones
        SetMuted(microphone, mute)
    if microphones.Length
        Run '"' A_AhkPath '" "' A_ScriptDir '\note.ahk" ' (mute ? "muted" : "on")
}

WakeScreen() {
    SendMessage(0x0112, 0xF170, -1, , "Program Manager")
    MouseMove 1, 0, 0, "R"      ; some screens only wake when something moves
    MouseMove -1, 0, 0, "R"
}
