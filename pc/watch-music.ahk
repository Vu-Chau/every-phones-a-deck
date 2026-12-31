#Requires AutoHotkey v2.0
#NoTrayIcon
#SingleInstance Off
#Include programs.ahk
#Include page.ahk
#Include youtube-music.ahk
; Only looks: writes what Windows says is playing, the same that Windows shows with its volume. It works
; for every player that tells Windows, such as YouTube Music in a browser or Spotify. Each line has parts
; with a tab in between:
;   now    playing, paused or none    title    artist
;   time   where it is and how long it is, both in seconds, and how fast it plays (1 = normal)
;   cover  the picture as base64, or nothing
;   link   the song and the list it is in, as the app of YouTube Music calls them, when it plays there
; Stops by itself when the deck (its process id is the first argument) is gone.
Persistent
deckPid := A_Args.Length ? Integer(A_Args[1]) : 0
players := FindPlayers()
Look()
SetTimer(Look, 500)

Look() {
    static lastSong := "", lastName := "-", lastCover := "", coverLooks := 0, lastTime := ""
    static linkLooks := 0, seenLink := "", lastLink := "", linkName := ""
    if !ProcessExist(deckPid)
        ExitApp
    status := "none", title := "", artist := "", song := 0, time := ""
    try {
        player := Get(players, 6)                              ; GetCurrentSession
        if player {
            info := Get(player, 9)                             ; GetPlaybackInfo
            ComCall(7, info, "Int*", &state := 0)              ; PlaybackStatus: 4 = playing, 5 = paused
            song := Result(Get(player, 7))                     ; TryGetMediaPropertiesAsync
            title := Text(song, 6), artist := Text(song, 9)
            if (title != "")
                status := state = 4 ? "playing" : "paused"
            try
                time := TimeOf(Get(player, 8), info, state = 4)    ; GetTimelineProperties
        }
    } catch
        return                                                 ; the player just closed, look again next time
    line := "now`t" status "`t" title "`t" artist
    if (line !== lastSong) {
        ; Another song, and not only a pause. Its picture often comes a little later than its name.
        if (title artist !== lastName)
            coverLooks := 10, linkLooks := 1, seenLink := ""
        lastName := title artist
        Report(lastSong := line)
        lastTime := ""
    }
    ; The phone counts along by itself. It only has to know when that would be wrong, such as after a jump.
    if (!time != !lastTime || (time && (time.length != lastTime.length || time.rate != lastTime.rate
        || Abs(time.at - lastTime.at - (state = 4 ? (A_TickCount - lastTime.now) / 1000 * time.rate : 0)) > 1))) {
        Report("time`t" (time ? Round(time.at, 1) "`t" Round(time.length, 1) "`t" Round(time.rate, 2) : ""))
        lastTime := time
    }
    ; The link comes later than the name too, and until then the window still has the one of a song before. So it
    ; only counts when it is the same after four more seconds. It is only there while the app shows the song's
    ; page, so after half a minute this looks less often.
    if (linkLooks && status = "playing") {
        linkLooks := linkLooks < 240 ? linkLooks + 1 : 0       ; two minutes, then it stays unknown
        if (linkLooks && !Mod(linkLooks, linkLooks < 60 ? 8 : 20)) {
            link := ""
            try
                link := LinkOf(title)
            if (link != "" && link == seenLink && (link !== lastLink || title artist == linkName)) {
                linkLooks := 0, lastLink := link, linkName := title artist
                Report("link`t" link)
            }
            seenLink := link
        }
    }
    if !coverLooks
        return
    coverLooks -= 1
    cover := ""
    try
        cover := status = "none" ? "" : ReadCover(song)
    if (cover == lastCover || (cover = "" && coverLooks > 6 && status != "none"))
        return
    Report("cover`t" (lastCover := cover))
}

; Where the app of YouTube Music plays this song: the song and the list, with a tab in between.
LinkOf(title) {
    for window in WindowsOf(Programs["youtube-music"].website) {
        read := ReadPage(window)
        if (!read || PlaysIn(read.parts) !== title)
            continue                                           ; another player has this song
        address := AddressOf(read.page)
        if RegExMatch(address, "^\Q" Programs["youtube-music"].songs "\E(?:.*&)?v=([\w-]{11})(?:&|$)", &song)
            return song[1] "`t" (RegExMatch(address, "[?&]list=([\w-]{1,100})(?:&|$)", &list) ? list[1] : "")
    }
    return ""
}

Report(line) {
    try
        FileAppend(line "`n", "*", "UTF-8-RAW")
    catch
        ExitApp
}

; ---- Windows.Media.Control. AutoHotkey has no names for these functions, only their numbers.

FindPlayers() {
    name := "Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager"
    DllCall("combase\WindowsCreateString", "Str", name, "UInt", StrLen(name), "Ptr*", &text := 0, "HRESULT")
    DllCall("combase\RoGetActivationFactory", "Ptr", text, "Ptr", Id("{2050C4EE-11A0-57DE-AED7-C97C70338245}"), "Ptr*", &factory := 0, "HRESULT")
    DllCall("combase\WindowsDeleteString", "Ptr", text)
    return Result(Get(ComValue(13, factory), 6))               ; RequestAsync
}

Id(text) {
    bytes := Buffer(16)
    DllCall("ole32\CLSIDFromString", "Str", text, "Ptr", bytes, "HRESULT")
    return bytes
}

; Asks for another object. It is given back to Windows by itself when nothing here uses it any more.
Get(object, number) {
    ComCall(number, object, "Ptr*", &found := 0)
    return found ? ComValue(13, found) : 0
}

; Waits for something that Windows does in the background.
Result(work) {
    info := ComObjQuery(work, "{00000036-0000-0000-C000-000000000046}")
    latest := A_TickCount + 2000
    loop {
        ComCall(7, info, "Int*", &state := 0)                  ; 0 = still busy, 1 = done
        if state
            break
        if (A_TickCount > latest)
            throw Error("Windows did not answer")
        Sleep 10
    }
    if (state != 1)
        throw Error("Windows could not do it")
    return Get(work, 8)                                        ; GetResults
}

Text(object, number) {
    ComCall(number, object, "Ptr*", &text := 0)
    if !text
        return ""
    words := StrGet(DllCall("combase\WindowsGetStringRawBuffer", "Ptr", text, "UInt*", &length := 0, "Ptr"), length, "UTF-16")
    DllCall("combase\WindowsDeleteString", "Ptr", text)
    return SubStr(Trim(RegExReplace(words, "\s+", " ")), 1, 200)
}

; A player says where it was at some moment. From then on, it goes on by itself while it plays.
TimeOf(times, info, playing) {
    ComCall(6, times, "Int64*", &begin := 0)                   ; all in units of 0.0000001 seconds
    ComCall(7, times, "Int64*", &end := 0)
    ComCall(10, times, "Int64*", &position := 0)
    ComCall(11, times, "Int64*", &moment := 0)                 ; when that was, in Windows' own count
    length := (end - begin) / 10000000
    if (length < 1 || length > 86400)                          ; a live programme has no end
        return ""
    rate := 1.0
    if (speed := Get(info, 10))                                ; PlaybackRate
        ComCall(6, speed, "Double*", &rate)
    if (rate <= 0)
        rate := 1.0
    at := (position - begin) / 10000000
    DllCall("GetSystemTimeAsFileTime", "Int64*", &now := 0)
    since := (now - moment) / 10000000
    if (playing && since > 0 && since < 86400)
        at += since * rate
    return {at: Max(0, Min(at, length)), length: length, rate: rate, now: A_TickCount}
}

ReadCover(song) {
    picture := Get(song, 15)                                   ; Thumbnail
    if !picture
        return ""
    source := Result(Get(picture, 6))                          ; OpenReadAsync
    DllCall("shcore\CreateStreamOverRandomAccessStream", "Ptr", source, "Ptr", Id("{0000000C-0000-0000-C000-000000000046}"), "Ptr*", &found := 0, "HRESULT")
    stream := ComValue(13, found)
    ComCall(6, ComObjQuery(source, "{905A0FE1-BC53-11DF-8C49-001E4FC686DA}"), "Int64*", &size := 0)
    if (size < 1 || size > 4000000)
        return ""
    bytes := Buffer(size)
    ComCall(3, stream, "Ptr", bytes, "UInt", size, "UInt*", &read := 0)
    if (read != size)
        return ""
    kind := 0x40000001                                         ; base64 on one line
    DllCall("crypt32\CryptBinaryToString", "Ptr", bytes, "UInt", size, "UInt", kind, "Ptr", 0, "UInt*", &length := 0)
    text := Buffer(length * 2)
    DllCall("crypt32\CryptBinaryToString", "Ptr", bytes, "UInt", size, "UInt", kind, "Ptr", text, "UInt*", &length)
    return StrGet(text, "UTF-16")
}
