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
;   queue.ahk songs <number> <name>        opens the page of the playlist with that number, if it still has that name,
;                                          and writes "song ..." for each like "list" does
;   queue.ahk start <number> <name> <song's number> <title>    plays the playlist from that song on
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
} else if (what = "songs" && count = 3 && IsInteger(A_Args[2]) && found := OpenPlaylist(Integer(A_Args[2]), A_Args[3])) {
    lines := ""
    for song in found.songs
        lines .= "song`t" song.title "`t" song.artist "`n"
    FileAppend lines, "*", "UTF-8-RAW"
    BackToSong(found)
} else if (what = "start" && count = 5 && IsInteger(A_Args[2]) && IsInteger(A_Args[4]) && found := OpenPlaylist(Integer(A_Args[2]), A_Args[3], A_Args[5])) {
    song := NearestIn(found.songs, Integer(A_Args[4]), A_Args[5])
    if !(song && (PlaysAlready(song, found.lists, found.now) || Press(song.part))) {
        BackToSong(found)
        ExitApp 4
    }
    ShowSong(found.window)
} else
    ExitApp what ~= "^(list|play|playlists|songs|start)$" ? 3 : 2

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
                return {lists: lists, window: window, page: OnePlaylistIn(read.parts), address: AddressOf(read.page), now: PlaysIn(read.parts), opener: OpenerIn(read.parts)}
            if (!opened && latest - A_TickCount < 2500)          ; still nothing, so it is probably closed
                opened := Press(MenuIn(read.parts))
        }
        Sleep 250
    }
    return 0
}

; Opens the page of a playlist and waits for its songs. For a moment, the page can still have the songs of the
; one before. So it needs the right name, another address, and the same songs twice in a row. When someone
; chooses a song, that page is mostly still open.
OpenPlaylist(number, name, title := "") {
    found := FindPlaylists()
    if !found
        return 0
    if (title != "" && found.page.name == name && NearestIn(found.page.songs, 1, title))
        return {songs: found.page.songs, window: found.window, lists: found.lists, now: found.now, opener: found.opener}
    before := found.page.name = "" ? "" : found.address
    wanted := NearestIn(found.lists, number, name)
    if !(wanted && Press(wanted.link))
        return 0
    started := A_TickCount, last := ""
    while (A_TickCount < started + 6000) {
        Sleep 250
        read := ReadPage(found.window, true)
        if !read
            continue
        page := OnePlaylistIn(read.parts), titles := ""
        for song in page.songs
            titles .= song.title "`n"
        same := titles != "" && titles == last, last := titles
        if (same && page.name == name && (AddressOf(read.page) !== before || A_TickCount > started + 1200))
            return {songs: page.songs, window: found.window, lists: found.lists, now: PlaysIn(read.parts), opener: OpenerIn(read.parts)}
    }
    return 0
}

; While something plays, the window goes back to the page of that song, see ShowSong.
BackToSong(found) => found.now != "" && Press(found.opener)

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
