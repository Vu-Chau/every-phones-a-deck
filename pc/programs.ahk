#Requires AutoHotkey v2.0
; Shared by the scripts here: the programs the deck can go to and start.
; window = how to recognise its window, start = what starts it. "steam:" and a number is a game.
; website = the name in the start menu of a website that is installed as an app, with Edge, Chrome or the Store.
; songs = where that website plays a song.
Chrome := A_ProgramFiles "\Google\Chrome\Application\chrome.exe"   ; the full path, as other programs bring their own
Programs := Map(
    "edge", {window: "ahk_class Chrome_WidgetWin_1 ahk_exe msedge.exe", start: "msedge.exe"},
    "chrome", {window: "ahk_class Chrome_WidgetWin_1 ahk_exe " Chrome, start: '"' Chrome '"'},
    "files", {window: "ahk_class CabinetWClass ahk_exe explorer.exe", start: "explorer.exe"},
    "remote", {window: "ahk_exe mstsc.exe", start: "mstsc.exe"},
    "dota", {window: "ahk_exe dota2.exe", start: "steam://rungameid/570"},
    "youtube-music", {website: "YouTube Music", songs: "https://music.youtube.com/watch?"},
    "facebook", {website: "Facebook"})
OurApp := "Phone deck"   ; the app to change the buttons is an Edge window too, but not the one meant

; The window of a program, the one in front if it has several, or 0. The app of a website is a window of
; the browser too. So each is told apart by the id that Windows has for it, such as "MSEdge".
WindowOf(name) {
    program := Programs[name]
    if program.HasProp("website") {
        windows := WindowsOf(program.website)
        return windows.Length ? windows[1] : 0
    }
    for window in WinGetList(program.window, , OurApp)
        if !IsWebApp(AppOf(window))
            return window
    return 0
}

; All windows of a website that is installed as an app.
WindowsOf(website) {
    windows := []
    for window in WinGetList("ahk_class Chrome_WidgetWin_1")
        if (NameOf(AppOf(window)) = website)
            windows.Push(window)
    return windows
}

IsWebApp(id) => id ~= "!|_crx_"

; The name that an app has in the start menu.
NameOf(id) {
    static names := Map()
    if !IsWebApp(id)
        return ""
    if !names.Has(id) {
        names[id] := ""
        try
            names[id] := ComObject("Shell.Application").NameSpace("shell:AppsFolder").ParseName(id).Name
    }
    return names[id]
}

; The ids of all apps in the start menu with this name. Going through them takes about a second, so what
; it finds is kept for five minutes.
AppsNamed(name) {
    static found := Map(), looked := 0
    if (!looked || A_TickCount - looked > 300000) {
        found := Map(), looked := A_TickCount
        for , program in Programs
            if program.HasProp("website")
                found[program.website] := []
        try
            for item in ComObject("Shell.Application").NameSpace("shell:AppsFolder").Items
                if found.Has(item.Name)
                    found[item.Name].Push(item.Path)
    }
    return found[name]
}

; The id that Windows has for the program of a window, or nothing.
AppOf(window) {
    static store := Id("{886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99}"), key := Id("{9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3}", 5)
    if DllCall("shell32\SHGetPropertyStoreForWindow", "Ptr", window, "Ptr", store, "Ptr*", &found := 0)
        return ""
    value := Buffer(24, 0)
    ComCall(5, ComValue(13, found), "Ptr", key, "Ptr", value)    ; GetValue
    text := NumGet(value, "UShort") = 31 ? StrGet(NumGet(value, 8, "Ptr"), "UTF-16") : ""
    DllCall("ole32\PropVariantClear", "Ptr", value)
    return text

    Id(text, number := 0) {
        bytes := Buffer(20)
        DllCall("ole32\CLSIDFromString", "Str", text, "Ptr", bytes, "HRESULT")
        NumPut("UInt", number, bytes, 16)
        return bytes
    }
}

; Two browser profiles can each have the same app. This is the one that was started last.
LastUsed(ids) {
    best := ids[1], latest := ""
    for app in ids {
        hidden := ""                                             ; Windows moves each letter by 13 here
        loop parse app
            hidden .= Chr(Ord(A_LoopField) + (A_LoopField ~= "i)[a-m]" ? 13 : A_LoopField ~= "i)[n-z]" ? -13 : 0))
        data := RegRead("HKCU\Software\Microsoft\Windows\CurrentVersion\Explorer\UserAssist\{CEBFF5CD-ACE2-4F4F-9178-9926F41749EA}\Count", hidden, "")
        moment := ""
        loop StrLen(data) >= 136 ? 8 : 0                          ; the last byte comes first
            moment .= SubStr(data, 137 - 2 * A_Index, 2)
        if (StrCompare(moment, latest) > 0)
            best := app, latest := moment
    }
    return best
}
