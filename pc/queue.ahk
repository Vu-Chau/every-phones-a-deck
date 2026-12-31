#Requires AutoHotkey v2.0
#NoTrayIcon
#SingleInstance Off
#Include programs.ahk
#Include page.ahk
#Include youtube-music.ahk
; The songs that YouTube Music plays one after another, as its own window lists them under "Up next", and the
; playlists in its menu. <now> is the title of what plays, to find the right window.
;   queue.ahk list <now>                   writes "from <tab> name of the list", and "song <tab> title <tab> artist" for each
;   queue.ahk play <now> <number> <title>  plays the song with that number, if it still has that title
;   queue.ahk playlists                    writes "list <tab> name" for each playlist
;   queue.ahk playlist <number> <name>     plays the playlist with that number, if it still has that name
; Exit codes: 0 = done, 2 = not understood, 3 = there is no such list, 4 = that one is no longer in it.
OnError((*) => ExitApp(9))                                     ; and no window with an error
what := A_Args.Length ? A_Args[1] : "", count := A_Args.Length
if (what = "list" && count = 2 && queue := FindQueue(A_Args[2])) {
    lines := "from`t" queue.from "`n"
    for song in queue.songs
        lines .= "song`t" song.title "`t" song.artist "`n"
    FileAppend lines, "*", "UTF-8-RAW"
} else if (what = "play" && count = 4 && IsInteger(A_Args[3]) && queue := FindQueue(A_Args[2]))
    ExitApp PressNearest(queue.songs, Integer(A_Args[3]), A_Args[4]) ? 0 : 4
else if (what = "playlists" && count = 1 && found := FindPlaylists()) {
    lines := ""
    for list in found.lists
        lines .= "list`t" list.title "`n"
    FileAppend lines, "*", "UTF-8-RAW"
} else if (what = "playlist" && count = 3 && IsInteger(A_Args[2]) && found := FindPlaylists()) {
    if !PressNearest(found.lists, Integer(A_Args[2]), A_Args[3])
        ExitApp 4
    ShowSong(found.window)
} else
    ExitApp what ~= "^(list|play|playlists|playlist)$" ? 3 : 2

; The app can have several windows. The right one has this title in the bar at its bottom.
FindQueue(title) {
    loop 4 {
        for window in WindowsOf(Programs["youtube-music"].website) {
            read := ReadPage(window)
            if (!read || PlaysIn(read.parts) !== title)
                continue
            if (!SongsIn(read.parts).Length && Press(OpenerIn(read.parts))) {
                Sleep 900                                      ; its page with the list was closed
                read := ReadPage(window)
            }
            songs := read ? SongsIn(read.parts) : []
            return songs.Length ? {songs: songs, from: FromIn(read.parts)} : 0
        }
        Sleep 150
    }
    return 0
}

; Right after the app opened, its menu takes a moment to fill.
FindPlaylists() {
    latest := A_TickCount + 5000, opened := false
    while (A_TickCount < latest) {
        for window in WindowsOf(Programs["youtube-music"].website) {
            read := ReadPage(window, true)
            if !read
                continue
            lists := PlaylistsIn(read.parts)
            if lists.Length
                return {lists: lists, window: window}
            if (!opened && latest - A_TickCount < 2500)          ; still nothing, so it is probably closed
                opened := Press(MenuIn(read.parts))
        }
        Sleep 250
    }
    return 0
}

; Opens the page of the song that starts now, if the app doesn't do that. Only there, the window has the
; address of each song, for the last songs on the phone.
ShowSong(window) {
    latest := A_TickCount + 4000
    while (A_TickCount < latest) {
        Sleep 400
        read := ReadPage(window)
        if (!read || PlaysIn(read.parts) = "")
            continue
        Sleep 600                                              ; for an app that does it by itself
        read := ReadPage(window)
        if (read && !SongsIn(read.parts).Length)
            Press(OpenerIn(read.parts))
        return
    }
}
