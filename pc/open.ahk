#Requires AutoHotkey v2.0
#NoTrayIcon
#SingleInstance Off
#Include programs.ahk
#Include page.ahk
#Include youtube-music.ahk
; Brings a program to the front. It only starts one that isn't open when "start" comes after the name.
; With "play", a song, a list and the title after the name, it plays that song in the app of a website. "-" is none.
; Exit codes: 0 = done, 1 = it stayed in the background, 2 = not on the list, 3 = it isn't open, or
; with "start": it isn't on this PC, 4 = it is starting, and that takes longer than this script waits, or
; with "play": that song is no longer in the list, so another one plays.
OnError((*) => ExitApp(9))                                     ; and no window with an error
name := A_Args.Length ? A_Args[1] : ""
if !Programs.Has(name)
    ExitApp 2
if (A_Args.Length = 5 && A_Args[2] = "play" && Programs[name].HasProp("songs"))
    ExitApp PlaySong(Programs[name], A_Args[3], A_Args[4], A_Args[5])
if !WindowOf(name) {
    if !(A_Args.Length > 1 && A_Args[2] = "start")
        ExitApp 3
    if Programs[name].HasProp("website") {
        ids := AppsNamed(Programs[name].website)
        if !ids.Length
            ExitApp 3
        start := "shell:AppsFolder\" LastUsed(ids)
    } else
        start := Programs[name].start
    game := start ~= "^steam:"                  ; Steam starts it, and starts itself first if needed
    if (game && !RegRead("HKCR\steam\shell\open\command", , ""))
        ExitApp 3
    try
        Run start
    catch
        ExitApp 3
    if game
        ExitApp 4
    latest := A_TickCount + 6000
    while !WindowOf(name) {
        if (A_TickCount > latest)
            ExitApp 1
        Sleep 100
    }
}
window := WindowOf(name)
WinActivate window
ExitApp WinWaitActive(window, , 2) ? 0 : 1

; The app always opens another window for a song. The ones before are closed then: this is only used
; while nothing plays in them.
PlaySong(program, song, list, title) {
    if !(song ~= "^[\w-]{1,100}$" && list ~= "^[\w-]{1,100}$")
        return 2
    apps := AppsNamed(program.website)
    if !apps.Length
        return 3
    before := WindowsOf(program.website)
    address := program.songs (song = "-" ? "" : "v=" song) (song = "-" || list = "-" ? "" : "&") (list = "-" ? "" : "list=" list)
    Run BrowserOf(LastUsed(apps)) ' "--app-launch-url-for-shortcuts-menu-item=' address '"'
    latest := A_TickCount + 7000
    while (A_TickCount < latest) {
        Sleep 100
        for window in WindowsOf(program.website) {
            if Has(before, window)
                continue
            for old in before
                try WinClose old
            return title = "-" || IsRight(window, title) ? 0 : 4
        }
    }
    return before.Length ? 0 : 1                                 ; another browser may use the same window again
}

; Whether the song with this title plays there. Its address was noted from the window, so it can be the one of
; another song. Then this presses the right one in the list that is open now.
IsRight(window, title) {
    latest := A_TickCount + 12000, pressed := false
    while (A_TickCount < latest) {
        Sleep 250
        read := ReadPage(window)
        plays := read ? PlaysIn(read.parts) : ""
        if (plays == title)
            return true
        if (plays != "" && !pressed && PressNearest(SongsIn(read.parts), 1, title))
            pressed := true, latest := Min(latest, A_TickCount + 4000)
    }
    return pressed
}

Has(list, wanted) {
    for one in list
        if (one = wanted)
            return true
    return false
}

; The browser that an app belongs to, with its profile and the app's own number, as the start menu has them:
; Chrome in the shortcut, Edge in the description of the app.
BrowserOf(app) {
    entry := ComObject("Shell.Application").NameSpace("shell:AppsFolder").ParseName(app)
    how := entry.ExtendedProperty("System.Link.Arguments")
    browser := entry.ExtendedProperty("System.Link.TargetParsingPath")
    if !InStr(how, "--app-id=") {
        how := FileRead(entry.ExtendedProperty("System.AppUserModel.PackageInstallPath") "\AppxManifest.xml", "UTF-8")
        browser := RegRead("HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\msedge.exe", , "msedge.exe")
    }
    if !(RegExMatch(how, "--app-id=([a-p]{32})", &number) && RegExMatch(how, 'profile-directory(?:\?|=)"?((?:(?! --)[^";])+)', &profile))
        throw Error("This app doesn't say which browser it belongs to")
    return '"' browser '" "--profile-directory=' profile[1] '" --app-id=' number[1]
}
