#Requires AutoHotkey v2.0
#NoTrayIcon
#SingleInstance Off
; Small actions. Exit codes: 0 = done, 2 = not on the list, 3 = there is nothing to do it with.
switch A_Args.Length ? A_Args[1] : "" {
    case "previous": Send "{Media_Prev}"
    case "play": Send "{Media_Play_Pause}"
    case "next": Send "{Media_Next}"
    case "quieter": SoundSetVolume "-5"
    case "louder": SoundSetVolume "+5"
    case "sound": SoundSetMute -1                      ; -1 = the other way round
    case "desktop": ComObject("Shell.Application").ToggleDesktop()
    case "screenshot": Run "ms-screenclip:"
    case "all-windows": ComObject("Shell.Application").WindowSwitcher()
    case "minimize": ExitApp MinimizeFront() ? 0 : 3
    case "lock": DllCall("LockWorkStation")
    case "last-window": ExitApp GoToLastWindow() ? 0 : 3
    default: ExitApp 2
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

MinimizeFront() {
    if !WinExist("A") || WinGetClass() ~= "^(Progman|WorkerW|Shell_TrayWnd)$"
        return false
    WinMinimize
    return true
}
