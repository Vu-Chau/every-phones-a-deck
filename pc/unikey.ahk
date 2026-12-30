; UniKey, the program to type Vietnamese. It ignores keys that another program presses, so the deck does
; what a click on its icon near the clock does: it sends the same message to UniKey's hidden window.
; UniKey only saves its state now and then, so the state is read from UniKey itself, and only in a version
; that is known here. In any other version the switch may still work, but the button can't show the state.

; Size of UniKeyNT.exe -> where it keeps its state. 1272216 is version 4.3 RC5 for 64 bit, of 2020-09-29.
UniKeyVersions := Map(1272216, {place: 0x126778, window: 0x850})

; "on" = Vietnamese, "off" = English, "unknown" = open, but not a version from the list, or "closed".
UniKeyState() {
    static pid := 0, process := 0, base := 0, version := ""
    window := DllCall("FindWindow", "Str", "UniKey MainWnd", "Ptr", 0, "Ptr")
    if !window
        return "closed"
    DllCall("GetWindowThreadProcessId", "Ptr", window, "UInt*", &now := 0)
    if (now != pid) {
        if process
            DllCall("CloseHandle", "Ptr", process)
        pid := now, base := 0, version := ""
        process := DllCall("OpenProcess", "UInt", 0x410, "Int", 0, "UInt", pid, "Ptr")   ; look and read only
        if process
            try version := UniKeyVersions.Get(FileGetSize(ProcessGetPath(pid)), "")
        if (version && !DllCall("psapi\EnumProcessModules", "Ptr", process, "Ptr*", &base, "UInt", 8, "UInt*", 0))
            version := ""
    }
    if !version
        return "unknown"
    place := ReadNumber(process, base + version.place, "Int64")
    ; The window's number is kept in the same place. When it fits, this really is the state.
    if (!place || ReadNumber(process, place + version.window, "Int64") != window)
        return "unknown"
    return ReadNumber(process, place, "Int") ? "on" : "off"
}

ReadNumber(process, place, type) {
    bytes := Buffer(8, 0)
    return DllCall("ReadProcessMemory", "Ptr", process, "Ptr", place, "Ptr", bytes, "UPtr", type = "Int" ? 4 : 8, "Ptr", 0) ? NumGet(bytes, type) : 0
}

; Starts UniKey. Returns 0 = done, 3 = it isn't on this PC, 1 = it didn't open.
StartUniKey() {
    if DllCall("FindWindow", "Str", "UniKey MainWnd", "Ptr", 0, "Ptr")
        return 0
    file := UniKeyFile()
    if !file
        return 3
    SplitPath file, , &folder
    Run '"' file '"', folder
    loop 50 {
        Sleep 100
        if DllCall("FindWindow", "Str", "UniKey MainWnd", "Ptr", 0, "Ptr")
            return 0
    }
    return 1
}

; UniKey is one file that people put anywhere. It adds itself to the start menu, and when it starts with
; Windows, its place is there too.
UniKeyFile() {
    places := []
    try places.Push(ComObject("Shell.Application").NameSpace("shell:AppsFolder").ParseName("longpk.unikey.win8").ExtendedProperty("System.Link.TargetParsingPath"))
    places.Push(Trim(RegRead("HKCU\Software\Microsoft\Windows\CurrentVersion\Run", "UniKey", ""), '" '))
    for file in places
        if (file ~= "i)\\UniKey\w*\.exe$" && FileExist(file))
            return file
    return ""
}

; Returns 0 = done, 3 = UniKey isn't open, 4 = it runs as administrator, which keeps other programs out.
SwitchUniKey() {
    window := DllCall("FindWindow", "Str", "UniKey MainWnd", "Ptr", 0, "Ptr")
    if !window
        return 3
    before := UniKeyState()
    ; Message 0x401 and icon 0x1ABF are UniKey's own numbers, 0x201 is a press of the left mouse button.
    if !DllCall("PostMessage", "Ptr", window, "UInt", 0x401, "Ptr", 0x1ABF, "Ptr", 0x201)
        return 4
    if (before = "unknown")
        return 0
    loop 50 {
        Sleep 10
        if (UniKeyState() != before)
            return 0
    }
    return 1
}
