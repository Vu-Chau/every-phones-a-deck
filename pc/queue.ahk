#Requires AutoHotkey v2.0
#NoTrayIcon
#SingleInstance Off
#Include programs.ahk
#Include page.ahk
; The songs that YouTube Music plays one after another, as its own window lists them under "Up next".
; <now> is the title of what plays, to find the right window.
;   queue.ahk list <now>                   writes "from <tab> name of the list", and "song <tab> title <tab> artist" for each
;   queue.ahk play <now> <number> <title>  plays the song with that number, if it still has that title
; Exit codes: 0 = done, 2 = not understood, 3 = there is no such list, 4 = that song is no longer in it.
what := A_Args.Length ? A_Args[1] : ""
if !(what = "list" && A_Args.Length = 2 || what = "play" && A_Args.Length = 4 && IsInteger(A_Args[3]))
    ExitApp 2
queue := FindQueue(A_Args[2])
if !queue
    ExitApp 3
if (what = "play")
    ExitApp PlayFrom(queue, Integer(A_Args[3]), A_Args[4])
lines := "from`t" Clean(queue.from) "`n"
for song in queue.songs
    lines .= "song`t" Clean(song.title) "`t" Clean(song.artist) "`n"
FileAppend lines, "*", "UTF-8-RAW"

; The app can have several windows. The right one has this title in the bar at its bottom.
FindQueue(title) {
    windows := WindowsOf(Programs["youtube-music"].website)
    loop 4 {
        for window in windows {
            page := PageOf(window)
            if !page
                continue
            parts := PartsOf(page)
            if (Clean(PlaysIn(parts)) !== title)
                continue
            songs := ReadSongs(parts)
            if (!songs.Length && Press(OpenerIn(parts))) {      ; its page with the list was closed
                Sleep 900
                parts := PartsOf(page), songs := ReadSongs(parts)
            }
            return songs.Length ? {songs: songs, from: FromOf(parts)} : 0
        }
        Sleep 150
    }
    return 0
}

PlaysIn(parts) {
    for part in parts
        if part.class ~= "^title .*ytmusic-player-bar"
            return part.name
    return ""
}

; What brings the list into view: the first of the tabs when another one is open, such as the words of the
; song. Otherwise the button that opens the song's page.
OpenerIn(parts) {
    opener := 0
    for part in parts {
        if (part.kind = 50019 && InStr(part.class, "tab-header"))
            return part.part
        if (part.kind = 50000 && A_Index > 1 && InStr(parts[A_Index - 1].class, "toggle-player-page-button"))
            opener := part.part
    }
    return opener
}

; Each song is a button with its picture, then its title and its artist as text, and then parts that belong to
; the queue by their class. The classes are the same in every language.
ReadSongs(parts) {
    songs := [], song := 0
    for part in parts {
        if (part.kind = 50000 && InStr(part.class, "ytmusic-item-thumbnail-overlay-renderer"))
            song := {part: part.part, title: "", artist: ""}
        else if !song
            continue
        else if (part.kind = 50020 && song.title = "")
            song.title := part.name
        else if (part.kind = 50020 && song.artist = "" && !InStr(part.name, "•"))
            song.artist := part.name
        else if InStr(part.class, "ytmusic-player-queue-item") {
            if (song.title != "")
                songs.Push(song)
            song := 0
        }
    }
    return songs
}

; "Playing from" and then the name of the list, right before the part for its header.
FromOf(parts) {
    for part in parts
        if (InStr(part.class, "ytmusic-queue-header-renderer") && A_Index > 1)
            return parts[A_Index - 1].name
    return ""
}

; The same song can be in the list twice, and the list can have moved. So the nearest one with that title.
PlayFrom(queue, number, title) {
    best := 0
    for song in queue.songs
        if (Clean(song.title) == title && (!best || Abs(A_Index - number) < Abs(best - number)))
            best := A_Index
    if !best
        return 4
    return Press(queue.songs[best].part) ? 0 : 4
}

Clean(text) => SubStr(Trim(RegExReplace(text, "\s+", " ")), 1, 200)
