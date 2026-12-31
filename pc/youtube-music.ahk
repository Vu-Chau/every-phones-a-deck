; What is on the page in a window of YouTube Music's app: what plays, the songs that come next, and the
; playlists. Needs page.ahk. It finds everything by its class, because the words depend on the language. When
; YouTube Music changes its page, this is the file to look at.

; The title in the bar at the bottom. It is there on every page of the app.
PlaysIn(parts) {
    for part in parts
        if (part.class ~= "^title .*ytmusic-player-bar")
            return Clean(part.name)
    return ""
}

; Each song is a button with its picture, then its title and its artist as text, and then parts that belong to
; the queue by their class.
SongsIn(parts) {
    songs := [], song := 0
    for part in parts {
        if (part.kind = 50000 && InStr(part.class, "ytmusic-item-thumbnail-overlay-renderer"))
            song := {part: part.part, title: "", artist: ""}
        else if !song
            continue
        else if (part.kind = 50020 && song.title = "")
            song.title := Clean(part.name)
        else if (part.kind = 50020 && song.artist = "" && !InStr(part.name, "•"))
            song.artist := Clean(part.name)
        else if InStr(part.class, "ytmusic-player-queue-item") {
            if (song.title != "")
                songs.Push(song)
            song := 0
        }
    }
    return songs
}

; What brings that list into view: the first of the tabs when another one is open, such as the words of the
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

; "Playing from" and then the name of the list, right before the part for its header.
FromIn(parts) {
    for part in parts
        if (InStr(part.class, "ytmusic-queue-header-renderer") && A_Index > 1)
            return Clean(parts[A_Index - 1].name)
    return ""
}

; The playlists in the menu on the left, each with a link to its page and a button that plays it. Home and Library are entries of the
; same kind, but have no such button. Needs all parts, because the name is a text inside a link.
PlaylistsIn(parts) {
    lists := [], list := 0, reads := false
    for part in parts {
        if (part.kind = 50005 && InStr(part.class, "ytmusic-guide-entry-renderer"))
            list := {link: part.part, part: 0, title: ""}, reads := false
        else if !list
            continue
        else if (part.kind = 50020 && reads)
            list.title := Clean(list.title part.name)
        else if (part.kind = 50000 && !InStr(part.class, "ytmusic-guide-entry-renderer"))
            list := 0                                          ; Library, before the button for a new playlist
        else if (part.kind = 50000) {
            list.part := part.part, list.does := Clean(part.name)
            if (list.title != "")
                lists.Push(list)
            list := 0
        } else
            reads := part.class ~= "^title "
    }
    return lists
}

; The page of a playlist: its name, and its songs with their play buttons. Each has a title, an artist and
; sometimes an album. A song that YouTube Music can't play has no button. Below them are suggestions, which don't
; belong to it. Needs all parts too.
OnePlaylistIn(parts) {
    name := "", songs := [], song := 0, reads := ""
    for part in parts {
        if (part.kind = 50020 && name = "" && InStr(part.class, "ytmusic-responsive-header-renderer"))
            name := Clean(part.name)
        else if (name = "")
            continue
        else if InStr(part.class, "ytmusic-shelf-renderer")
            break
        else if (part.kind = 50000 && InStr(part.class, "ytmusic-item-thumbnail-overlay-renderer"))
            songs.Push(song := {part: part.part, does: part.name, title: "", artist: ""}), reads := ""
        else if !song
            continue
        else if InStr(part.class, "ytmusic-responsive-list-item-renderer")
            reads := part.class ~= "^title " ? "title" : InStr(part.class, "complex-string") && song.artist = "" ? "artist" : ""
        else if (part.kind = 50020 && reads != "")
            song.%reads% .= part.name
    }
    named := []
    for song in songs {
        song.title := Clean(song.title), song.artist := Clean(RegExReplace(song.artist, "\s*•\s*$"))
        if (song.title != "")
            named.Push(song)
    }
    return {name: name, songs: named}
}

; Whether this song of a playlist plays right now, so that its button would pause it. Then the button begins with
; another word than those of the playlists in the menu, in any language. <now> is the title of what plays.
PlaysAlready(song, lists, now) {
    if (song.title !== now)
        return false
    does := Clean(SubStr(song.does, 1, InStr(song.does, song.title, true) - 1)), same := 0
    for list in lists
        same += list.does == does
    return same < 2                                            ; one of them can be the one that plays
}

; The button that opens this menu when the window is too narrow for it.
MenuIn(parts) {
    for part in parts
        if (part.kind = 50000 && A_Index > 1 && InStr(parts[A_Index - 1].class, "guide-button"))
            return part.part
    return 0
}

; The one with this title, or 0. It can be there twice, and the list can have moved since someone read it, so it
; takes the nearest one.
NearestIn(list, number, title) {
    best := 0
    for one in list
        if (one.title == title && (!best || Abs(A_Index - number) < Abs(best - number)))
            best := A_Index
    return best ? list[best] : 0
}
PressNearest(list, number, title) => (one := NearestIn(list, number, title)) && Press(one.part)

Clean(text) => SubStr(Trim(RegExReplace(text, "\s+", " ")), 1, 200)
